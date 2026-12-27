import { create } from "zustand";
import type { User } from "@supabase/supabase-js";
import { supabase } from "../../lib/supabase";

export type AdminMfaStatus = "not_required" | "enroll" | "challenge" | "verified";

interface AuthState {
  isAuthenticated: boolean;
  isAdmin: boolean;
  isLoading: boolean;
  isRecoverySession: boolean;
  mfaStatus: AdminMfaStatus;
  user: User | null;
  login: (email: string, password: string) => Promise<void>;
  logout: () => Promise<void>;
  requestPasswordReset: (email: string) => Promise<void>;
  updatePassword: (newPassword: string) => Promise<void>;
  clearRecoverySession: () => void;
}

export const useAuthStore = create<AuthState>(() => ({
  isAuthenticated: false,
  isAdmin: false,
  isLoading: true,
  isRecoverySession: false,
  mfaStatus: "not_required",
  user: null,

  login: async (email, password) => {
    const { error } = await supabase.auth.signInWithPassword({
      email,
      password,
    });

    if (error) throw error;
  },

  logout: async () => {
    const { error } = await supabase.auth.signOut();

    if (error) throw error;
  },

  requestPasswordReset: async (email) => {
    const { error } = await supabase.auth.resetPasswordForEmail(email.trim(), {
      redirectTo: "https://rosa-admin.vercel.app/reset-password",
    });

    if (error) throw error;
  },

  updatePassword: async (newPassword) => {
    const { error } = await supabase.auth.updateUser({
      password: newPassword,
    });

    if (error) throw error;
  },

  clearRecoverySession: () => {
    useAuthStore.setState({ isRecoverySession: false });
  },
}));

let authInitialized = false;
let authCheckId = 0;

async function syncAuth(user: User | null) {
  const checkId = ++authCheckId;

  if (!user) {
    useAuthStore.setState({
      user: null,
      isAuthenticated: false,
      isAdmin: false,
      isLoading: false,
      mfaStatus: "not_required",
    });
    return;
  }

  useAuthStore.setState({
    user,
    isAuthenticated: true,
    isAdmin: false,
    isLoading: true,
    mfaStatus: "not_required",
  });

  try {
    const { data, error } = await supabase
      .from("profiles")
      .select("role")
      .eq("id", user.id)
      .maybeSingle();

    if (error) throw error;

    const isAdmin = data?.role === "admin";
    let mfaStatus: AdminMfaStatus = "not_required";

    if (isAdmin) {
      const { data: factors, error: factorsError } =
        await supabase.auth.mfa.listFactors();

      if (factorsError) throw factorsError;

      const hasVerifiedTotp = factors.totp.some(
        (factor) => factor.status === "verified",
      );

      if (!hasVerifiedTotp) {
        mfaStatus = "enroll";
      } else {
        const { data: assurance, error: assuranceError } =
          await supabase.auth.mfa.getAuthenticatorAssuranceLevel();

        if (assuranceError) throw assuranceError;

        mfaStatus =
          assurance.currentLevel === "aal2" ? "verified" : "challenge";
      }
    }

    if (checkId !== authCheckId) return;

    useAuthStore.setState({
      user,
      isAuthenticated: true,
      isAdmin,
      isLoading: false,
      mfaStatus,
    });
  } catch (error) {
    console.error("Admin access verification failed:", error);

    if (checkId !== authCheckId) return;

    // Fail closed: a role or MFA verification error must never grant admin access.
    useAuthStore.setState({
      user,
      isAuthenticated: true,
      isAdmin: false,
      isLoading: false,
      mfaStatus: "not_required",
    });
  }
}

export async function refreshAuthState() {
  const { data, error } = await supabase.auth.getUser();
  if (error) throw error;
  await syncAuth(data.user);
}

export function initializeAuth() {
  if (authInitialized) return;

  authInitialized = true;

  supabase.auth.onAuthStateChange((event, session) => {
    if (event === "PASSWORD_RECOVERY") {
      useAuthStore.setState({ isRecoverySession: true });
    }

    if (event === "SIGNED_OUT") {
      useAuthStore.setState({ isRecoverySession: false });
    }

    const user = session?.user ?? null;

    setTimeout(() => {
      void syncAuth(user);
    }, 0);
  });
}
