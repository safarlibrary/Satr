import { useEffect, useRef, useState } from "react";
import { PDF_HUB, PDF_TOOLS } from "../../../shared/tools";
import { ToolShell } from "./ToolShell";
import { takeSignatureHandoff } from "./handoff";
import { CHECKER, SignatureControls, useSignatureCleaner } from "./SignatureTool";
import { baseName, downloadBlob, formatBytes, loadPdfLib, MAX_TOTAL_BYTES, num, pdfErrorMessage } from "./pdf/engine";
import { FileBar, renderPageToCanvas, useSinglePdf } from "./pdf/shared";
import { ErrorNote, FileDrop, ProgressPanel, ResultCard } from "./pdf/ui";
import { translate as t } from "../../lib/i18n";

const META = PDF_TOOLS.find((t) => t.slug === "sign");
const INKS = [
  { id: "#111827", name: "أسود" },
  { id: "#1d4ed8", name: "أزرق" },
];
const SCOPES = [
  { id: "page", name: "هذي الصفحة بس" },
  { id: "last", name: "آخر صفحة" },
  { id: "all", name: "كل الصفحات" },
];

// لوحة رسم التوقيع (إصبع أو ماوس). نحتفظ بالخطوط ونصدّرها PNG شفاف مقصوص على التوقيع.
function SignaturePad({ ink, onChange }) {
  const ref = useRef(null);
  const strokes = useRef([]);
  const drawing = useRef(false);

  const paint = () => {
    const c = ref.current;
    const ctx = c.getContext("2d");
    ctx.clearRect(0, 0, c.width, c.height);
    ctx.strokeStyle = ink;
    ctx.lineWidth = 4;
    ctx.lineCap = ctx.lineJoin = "round";
    for (const s of strokes.current) {
      ctx.beginPath();
      s.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
      if (s.length === 1) ctx.lineTo(s[0][0] + 0.1, s[0][1]);
      ctx.stroke();
    }
  };
  useEffect(paint, [ink]);

  const point = (e) => {
    const c = ref.current;
    const r = c.getBoundingClientRect();
    return [((e.clientX - r.left) / r.width) * c.width, ((e.clientY - r.top) / r.height) * c.height];
  };
  const exportPng = () => {
    const pts = strokes.current.flat();
    if (!pts.length) return onChange(null);
    const xs = pts.map((p) => p[0]);
    const ys = pts.map((p) => p[1]);
    const pad = 8;
    const x0 = Math.max(0, Math.min(...xs) - pad);
    const y0 = Math.max(0, Math.min(...ys) - pad);
    const x1 = Math.min(ref.current.width, Math.max(...xs) + pad);
    const y1 = Math.min(ref.current.height, Math.max(...ys) + pad);
    const out = document.createElement("canvas");
    out.width = Math.max(1, x1 - x0);
    out.height = Math.max(1, y1 - y0);
    out.getContext("2d").drawImage(ref.current, x0, y0, out.width, out.height, 0, 0, out.width, out.height);
    out.toBlob(async (blob) => onChange({ url: URL.createObjectURL(blob), bytes: new Uint8Array(await blob.arrayBuffer()), ratio: out.height / out.width }), "image/png");
  };

  return (
    <div className="grid gap-2">
      <canvas
        ref={ref}
        width={900}
        height={320}
        aria-label={t("ارسم توقيعك هنا")}
        className="w-full rounded-[16px] border-2 border-ink bg-white"
        style={{ touchAction: "none", cursor: "crosshair" }}
        onPointerDown={(e) => {
          e.currentTarget.setPointerCapture(e.pointerId);
          drawing.current = true;
          strokes.current.push([point(e)]);
          paint();
        }}
        onPointerMove={(e) => {
          if (!drawing.current) return;
          strokes.current.at(-1).push(point(e));
          paint();
        }}
        onPointerUp={() => {
          drawing.current = false;
          exportPng();
        }}
        onPointerCancel={() => {
          drawing.current = false;
        }}
      />
      <div>
        <button
          type="button"
          className="btn btn-sm btn-paper !min-h-10"
          onClick={() => {
            strokes.current = [];
            paint();
            onChange(null);
          }}
        >
          {t("امسح وارسم من جديد")}
        </button>
      </div>
    </div>
  );
}

// توقيع PDF: ترسم توقيعك، تسحبه على الصفحة، وتحدد حجمه
export default function PdfSign() {
  const { file, doc, loading, error, setError, choose, reset } = useSinglePdf();
  const [ink, setInk] = useState("#111827");
  const [sig, setSig] = useState(null);
  const [mode, setMode] = useState("draw");
  const photo = useSignatureCleaner();

  // توقيع جاهز من أداة «توقيع بدون خلفية»
  useEffect(() => {
    const h = takeSignatureHandoff();
    if (!h) return;
    setMode("ready");
    setSig({ url: URL.createObjectURL(new Blob([h.bytes], { type: "image/png" })), bytes: h.bytes, ratio: h.ratio });
  }, []);

  useEffect(() => {
    if (mode !== "photo") return;
    if (!photo.out) return setSig(null);
    let stop = false;
    photo.out.blob.arrayBuffer().then((b) => !stop && setSig({ url: photo.out.url, bytes: new Uint8Array(b), ratio: photo.out.ratio }));
    setResult(null);
    return () => {
      stop = true;
    };
  }, [mode, photo.out]);
  const [pageNo, setPageNo] = useState(1);
  const [preview, setPreview] = useState(null);
  const [pos, setPos] = useState({ x: 0.55, y: 0.82 }); // مركز التوقيع كنسبة من الصفحة
  const [widthPct, setWidthPct] = useState(0.3);
  const [scope, setScope] = useState("page");
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState(null);
  const box = useRef(null);
  const drag = useRef(false);

  useEffect(() => {
    if (!doc) return undefined;
    let cancelled = false;
    renderPageToCanvas(doc, pageNo, 700)
      .then((c) => !cancelled && setPreview(c.toDataURL("image/jpeg", 0.8)))
      .catch(() => !cancelled && setPreview(null));
    return () => {
      cancelled = true;
    };
  }, [doc, pageNo]);

  useEffect(() => {
    setPageNo(1);
    setResult(null);
  }, [file]);

  const moveTo = (e) => {
    const r = box.current.getBoundingClientRect();
    setResult(null);
    setPos({ x: Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)), y: Math.min(1, Math.max(0, (e.clientY - r.top) / r.height)) });
  };

  const run = async () => {
    setError("");
    if (!sig) return setError(mode === "photo" ? t("اختر صورة توقيعك أول.") : t("ارسم توقيعك أول."));
    setBusy(true);
    try {
      const { PDFDocument } = await loadPdfLib();
      const pdf = await PDFDocument.load(file.bytes, { updateMetadata: false });
      const img = await pdf.embedPng(sig.bytes);
      const pages = pdf.getPages();
      const targets = scope === "all" ? pages.map((_, i) => i) : scope === "last" ? [pages.length - 1] : [pageNo - 1];
      let skipped = 0;
      for (const i of targets) {
        const page = pages[i];
        if (page.getRotation().angle) {
          skipped += 1;
          continue;
        }
        const W = page.getWidth();
        const H = page.getHeight();
        const w = W * widthPct;
        const h = w * sig.ratio;
        page.drawImage(img, { x: pos.x * W - w / 2, y: H - pos.y * H - h / 2, width: w, height: h });
      }
      setResult({ blob: new Blob([await pdf.save({ useObjectStreams: true })], { type: "application/pdf" }), skipped });
    } catch (e) {
      setError(pdfErrorMessage(e, file.name));
    } finally {
      setBusy(false);
    }
  };

  return (
    <ToolShell meta={META} parent={PDF_HUB}>
      <div className="grid gap-5">
        {!file ? (
          <FileDrop accept="application/pdf,.pdf" disabled={loading} onFiles={choose} title={t("اضغط واختر ملف PDF (أو اسحبه هنا)")} hint={t("ملف واحد · لين {v0}", { v0: formatBytes(MAX_TOTAL_BYTES) })} />
        ) : (
          <FileBar file={file} disabled={busy} onReset={reset} />
        )}
        {loading && <ProgressPanel label={t("جاري قراءة الملف…")} value={0.5} />}
        <ErrorNote>{error}</ErrorNote>

        {file && (
          <>
            <div className="grid gap-2">
              <p className="m-0 label">{t("١. توقيعك")}</p>
              <div role="group" aria-label={t("طريقة التوقيع")} className="flex flex-wrap gap-2">
                <button type="button" className="chip" aria-pressed={mode === "draw"} onClick={() => { setMode("draw"); setSig(null); }}>{t("ارسمه")}</button>
                <button type="button" className="chip" aria-pressed={mode === "photo"} onClick={() => { setMode("photo"); setSig(null); }}>{t("صوّره من ورقة")}</button>
                {mode === "ready" && <button type="button" className="chip" aria-pressed>{t("التوقيع اللي جهّزته")}</button>}
              </div>
              {mode === "draw" && (
                <>
                  <div role="group" aria-label={t("لون الحبر")} className="flex gap-2">
                    {INKS.map((c) => (
                      <button key={c.id} type="button" className="chip" aria-pressed={ink === c.id} onClick={() => { setInk(c.id); setSig(null); }}>{t(c.name)}</button>
                    ))}
                  </div>
                  <SignaturePad key={ink} ink={ink} onChange={(s) => { setSig(s); setResult(null); }} />
                </>
              )}
              {mode === "photo" && (
                <>
                  {!photo.src ? (
                    <FileDrop accept="image/*,.heic,.heif" disabled={photo.loading} onFiles={(f) => photo.load(f[0])} title={t("اختر صورة توقيعك على ورقة بيضاء")} hint={t("نشيل الخلفية داخل جهازك")} />
                  ) : (
                    <div className="rounded-[16px] border-2 border-ink p-3 grid place-items-center min-h-28" style={CHECKER}>
                      {photo.out ? <img src={photo.out.url} alt={t("توقيعك بعد إزالة الخلفية")} className="block max-w-full max-h-[160px]" /> : <span className="text-ink-soft">…</span>}
                    </div>
                  )}
                  <ErrorNote>{photo.error}</ErrorNote>
                  {photo.src && (
                    <>
                      <SignatureControls s={photo} />
                      <div><button type="button" className="btn btn-sm btn-paper !min-h-10" onClick={photo.reset}>{t("غيّر الصورة")}</button></div>
                    </>
                  )}
                </>
              )}
              {mode === "ready" && sig && (
                <div className="rounded-[16px] border-2 border-ink p-3 grid place-items-center min-h-28" style={CHECKER}>
                  <img src={sig.url} alt={t("توقيعك")} className="block max-w-full max-h-[160px]" />
                </div>
              )}
            </div>

            <div className="grid gap-3">
              <p className="m-0 label">{t("٢. حط التوقيع مكانه: اسحبه على الصفحة")}</p>
              <div className="flex items-center gap-2">
                <button type="button" className="btn btn-sm btn-paper !min-h-10" disabled={pageNo <= 1} onClick={() => setPageNo((p) => p - 1)}>{t("السابقة")}</button>
                <span className="font-bold">{t("صفحة {v0} من {v1}", { v0: num(pageNo), v1: num(file.pageCount) })}</span>
                <button type="button" className="btn btn-sm btn-paper !min-h-10" disabled={pageNo >= file.pageCount} onClick={() => setPageNo((p) => p + 1)}>{t("التالية")}</button>
              </div>
              <div ref={box} className="relative mx-auto w-full max-w-[420px] rounded-[10px] border-2 border-ink bg-white overflow-hidden select-none" style={{ touchAction: "none" }}
                onPointerDown={(e) => { drag.current = true; e.currentTarget.setPointerCapture(e.pointerId); moveTo(e); }}
                onPointerMove={(e) => drag.current && moveTo(e)}
                onPointerUp={() => (drag.current = false)}
                onPointerCancel={() => (drag.current = false)}>
                {preview ? <img src={preview} alt={t("معاينة الصفحة {pageNo}", { pageNo: pageNo })} className="block w-full" draggable={false} /> : <div className="aspect-[3/4] grid place-items-center text-ink-soft">{doc ? "…" : t("بدون معاينة")}</div>}
                {sig && (
                  <img src={sig.url} alt={t("توقيعك")} draggable={false} className="absolute pointer-events-none" style={{ left: `${pos.x * 100}%`, top: `${pos.y * 100}%`, width: `${widthPct * 100}%`, transform: "translate(-50%,-50%)", outline: "2px dashed var(--color-leaf)", outlineOffset: 2 }} />
                )}
              </div>
              <label className="grid gap-1.5 font-bold">
                {t("حجم التوقيع")}
                <input type="range" min={10} max={60} step={2} value={Math.round(widthPct * 100)} onChange={(e) => { setWidthPct(Number(e.target.value) / 100); setResult(null); }} className="w-full accent-[var(--color-leaf)]" />
              </label>
              <fieldset className="border-0 p-0 m-0 grid gap-2">
                <legend className="label">{t("وين يوقّع؟")}</legend>
                <div className="flex flex-wrap gap-2">
                  {SCOPES.map((s) => (
                    <button key={s.id} type="button" className="chip" aria-pressed={scope === s.id} onClick={() => { setScope(s.id); setResult(null); }}>{t(s.name)}</button>
                  ))}
                </div>
              </fieldset>
            </div>

            {!result && (
              <div className="sticky bottom-3 z-10">
                <button type="button" className="btn btn-pink" disabled={busy || !sig} onClick={run}>{busy ? t("جاري الحفظ…") : t("وقّع الملف")}</button>
              </div>
            )}
          </>
        )}

        {result && (
          <ResultCard title={t("تم التوقيع")} onDownload={() => downloadBlob(result.blob, t("{v0}-موقّع.pdf", { v0: baseName(file.name) }))} onReset={reset}>
            <p className="m-0">{formatBytes(result.blob.size)}{t(". التوقيع صورة مرسومة وليس توقيعًا إلكترونيًا موثّقًا.")}</p>
            {result.skipped > 0 && <p className="m-0 text-ink-soft">{t("تخطّينا {n} صفحة مدوّرة.", { n: num(result.skipped) })}</p>}
          </ResultCard>
        )}
      </div>
    </ToolShell>
  );
}
