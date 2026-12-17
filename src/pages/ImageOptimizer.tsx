import { useState } from "react";
import { AlertCircle, CheckCircle2, ImageDown, Loader2, ShieldCheck, UploadCloud } from "lucide-react";
import { supabase } from "../lib/supabase";

const BUCKET = "ban";
const MAX_DIMENSION = 512;
const WEBP_QUALITY = 0.82;

const BANNERS = [
  "rosa-banner-01.webp",
  "rosa-banner-02.webp",
  "rosa-banner-03.webp",
  "rosa-banner-04.webp",
] as const;

type Result = {
  status: "idle" | "processing" | "done" | "error";
  originalBytes?: number;
  optimizedBytes?: number;
  previewUrl?: string;
  optimizedBlob?: Blob;
  message?: string;
  uploading?: boolean;
  storagePath?: string;
  publicUrl?: string;
};

function formatBytes(bytes?: number) {
  if (bytes === undefined) return "—";
  return bytes < 1024 * 1024
    ? `${(bytes / 1024).toFixed(1)} KB`
    : `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function blobToWebp(source: Blob): Promise<Blob> {
  return new Promise((resolve, reject) => {
    const imageUrl = URL.createObjectURL(source);
    const image = new Image();

    image.onload = () => {
      try {
        const scale = Math.min(1, MAX_DIMENSION / Math.max(image.naturalWidth, image.naturalHeight));
        const width = Math.max(1, Math.round(image.naturalWidth * scale));
        const height = Math.max(1, Math.round(image.naturalHeight * scale));
        const canvas = document.createElement("canvas");
        canvas.width = width;
        canvas.height = height;
        const context = canvas.getContext("2d");

        if (!context) throw new Error("مرورگر امکان پردازش تصویر را فراهم نکرد.");

        context.drawImage(image, 0, 0, width, height);
        canvas.toBlob(
          (blob) => {
            URL.revokeObjectURL(imageUrl);
            if (blob) resolve(blob);
            else reject(new Error("تبدیل تصویر به WebP ناموفق بود."));
          },
          "image/webp",
          WEBP_QUALITY,
        );
      } catch (error) {
        URL.revokeObjectURL(imageUrl);
        reject(error);
      }
    };

    image.onerror = () => {
      URL.revokeObjectURL(imageUrl);
      reject(new Error("خواندن فایل تصویر ناموفق بود."));
    };

    image.src = imageUrl;
  });
}

async function blobToBase64(blob: Blob): Promise<string> {
  const bytes = new Uint8Array(await blob.arrayBuffer());
  let binary = "";
  const chunkSize = 0x8000;
  for (let offset = 0; offset < bytes.length; offset += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(offset, offset + chunkSize));
  }
  return btoa(binary);
}

export function ImageOptimizer() {
  const [results, setResults] = useState<Record<string, Result>>({});
  const [busy, setBusy] = useState(false);

  const update = (name: string, value: Result) => {
    setResults((current) => ({ ...current, [name]: value }));
  };

  async function optimizeOne(fileName: (typeof BANNERS)[number]) {
    const previous = results[fileName];
    if (previous?.previewUrl) URL.revokeObjectURL(previous.previewUrl);
    update(fileName, { status: "processing" });

    try {
      const { data: publicData } = supabase.storage.from(BUCKET).getPublicUrl(fileName);
      const response = await fetch(publicData.publicUrl, { mode: "cors" });
      if (!response.ok) throw new Error(`دریافت تصویر از Storage ناموفق بود (HTTP ${response.status}).`);
      const original = await response.blob();

      const optimized = await blobToWebp(original);
      if (optimized.size >= original.size) {
        update(fileName, {
          status: "done",
          originalBytes: original.size,
          optimizedBytes: optimized.size,
          message: "نسخه جدید کوچک‌تر نشد؛ فایل اصلی دست‌نخورده باقی ماند.",
        });
        return;
      }

      update(fileName, {
        status: "done",
        originalBytes: original.size,
        optimizedBytes: optimized.size,
        optimizedBlob: optimized,
        previewUrl: URL.createObjectURL(optimized),
        message: "نسخه بهینه‌شده آماده است. هنوز هیچ فایلی در Storage تغییر نکرده است.",
      });
    } catch (error) {
      update(fileName, {
        status: "error",
        message: error instanceof Error ? error.message : "خطای ناشناخته",
      });
    }
  }

  async function uploadVersioned(fileName: (typeof BANNERS)[number]) {
    const item = results[fileName];
    if (!item?.optimizedBlob || item.uploading) return;

    update(fileName, { ...item, uploading: true, message: "در حال بارگذاری نسخه جداگانه..." });
    try {
      const base64 = await blobToBase64(item.optimizedBlob);
      const { data, error } = await supabase.functions.invoke("upload-optimized-banners", {
        body: { fileName, base64 },
      });
      if (error) throw error;
      if (!data?.publicUrl || !data?.path) {
        throw new Error(data?.error ?? "پاسخ معتبر از سرویس بارگذاری دریافت نشد.");
      }

      update(fileName, {
        ...item,
        uploading: false,
        storagePath: data.path,
        publicUrl: data.publicUrl,
        message: "نسخه جدید با موفقیت در مسیر جداگانه ذخیره شد؛ فایل اصلی همچنان بدون تغییر است.",
      });
    } catch (error) {
      update(fileName, {
        ...item,
        uploading: false,
        message: error instanceof Error ? error.message : "بارگذاری نسخه جدید ناموفق بود.",
      });
    }
  }

  async function optimizeAll() {
    setBusy(true);
    try {
      for (const fileName of BANNERS) {
        await optimizeOne(fileName);
      }
    } finally {
      setBusy(false);
    }
  }

  const completed = BANNERS.filter((name) => results[name]?.status === "done" && results[name]?.previewUrl).length;
  const uploaded = BANNERS.filter((name) => results[name]?.storagePath).length;
  const totalSaved = BANNERS.reduce((sum, name) => {
    const item = results[name];
    return sum + (item?.originalBytes && item.optimizedBytes ? Math.max(0, item.originalBytes - item.optimizedBytes) : 0);
  }, 0);

  return (
    <section className="mx-auto max-w-5xl space-y-6" dir="rtl">
      <header>
        <div className="mb-2 flex items-center gap-2 text-pink-600">
          <ImageDown size={22} />
          <span className="text-sm font-semibold">ابزار نگهداری تصاویر</span>
        </div>
        <h1 className="text-2xl font-bold text-slate-900 dark:text-white">بهینه‌سازی تصاویر بنر ROSA</h1>
        <p className="mt-2 max-w-3xl text-sm leading-7 text-slate-600 dark:text-slate-300">
          بنرها در مرورگر به WebP سبک‌تر تبدیل می‌شوند. پس از بررسی، می‌توانی نسخه‌های جدید را با دکمه جداگانه در مسیر نسخه‌دار Storage ذخیره کنی.
        </p>
      </header>

      <div className="grid gap-3 sm:grid-cols-4">
        <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
          <p className="text-xs text-slate-500">تعداد فایل‌ها</p>
          <p className="mt-1 text-2xl font-bold text-slate-900 dark:text-white">۴</p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
          <p className="text-xs text-slate-500">خروجی‌های آماده</p>
          <p className="mt-1 text-2xl font-bold text-slate-900 dark:text-white">{completed} / ۴</p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
          <p className="text-xs text-slate-500">نسخه‌های ذخیره‌شده</p>
          <p className="mt-1 text-2xl font-bold text-slate-900 dark:text-white">{uploaded} / ۴</p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
          <p className="text-xs text-slate-500">صرفه‌جویی محاسبه‌شده</p>
          <p className="mt-1 text-2xl font-bold text-emerald-600">{formatBytes(totalSaved)}</p>
        </div>
      </div>

      <div className="flex flex-col gap-3 rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm leading-6 text-emerald-900 dark:border-emerald-900/60 dark:bg-emerald-950/30 dark:text-emerald-200 sm:flex-row sm:items-start">
        <ShieldCheck className="mt-0.5 shrink-0" size={20} />
        <p>
          بارگذاری فقط با نشست معتبر ادمین انجام می‌شود. نام فایل‌ها محدود و حجم هر خروجی حداکثر ۲۵۶ کیلوبایت است.
          نسخه‌ها در مسیر <code dir="ltr" className="mx-1 rounded bg-emerald-100 px-1 dark:bg-emerald-900/50">ban/optimized-20261217-v1/</code>
          ذخیره می‌شوند؛ هیچ فایل اصلی بازنویسی یا حذف نمی‌شود.
        </p>
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <button
          type="button"
          onClick={() => void optimizeAll()}
          disabled={busy}
          className="inline-flex items-center gap-2 rounded-lg bg-pink-600 px-5 py-3 text-sm font-semibold text-white transition hover:bg-pink-700 disabled:cursor-not-allowed disabled:opacity-60"
        >
          {busy ? <Loader2 className="animate-spin" size={17} /> : <ImageDown size={17} />}
          {busy ? "در حال بهینه‌سازی..." : "بهینه‌سازی هر ۴ بنر"}
        </button>
        <span className="text-xs text-slate-500">حداکثر ضلع خروجی: ۵۱۲ پیکسل · کیفیت WebP: ۸۲٪</span>
      </div>

      <div className="grid gap-4 md:grid-cols-2">
        {BANNERS.map((fileName) => {
          const item = results[fileName];
          const saving = item?.originalBytes && item.optimizedBytes
            ? Math.max(0, Math.round((1 - item.optimizedBytes / item.originalBytes) * 100))
            : 0;

          return (
            <article key={fileName} className="overflow-hidden rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
              <div className="flex items-center justify-between gap-3 border-b border-slate-100 p-4 dark:border-slate-800">
                <div>
                  <h2 className="font-semibold text-slate-900 dark:text-white" dir="ltr">{fileName}</h2>
                  <p className="mt-1 text-xs text-slate-500">مسیر اصلی: ban/{fileName}</p>
                </div>
                {item?.status === "processing" && <Loader2 className="animate-spin text-pink-600" size={19} />}
                {item?.status === "done" && <CheckCircle2 className="text-emerald-600" size={20} />}
                {item?.status === "error" && <AlertCircle className="text-red-600" size={20} />}
              </div>

              {item?.previewUrl && (
                <div className="grid grid-cols-2 gap-3 p-4">
                  <div>
                    <p className="mb-2 text-xs text-slate-500">پیش‌نمایش خروجی</p>
                    <img src={item.previewUrl} alt={fileName} className="aspect-square w-full rounded-lg bg-slate-100 object-contain dark:bg-slate-800" />
                  </div>
                  <div className="flex flex-col justify-center gap-2 text-sm">
                    <p className="text-slate-500">حجم اولیه: <strong className="text-slate-900 dark:text-white">{formatBytes(item.originalBytes)}</strong></p>
                    <p className="text-slate-500">حجم خروجی: <strong className="text-emerald-600">{formatBytes(item.optimizedBytes)}</strong></p>
                    <p className="font-semibold text-emerald-600">{saving}% کاهش حجم</p>
                    <a
                      href={item.previewUrl}
                      download={fileName.replace(/\.webp$/i, "-optimized.webp")}
                      className="mt-2 inline-flex w-fit rounded-lg bg-emerald-600 px-3 py-2 text-xs font-semibold text-white hover:bg-emerald-700"
                    >
                      دریافت نسخه WebP
                    </a>
                  </div>
                </div>
              )}

              {item?.storagePath && (
                <div className="mx-4 mb-3 rounded-lg bg-slate-50 p-3 text-xs dark:bg-slate-800">
                  <p className="font-semibold text-emerald-700 dark:text-emerald-300">ذخیره شد: {item.storagePath}</p>
                  <a className="mt-1 inline-block text-blue-600 underline" href={item.publicUrl} target="_blank" rel="noreferrer">مشاهده نسخه ذخیره‌شده</a>
                </div>
              )}

              {item?.message && (
                <p className={`px-4 pb-3 text-xs leading-6 ${item.storagePath ? "text-emerald-700 dark:text-emerald-300" : item.status === "error" ? "text-red-600" : "text-slate-500"}`}>
                  {item.message}
                </p>
              )}

              <div className="flex flex-col gap-2 border-t border-slate-100 p-4 dark:border-slate-800">
                {item?.optimizedBlob && !item.storagePath && (
                  <button
                    type="button"
                    onClick={() => void uploadVersioned(fileName)}
                    disabled={busy || item.uploading}
                    className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-emerald-600 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
                  >
                    {item.uploading ? <Loader2 className="animate-spin" size={16} /> : <UploadCloud size={16} />}
                    {item.uploading ? "در حال بارگذاری..." : "ذخیره نسخه جداگانه در Storage"}
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => void optimizeOne(fileName)}
                  disabled={busy || item?.status === "processing" || item?.uploading}
                  className="w-full rounded-lg border border-slate-300 px-4 py-2 text-sm font-medium text-slate-700 transition hover:bg-slate-50 disabled:opacity-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
                >
                  {item?.status === "done" ? "ساخت دوباره نسخه بهینه" : "بهینه‌سازی این بنر"}
                </button>
              </div>
            </article>
          );
        })}
      </div>
    </section>
  );
}
