import { useRef, useState } from "react";
import { PDF_HUB, PDF_TOOLS } from "../../../shared/tools";
import { Field } from "../../components/Field";
import { ToolShell } from "./ToolShell";
import { baseName, downloadBlob, formatBytes, MAX_TOTAL_BYTES, num, pdfErrorMessage, tick } from "./pdf/engine";
import { parseRanges, rangesToSet } from "./pdf/ranges";
import { FileBar, renderPageToCanvas, useSinglePdf } from "./pdf/shared";
import { ErrorNote, FileDrop, ProgressPanel, ResultCard } from "./pdf/ui";

const META = PDF_TOOLS.find((t) => t.slug === "to-images");
const QUALITY = [
  { id: 1100, name: "عادية", note: "تكفي للشاشة والمشاركة" },
  { id: 1700, name: "عالية", note: "نص واضح، تصلح للطباعة العادية" },
  { id: 2400, name: "عالية جدًا", note: "ملفات أكبر وأبطأ" },
];
const MAX_PAGES = 100;

const toBlob = (canvas, type, q) => new Promise((resolve, reject) => canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("toBlob"))), type, q));

// PDF إلى صور (JPG أو PNG): كل صفحة صورة، وتنزل في ZIP لو أكثر من وحدة
export default function PdfToImages() {
  const { file, doc, loading, error, setError, choose, reset } = useSinglePdf();
  const [format, setFormat] = useState("jpg");
  const [width, setWidth] = useState(1700);
  const [rangeText, setRangeText] = useState("");
  const [progress, setProgress] = useState(null);
  const [result, setResult] = useState(null);
  const cancel = useRef(false);

  const parsed = file ? parseRanges(rangeText, file.pageCount) : { ranges: [] };

  const run = async () => {
    setError("");
    setResult(null);
    if (!doc) return setError("ما قدرنا نجهّز الملف للتحويل. جرّب ملف ثاني.");
    if (parsed.error) return setError(parsed.error);
    const pageNumbers = parsed.ranges.length ? [...rangesToSet(parsed.ranges)].sort((a, b) => a - b) : Array.from({ length: file.pageCount }, (_, i) => i + 1);
    if (pageNumbers.length > MAX_PAGES) return setError(`الحد ${num(MAX_PAGES)} صفحة في المرة الوحدة. حدد صفحات أقل.`);
    cancel.current = false;
    setProgress(0);
    try {
      const base = baseName(file.name);
      const ext = format === "jpg" ? "jpg" : "png";
      const mime = format === "jpg" ? "image/jpeg" : "image/png";
      const files = {};
      for (let i = 0; i < pageNumbers.length; i++) {
        if (cancel.current) return;
        setProgress(i / pageNumbers.length);
        const canvas = await renderPageToCanvas(doc, pageNumbers[i], width);
        const blob = await toBlob(canvas, mime, 0.92);
        files[`${base}-${pageNumbers[i]}.${ext}`] = new Uint8Array(await blob.arrayBuffer());
        canvas.width = canvas.height = 0;
        await tick();
      }
      const names = Object.keys(files);
      if (names.length === 1) {
        setResult({ blob: new Blob([files[names[0]]], { type: mime }), name: names[0], count: 1 });
      } else {
        const { zipSync } = await import("fflate");
        setResult({ blob: new Blob([zipSync(files, { level: 0 })], { type: "application/zip" }), name: `${base}-صور.zip`, count: names.length });
      }
    } catch (e) {
      setError(pdfErrorMessage(e, file.name));
    } finally {
      setProgress(null);
    }
  };

  const busy = loading || progress !== null;
  return (
    <ToolShell meta={META} parent={PDF_HUB}>
      <div className="grid gap-5">
        {!file ? (
          <FileDrop accept="application/pdf,.pdf" disabled={loading} onFiles={(f) => { setResult(null); choose(f); }} title="اضغط واختر ملف PDF (أو اسحبه هنا)" hint={`ملف واحد · لين ${formatBytes(MAX_TOTAL_BYTES)}`} />
        ) : (
          <FileBar file={file} disabled={busy} onReset={() => { reset(); setResult(null); }} />
        )}
        {loading && <ProgressPanel label="جاري قراءة الملف…" value={0.5} />}
        <ErrorNote>{error}</ErrorNote>

        {file && (
          <>
            <div role="group" aria-label="نوع الصورة" className="flex flex-wrap gap-2.5">
              <button type="button" className="chip" aria-pressed={format === "jpg"} onClick={() => setFormat("jpg")}>JPG (أخف)</button>
              <button type="button" className="chip" aria-pressed={format === "png"} onClick={() => setFormat("png")}>PNG (أوضح، أكبر)</button>
            </div>
            <fieldset className="border-0 p-0 m-0 grid gap-2.5" disabled={busy}>
              <legend className="label">الجودة</legend>
              {QUALITY.map((q) => (
                <label key={q.id} className={`flex items-start gap-3 rounded-[16px] border-2 border-ink p-3.5 cursor-pointer ${width === q.id ? "bg-mint" : "bg-card"}`}>
                  <input type="radio" name="quality" className="mt-1.5 w-5 h-5 accent-[var(--color-leaf)]" checked={width === q.id} onChange={() => setWidth(q.id)} />
                  <span>
                    <span className="block font-bold text-[17px]">{q.name}</span>
                    <span className="block text-[14px] text-ink-soft">{q.note}</span>
                  </span>
                </label>
              ))}
            </fieldset>
            <Field id="pi-range" label="الصفحات (اتركها فاضية لكل الصفحات)" dir="ltr" placeholder="1-3, 5" value={rangeText} onChange={(e) => { setRangeText(e.target.value); setResult(null); }} error={parsed.error} />
            {progress !== null ? (
              <ProgressPanel label="جاري تحويل الصفحات…" value={progress} onCancel={() => (cancel.current = true)} />
            ) : (
              <div>
                <button type="button" className="btn btn-pink" disabled={busy} onClick={run}>حوّل إلى صور</button>
              </div>
            )}
          </>
        )}

        {result && (
          <ResultCard title="جاهز!" downloadLabel={result.count > 1 ? "نزّل الصور (ZIP)" : "نزّل الصورة"} onDownload={() => downloadBlob(result.blob, result.name)} onReset={() => { reset(); setResult(null); }}>
            <p className="m-0">{num(result.count)} {result.count > 1 ? "صور" : "صورة"} · {formatBytes(result.blob.size)}</p>
          </ResultCard>
        )}
      </div>
    </ToolShell>
  );
}
