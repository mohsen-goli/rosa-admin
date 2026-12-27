import { useEffect, useState } from "react";
import { ShieldCheck, Shield, LogOut } from "lucide-react";
import { supabase } from "../../lib/supabase";
import { refreshAuthState, useAuthStore } from "./authStore";

type MfaStep = "enroll" | "challenge";

export function AdminMfaGate() {
  const mfaStatus = useAuthStore((state) => state.mfaStatus);
  const logout = useAuthStore((state) => state.logout);
  const [step, setStep] = useState<MfaStep>("enroll");
  const [factorId, setFactorId] = useState("");
  const [qrCode, setQrCode] = useState("");
  const [secret, setSecret] = useState("");
  const [code, setCode] = useState("");
  const [isBusy, setIsBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (mfaStatus === "challenge") {
      setStep("challenge");
      void loadVerifiedFactor();
    } else if (mfaStatus === "enroll") {
      setStep("enroll");
    }
  }, [mfaStatus]);

  async function loadVerifiedFactor() {
    try {
      const { data, error: factorsError } =
        await supabase.auth.mfa.listFactors();
      if (factorsError) throw factorsError;

      const factor = data.totp.find((item) => item.status === "verified");
      if (!factor) {
        await refreshAuthState();
        return;
      }

      setFactorId(factor.id);
    } catch (cause) {
      setError(
        cause instanceof Error
          ? cause.message
          : "Could not load your authenticator.",
      );
    }
  }

  async function startEnrollment() {
    setError("");
    setIsBusy(true);

    try {
      const { data, error: enrollError } = await supabase.auth.mfa.enroll({
        factorType: "totp",
        friendlyName: "ROSA Admin",
      });

      if (enrollError) throw enrollError;

      setFactorId(data.id);
      setQrCode(data.totp.qr_code);
      setSecret(data.totp.secret);
    } catch (cause) {
      setError(
        cause instanceof Error
          ? cause.message
          : "Could not start authenticator setup.",
      );
    } finally {
      setIsBusy(false);
    }
  }

  async function verifyCode() {
    if (!factorId) {
      setError("Authenticator setup is not ready. Please try again.");
      return;
    }

    const normalizedCode = code.replace(/\s/g, "");
    if (!/^\d{6}$/.test(normalizedCode)) {
      setError("Enter the 6-digit code from your authenticator app.");
      return;
    }

    setError("");
    setIsBusy(true);

    try {
      const { data: challenge, error: challengeError } =
        await supabase.auth.mfa.challenge({ factorId });
      if (challengeError) throw challengeError;

      const { error: verifyError } = await supabase.auth.mfa.verify({
        factorId,
        challengeId: challenge.id,
        code: normalizedCode,
      });
      if (verifyError) throw verifyError;

      await refreshAuthState();
    } catch (cause) {
      setError(
        cause instanceof Error
          ? cause.message
          : "The verification code was not accepted. Try the latest code.",
      );
    } finally {
      setIsBusy(false);
    }
  }

  const isEnrollment = step === "enroll";

  return (
    <main className="flex min-h-screen items-center justify-center bg-slate-950 px-4 py-10 text-white">
      <section className="w-full max-w-md rounded-2xl border border-slate-800 bg-slate-900 p-6 shadow-2xl sm:p-8">
        <div className="mb-5 flex h-12 w-12 items-center justify-center rounded-xl bg-pink-500/10 text-pink-400">
          {isEnrollment ? <Shield size={24} /> : <ShieldCheck size={24} />}
        </div>

        <p className="text-xs font-semibold uppercase tracking-[0.18em] text-pink-400">
          ROSA Admin Security
        </p>
        <h1 className="mt-2 text-2xl font-bold">
          {isEnrollment
            ? "Set up your authenticator"
            : "Verify your identity"}
        </h1>
        <p className="mt-2 text-sm leading-6 text-slate-400">
          {isEnrollment
            ? "Administrator access requires a second factor. Scan this QR code with an authenticator app such as Google Authenticator, Microsoft Authenticator, or 1Password."
            : "Enter the current 6-digit code from your authenticator app to continue to the admin dashboard."}
        </p>

        {isEnrollment && !qrCode && (
          <button
            type="button"
            onClick={() => void startEnrollment()}
            disabled={isBusy}
            className="mt-6 w-full rounded-lg bg-pink-500 px-4 py-3 text-sm font-semibold text-white transition hover:bg-pink-600 disabled:cursor-not-allowed disabled:opacity-60"
          >
            {isBusy ? "Preparing setup..." : "Set up authenticator"}
          </button>
        )}

        {isEnrollment && qrCode && (
          <div className="mt-6 space-y-4">
            <div className="flex justify-center rounded-xl bg-white p-4">
              <img
                src={qrCode}
                alt="Authenticator setup QR code"
                className="h-52 w-52"
              />
            </div>
            <div className="rounded-lg border border-slate-700 bg-slate-950 p-3">
              <p className="text-xs text-slate-400">
                Can't scan? Enter this setup key manually:
              </p>
              <p className="mt-2 break-all font-mono text-sm text-white">
                {secret}
              </p>
            </div>
          </div>
        )}

        {(!isEnrollment || qrCode) && (
          <form
            className="mt-6 space-y-3"
            onSubmit={(event) => {
              event.preventDefault();
              void verifyCode();
            }}
          >
            <label
              htmlFor="mfa-code"
              className="block text-xs font-medium text-slate-300"
            >
              6-digit verification code
            </label>
            <input
              id="mfa-code"
              type="text"
              inputMode="numeric"
              autoComplete="one-time-code"
              maxLength={6}
              value={code}
              onChange={(event) =>
                setCode(event.target.value.replace(/\D/g, "").slice(0, 6))
              }
              placeholder="000000"
              className="w-full rounded-lg border border-slate-700 bg-slate-950 px-4 py-3 text-center font-mono text-xl tracking-[0.35em] text-white outline-none focus:border-pink-500 focus:ring-2 focus:ring-pink-500/20"
            />
            <button
              type="submit"
              disabled={isBusy || code.length !== 6 || (isEnrollment && !qrCode)}
              className="w-full rounded-lg bg-pink-500 px-4 py-3 text-sm font-semibold text-white transition hover:bg-pink-600 disabled:cursor-not-allowed disabled:opacity-60"
            >
              {isBusy
                ? "Verifying..."
                : isEnrollment
                  ? "Verify and enable MFA"
                  : "Verify and continue"}
            </button>
          </form>
        )}

        {error && (
          <p
            role="alert"
            className="mt-4 rounded-lg border border-red-500/20 bg-red-500/10 px-3 py-2 text-sm text-red-300"
          >
            {error}
          </p>
        )}

        <button
          type="button"
          onClick={() => {
            void logout().catch((cause) => {
              console.error("Sign out failed:", cause);
            });
          }}
          className="mt-6 flex w-full items-center justify-center gap-2 rounded-lg border border-slate-700 px-4 py-2.5 text-sm text-slate-300 transition hover:bg-slate-800"
        >
          <LogOut size={16} />
          Sign out
        </button>
      </section>
    </main>
  );
}
