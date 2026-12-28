import { noteToolError } from "../../lib/toolEvents";
import { useEffect, useRef, useState } from "react";
import { PDF_HUB, PDF_TOOLS } from "../../../shared/tools";
import { ToolShell } from "./ToolShell";
import { SignatureInput } from "./pdf/SignatureInput";
import { baseName, downloadBlob, formatBytes, loadPdfLib, MAX_TOTAL_BYTES, num, pdfErrorMessage } from "./pdf/engine";
import { FileBar, renderPageToCanvas, useSinglePdf } from "./pdf/shared";
import { findWordInPdf } from "./pdf/findWord";
import { ErrorNote, FileDrop, ProgressPanel, ResultCard } from "./pdf/ui";
import { translate as t } from "../../lib/i18n";

const META = PDF_TOOLS.find((t) => t.slug === "sign");
const SCOPES = [
  { id: "page", name: "هذي الصفحة بس" },
  { id: "last", name: "آخر صفحة" },
  { id: "all", name: "كل الصفحات" },
];

// توقيع PDF: ترسم توقيعك، تسحبه على الصفحة، وتحدد حجمه
export default function PdfSign() {
  const { file, doc, loading, error, setError, choose, reset } = useSinglePdf();
  const [sig, setSig] = useState(null);

  const [pageNo, setPageNo] = useState(1);
  const [preview, setPreview] = useState(null);
  const [pos, setPos] = useState({ x: 0.55, y: 0.82 }); // مركز التوقيع كنسبة من الصفحة
  const [widthPct, setWidthPct] = useState(0.3);
  const [scope, setScope] = useState("page");
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState(null);
  const box = useRef(null);
  // حطه عند كلمة: نلقى الكلمة في الملف وننقل التوقيع تحتها أو جنبها
  const [word, setWord] = useState("التوقيع");
  const [near, setNear] = useState("below");
  const [hits, setHits] = useState(null);
  const [hitNo, setHitNo] = useState(0);
  const placeAt = (hit, where = near) => {
    if (!hit) return;
    // عند كلمة: حجم أصغر شوي عشان ما يغطي اللي تحته، ويبقى داخل الصفحة
    const w = Math.min(widthPct, 0.24);
    if (w !== widthPct) setWidthPct(w);
    const ratio = sig?.ratio ?? 0.35;
    const hFrac = w * hit.aspect * ratio; // طول التوقيع كنسبة من طول الصفحة
    const gap = 0.004;
    const inX = (x) => Math.min(1 - w / 2 - 0.02, Math.max(w / 2 + 0.02, x));
    const inY = (y) => Math.min(1 - hFrac / 2, Math.max(hFrac / 2, y));
    setPageNo(hit.page);
    setResult(null);
    if (where === "below") setPos({ x: inX((hit.x0 + hit.x1) / 2), y: inY(hit.bottom + gap + hFrac / 2) });
    else {
      // جنبها: بعد الكلمة في اتجاه الكتابة (العربي لليسار)
      const cx = hit.rtl ? hit.x0 - gap * 2 - w / 2 : hit.x1 + gap * 2 + w / 2;
      setPos({ x: inX(cx), y: inY((hit.top + hit.bottom) / 2) });
    }
  };
  const search = async () => {
    setHits(null);
    const found = await findWordInPdf(doc, word).catch(() => []);
    setHits(found);
    setHitNo(0);
    placeAt(found[0]);
  };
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
    if (!sig) return setError(t("ارسم توقيعك أول."));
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
      noteToolError(e);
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
              <SignatureInput sig={sig} onChange={(v) => { setSig(v); setResult(null); }} />
            </div>

            <div className="grid gap-3">
              <p className="m-0 label">{t("٢. حط التوقيع مكانه: اسحبه على الصفحة")}</p>
              <div className="flex items-center gap-2">
                <button type="button" className="btn btn-sm btn-paper !min-h-10" disabled={pageNo <= 1} onClick={() => setPageNo((p) => p - 1)}>{t("السابقة")}</button>
                <span className="font-bold">{t("صفحة {v0} من {v1}", { v0: num(pageNo), v1: num(file.pageCount) })}</span>
                <button type="button" className="btn btn-sm btn-paper !min-h-10" disabled={pageNo >= file.pageCount} onClick={() => setPageNo((p) => p + 1)}>{t("التالية")}</button>
              </div>
              {doc && (
                <details className="rounded-[16px] border-2 border-ink bg-card p-3">
                  <summary className="font-bold cursor-pointer">{t("أو حطه عند كلمة في الملف")}</summary>
                  <div className="grid gap-2 mt-2">
                  <div className="flex flex-wrap gap-2">
                    <input id="sign-word" aria-label={t("الكلمة")} className="field flex-1 min-w-[140px]" dir="auto" value={word} onChange={(e) => setWord(e.target.value)} onKeyDown={(e) => e.key === "Enter" && search()} placeholder={t("مثل: التوقيع أو Signature")} />
                    <button type="button" className="btn btn-sm btn-paper !min-h-10" disabled={!word.trim()} onClick={search}>{t("حطه عندها")}</button>
                  </div>
                  <div role="group" aria-label={t("مكان التوقيع من الكلمة")} className="flex flex-wrap gap-2">
                    <button type="button" className="chip" aria-pressed={near === "below"} onClick={() => { setNear("below"); hits?.[hitNo] && placeAt(hits[hitNo], "below"); }}>{t("تحتها")}</button>
                    <button type="button" className="chip" aria-pressed={near === "beside"} onClick={() => { setNear("beside"); hits?.[hitNo] && placeAt(hits[hitNo], "beside"); }}>{t("جنبها")}</button>
                  </div>
                  {hits && hits.length === 0 && <p className="m-0 text-[14px] text-[#b0354f]" role="status">{t("ما لقينا الكلمة في الملف. اكتبها مثل ما هي، أو اسحب التوقيع بإيدك (الملفات الممسوحة صور ما فيها نص).")}</p>}
                  {hits && hits.length > 0 && (
                    <div className="flex flex-wrap items-center gap-2 text-[14px]" role="status">
                      <span>{t("لقيناها في صفحة {v0} ({v1} من {v2}). تقدر تعدّل المكان بالسحب.", { v0: num(hits[hitNo].page), v1: num(hitNo + 1), v2: num(hits.length) })}</span>
                      {hits.length > 1 && <button type="button" className="btn btn-sm btn-paper !min-h-9" onClick={() => { const k = (hitNo + 1) % hits.length; setHitNo(k); placeAt(hits[k]); }}>{t("المكان اللي بعده")}</button>}
                    </div>
                  )}
                  </div>
                </details>
              )}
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
