import { noteToolError } from "../../lib/toolEvents";
import { useState } from "react";
import { PDF_HUB, PDF_TOOLS } from "../../../shared/tools";
import { Field } from "../../components/Field";
import { ToolShell } from "./ToolShell";
import "./fonts";
import { baseName, downloadBlob, formatBytes, loadPdfLib, MAX_TOTAL_BYTES, num, pdfErrorMessage, tick } from "./pdf/engine";
import { FileBar, useSinglePdf } from "./pdf/shared";
import { textToPng } from "./pdf/textimage";
import { ErrorNote, FileDrop, ProgressPanel, ResultCard } from "./pdf/ui";
import { translate as t } from "../../lib/i18n";

const POSITIONS = [
  { id: "tr", name: "أعلى يمين" },
  { id: "tc", name: "أعلى وسط" },
  { id: "tl", name: "أعلى يسار" },
  { id: "br", name: "أسفل يمين" },
  { id: "bc", name: "أسفل وسط" },
  { id: "bl", name: "أسفل يسار" },
];
const FORMATS = [
  { id: "n", name: "١" },
  { id: "page", name: "صفحة ١ من ٥" },
  { id: "slash", name: "١ / ٥" },
];
const COLORS = [
  { id: "#6b7280", name: "رمادي" },
  { id: "#dc2626", name: "أحمر" },
  { id: "#2563eb", name: "أزرق" },
  { id: "#111827", name: "أسود" },
];
const LAYOUTS = [
  { id: "diag", name: "مائل في الوسط" },
  { id: "straight", name: "مستقيم في الوسط" },
  { id: "tiled", name: "مكرر على الصفحة" },
];
const SIZES = [
  { id: 0.07, name: "صغير" },
  { id: 0.11, name: "وسط" },
  { id: 0.16, name: "كبير" },
];

// ترقيم الصفحات + علامة مائية (نصية). النص يُرسم صورة عشان يطلع العربي سليم.
function Stamp({ mode }) {
  const meta = PDF_TOOLS.find((t) => t.slug === (mode === "numbers" ? "page-numbers" : "watermark"));
  const { file, loading, error, setError, choose, reset } = useSinglePdf();
  const [progress, setProgress] = useState(null);
  const [result, setResult] = useState(null);
  // ترقيم
  const [position, setPosition] = useState("bc");
  const [format, setFormat] = useState("n");
  const [arabicDigits, setArabicDigits] = useState(false);
  const [start, setStart] = useState("1");
  const [skipFirst, setSkipFirst] = useState(false);
  // علامة مائية
  const [text, setText] = useState("");
  const [color, setColor] = useState("#6b7280");
  const [opacity, setOpacity] = useState(25);
  const [layout, setLayout] = useState("diag");
  const [size, setSize] = useState(0.11);

  const run = async () => {
    setError("");
    setResult(null);
    if (mode === "watermark" && !text.trim()) return setError(t("اكتب نص العلامة المائية."));
    const startNum = Math.max(0, Math.floor(Number(start)) || 1);
    setProgress(0);
    try {
      const { PDFDocument, degrees } = await loadPdfLib();
      const pdf = await PDFDocument.load(file.bytes, { updateMetadata: false });
      const pages = pdf.getPages();
      const digit = (n) => (arabicDigits ? String(n).replace(/\d/g, (d) => "٠١٢٣٤٥٦٧٨٩"[d]) : String(n));
      const label = (n, total) => (format === "page" ? t("صفحة {v0} من {v1}", { v0: digit(n), v1: digit(total) }) : format === "slash" ? `${digit(n)} / ${digit(total)}` : digit(n));
      let skippedRotated = 0;

      let mark = null;
      if (mode === "watermark") {
        const colorHex = color;
        const base = Math.min(...pages.map((p) => Math.min(p.getWidth(), p.getHeight())));
        const px = Math.max(14, Math.round(base * size * 1.6));
        mark = { ...(await textToPng({ text: text.trim(), px, color: colorHex, weight: 800 })), image: null };
        mark.image = await pdf.embedPng(mark.bytes);
      }

      for (let i = 0; i < pages.length; i++) {
        const page = pages[i];
        const W = page.getWidth();
        const H = page.getHeight();
        const rot = page.getRotation().angle;
        if (mode === "numbers") {
          if (skipFirst && i === 0) continue;
          if (rot) {
            skippedRotated += 1;
            continue;
          }
          const img = await textToPng({ text: label(startNum + i, pages.length + startNum - 1), px: 12, color: "#111827", weight: 600 });
          const embedded = await pdf.embedPng(img.bytes);
          const margin = 24;
          const x = position[1] === "l" ? margin : position[1] === "r" ? W - margin - img.w : (W - img.w) / 2;
          const y = position[0] === "t" ? H - margin - img.h / 2 - 6 : margin - img.h / 2 + 6;
          page.drawImage(embedded, { x, y, width: img.w, height: img.h });
        } else {
          const draw = (cx, cy, angle) => {
            const rad = (angle * Math.PI) / 180;
            const w = mark.w;
            const h = mark.h;
            page.drawImage(mark.image, {
              x: cx - ((w / 2) * Math.cos(rad) - (h / 2) * Math.sin(rad)),
              y: cy - ((w / 2) * Math.sin(rad) + (h / 2) * Math.cos(rad)),
              width: w,
              height: h,
              rotate: degrees(angle),
              opacity: opacity / 100,
            });
          };
          // الدوران يُحسب بالنسبة لاتجاه عرض الصفحة
          const view = rot % 180 === 0 ? { vw: W, vh: H } : { vw: H, vh: W };
          const baseAngle = layout === "straight" ? 0 : layout === "tiled" ? 30 : Math.atan2(view.vh, view.vw) * (180 / Math.PI) * 0.9;
          const angle = (baseAngle + rot) % 360;
          if (layout === "tiled") {
            for (let gy = 0; gy < 4; gy++) for (let gx = 0; gx < 3; gx++) draw(((gx + 0.5) * W) / 3, ((gy + 0.5) * H) / 4, angle);
          } else {
            // لو النص أطول من الصفحة نصغّره عشان ما يطلع برا
            draw(W / 2, H / 2, angle);
          }
        }
        if (i % 5 === 0) {
          setProgress(i / pages.length);
          await tick();
        }
      }
      const blob = new Blob([await pdf.save({ useObjectStreams: true })], { type: "application/pdf" });
      setResult({ blob, skippedRotated });
    } catch (e) {
      noteToolError(e);
      setError(pdfErrorMessage(e, file.name));
    } finally {
      setProgress(null);
    }
  };

  const busy = loading || progress !== null;
  return (
    <ToolShell meta={meta} parent={PDF_HUB}>
      <div className="grid gap-5">
        {!file ? (
          <FileDrop accept="application/pdf,.pdf" disabled={loading} onFiles={(f) => { setResult(null); choose(f); }} title={t("اضغط واختر ملف PDF (أو اسحبه هنا)")} hint={t("ملف واحد · لين {v0}", { v0: formatBytes(MAX_TOTAL_BYTES) })} />
        ) : (
          <FileBar file={file} disabled={busy} onReset={() => { reset(); setResult(null); }} />
        )}
        {loading && <ProgressPanel label={t("جاري قراءة الملف…")} value={0.5} />}
        <ErrorNote>{error}</ErrorNote>

        {file && mode === "numbers" && (
          <>
            <fieldset className="border-0 p-0 m-0 grid gap-2" disabled={busy}>
              <legend className="label">{t("مكان الرقم")}</legend>
              <div className="flex flex-wrap gap-2">
                {POSITIONS.map((p) => (
                  <button key={p.id} type="button" className="chip" aria-pressed={position === p.id} onClick={() => { setPosition(p.id); setResult(null); }}>{t(p.name)}</button>
                ))}
              </div>
            </fieldset>
            <fieldset className="border-0 p-0 m-0 grid gap-2" disabled={busy}>
              <legend className="label">{t("الشكل")}</legend>
              <div className="flex flex-wrap gap-2">
                {FORMATS.map((f) => (
                  <button key={f.id} type="button" className="chip" aria-pressed={format === f.id} onClick={() => { setFormat(f.id); setResult(null); }}>{t(f.name)}</button>
                ))}
              </div>
            </fieldset>
            <div className="flex flex-wrap gap-4 items-end">
              <div className="w-40">
                <Field id="pn-start" label={t("يبدأ من الرقم")} type="number" min={0} dir="ltr" value={start} onChange={(e) => { setStart(e.target.value); setResult(null); }} />
              </div>
              <label className="flex items-center gap-2 font-bold min-h-11">
                <input type="checkbox" className="w-5 h-5 accent-[var(--color-leaf)]" checked={arabicDigits} onChange={(e) => { setArabicDigits(e.target.checked); setResult(null); }} />
                {t("أرقام عربية (١٢٣)")}
              </label>
              <label className="flex items-center gap-2 font-bold min-h-11">
                <input type="checkbox" className="w-5 h-5 accent-[var(--color-leaf)]" checked={skipFirst} onChange={(e) => { setSkipFirst(e.target.checked); setResult(null); }} />
                {t("لا ترقّم الصفحة الأولى (الغلاف)")}
              </label>
            </div>
          </>
        )}

        {file && mode === "watermark" && (
          <>
            <Field id="wm-text" label={t("نص العلامة المائية")} placeholder={t("مثل: سري، نسخة أولية، اسمك")} value={text} maxLength={40} onChange={(e) => { setText(e.target.value); setResult(null); }} />
            <fieldset className="border-0 p-0 m-0 grid gap-2" disabled={busy}>
              <legend className="label">{t("اللون")}</legend>
              <div className="flex flex-wrap gap-2">
                {COLORS.map((c) => (
                  <button key={c.id} type="button" className="chip" aria-pressed={color === c.id} onClick={() => { setColor(c.id); setResult(null); }}>{t(c.name)}</button>
                ))}
              </div>
            </fieldset>
            <fieldset className="border-0 p-0 m-0 grid gap-2" disabled={busy}>
              <legend className="label">{t("الشكل")}</legend>
              <div className="flex flex-wrap gap-2">
                {LAYOUTS.map((l) => (
                  <button key={l.id} type="button" className="chip" aria-pressed={layout === l.id} onClick={() => { setLayout(l.id); setResult(null); }}>{t(l.name)}</button>
                ))}
              </div>
            </fieldset>
            <fieldset className="border-0 p-0 m-0 grid gap-2" disabled={busy}>
              <legend className="label">{t("الحجم")}</legend>
              <div className="flex flex-wrap gap-2">
                {SIZES.map((s) => (
                  <button key={s.id} type="button" className="chip" aria-pressed={size === s.id} onClick={() => { setSize(s.id); setResult(null); }}>{t(s.name)}</button>
                ))}
              </div>
            </fieldset>
            <label className="grid gap-1.5 font-bold">
              {t("الشفافية: {v}٪", { v: num(opacity) })}
              <input type="range" min={10} max={80} step={5} value={opacity} onChange={(e) => { setOpacity(Number(e.target.value)); setResult(null); }} className="w-full accent-[var(--color-leaf)]" />
            </label>
          </>
        )}

        {file && (progress !== null ? (
          <ProgressPanel label={mode === "numbers" ? t("جاري الترقيم…") : t("جاري إضافة العلامة…")} value={progress} />
        ) : (
          <div>
            <button type="button" className="btn btn-pink" disabled={busy} onClick={run}>{mode === "numbers" ? t("رقّم الصفحات") : t("أضف العلامة المائية")}</button>
          </div>
        ))}

        {result && (
          <ResultCard title={t("جاهز!")} onDownload={() => downloadBlob(result.blob, `${baseName(file.name)}-${mode === "numbers" ? t("مرقّم") : t("بعلامة")}.pdf`)} onReset={() => { reset(); setResult(null); }}>
            <p className="m-0">{formatBytes(result.blob.size)}</p>
            {result.skippedRotated > 0 && <p className="m-0 text-ink-soft">{t("ما رقّمنا {n} صفحة لأنها مدوّرة. دوّرها بأداة التدوير وبعدين رقّم.", { n: num(result.skippedRotated) })}</p>}
          </ResultCard>
        )}
      </div>
    </ToolShell>
  );
}

export const PdfNumbers = () => <Stamp mode="numbers" />;
export const PdfWatermark = () => <Stamp mode="watermark" />;
