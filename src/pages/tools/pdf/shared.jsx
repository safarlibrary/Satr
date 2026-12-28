import { useEffect, useRef, useState } from "react";
import { takeHandoff } from "../handoff";
import { toolInfo, toolStep as trackTool, noteToolError } from "../../../lib/toolEvents";
import { baseName, formatBytes, isPdf, loadPdfJs, loadPdfLib, MAX_TOTAL_BYTES, num, pdfErrorMessage } from "./engine";
import { translate as t } from "../../../lib/i18n";

// ملف PDF واحد: نقرأ عدد صفحاته بـ pdf-lib ونجهّز pdf.js للمعاينة (المعاينة اختيارية)
export function useSinglePdf() {
  const [file, setFile] = useState(null);
  const [doc, setDoc] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => () => void (doc?.loadingTask?.destroy?.() ?? doc?.destroy?.()), [doc]);

  const choose = async ([f]) => {
    setError("");
    if (!isPdf(f)) return setError(t("اختر ملف PDF."));
    if (f.size > MAX_TOTAL_BYTES) return setError(t("الملف أكبر من {v0}.", { v0: formatBytes(MAX_TOTAL_BYTES) }));
    setLoading(true);
    try {
      const bytes = new Uint8Array(await f.arrayBuffer());
      const { PDFDocument } = await loadPdfLib();
      const pdf = await PDFDocument.load(bytes, { updateMetadata: false });
      setDoc(null);
      setFile({ name: f.name, size: f.size, bytes, pageCount: pdf.getPageCount() });
      toolInfo({ pages: pdf.getPageCount() });
      try {
        const pdfjs = await loadPdfJs();
        setDoc(await pdfjs.getDocument({ data: bytes.slice() }).promise);
      } catch {
        setDoc(null);
      }
    } catch (e) {
      noteToolError(e);
      setFile(null);
      setError(pdfErrorMessage(e, f.name));
    } finally {
      setLoading(false);
    }
  };

  // ملف جاي من «ارمِ أي ملف»
  useEffect(() => {
    const h = takeHandoff();
    if (h?.files[0] && isPdf(h.files[0])) {
      trackTool("start");
      choose([h.files[0]]);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const reset = () => {
    setFile(null);
    setDoc(null);
    setError("");
  };
  return { file, doc, loading, error, setError, choose, reset };
}

export function FileBar({ file, disabled, onReset }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-2 rounded-[16px] border-2 border-ink bg-card p-3">
      <span className="min-w-0">
        <span className="block truncate font-bold" dir="auto">
          {file.name}
        </span>
        <span className="text-[14px] text-ink-soft">
          {t("{n} صفحة", { n: num(file.pageCount) })} · {formatBytes(file.size)}
        </span>
      </span>
      <button type="button" className="btn btn-sm btn-paper" disabled={disabled} onClick={onReset}>
        {t("غيّر الملف")}
      </button>
    </div>
  );
}

// نرسم الصفحات واحدة واحدة عشان الجوال ما يعلق
let queue = Promise.resolve();
const enqueue = (job) => {
  queue = queue.then(job, job);
  return queue;
};

export async function renderPageToCanvas(doc, n, width) {
  const page = await doc.getPage(n);
  const base = page.getViewport({ scale: 1 });
  const viewport = page.getViewport({ scale: width / base.width });
  const canvas = document.createElement("canvas");
  canvas.width = Math.ceil(viewport.width);
  canvas.height = Math.ceil(viewport.height);
  const ctx = canvas.getContext("2d");
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  await page.render({ canvasContext: ctx, viewport }).promise;
  page.cleanup();
  return canvas;
}

// معاينة صفحة (تُرسم لما تظهر على الشاشة). rotation للعرض فقط.
export function PageThumb({ doc, n, rotation = 0, width = 150, className = "" }) {
  const ref = useRef(null);
  const [src, setSrc] = useState(null);

  useEffect(() => {
    if (!doc) return undefined;
    const el = ref.current;
    let cancelled = false;
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (!entry.isIntersecting) return;
        observer.disconnect();
        enqueue(async () => {
          if (cancelled) return;
          try {
            const canvas = await renderPageToCanvas(doc, n, width);
            if (!cancelled) setSrc(canvas.toDataURL("image/jpeg", 0.7));
          } catch {
            // المعاينة اختيارية
          }
        });
      },
      { rootMargin: "300px" },
    );
    observer.observe(el);
    return () => {
      cancelled = true;
      observer.disconnect();
    };
  }, [doc, n, width]);

  const odd = (rotation / 90) % 2 !== 0;
  return (
    <span ref={ref} className={`relative block aspect-[3/4] w-full bg-white overflow-hidden ${className}`}>
      {src ? (
        <img src={src} alt="" className="absolute inset-0 w-full h-full object-contain transition-transform" style={{ transform: `rotate(${rotation}deg)${odd ? " scale(0.75)" : ""}` }} />
      ) : (
        <span className="absolute inset-0 grid place-items-center text-ink-soft text-[13px]">{doc ? "…" : t("بدون معاينة")}</span>
      )}
    </span>
  );
}

export { baseName };
