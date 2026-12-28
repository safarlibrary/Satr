import { noteToolError, toolError } from "../../lib/toolEvents";
import { useEffect, useRef, useState } from "react";
import { X } from "lucide-react";
import { IMAGE_TOOL } from "../../../shared/tools";
import { takeHandoff } from "./handoff";
import { convertImage, FORMATS } from "./image/convert";
import { ToolShell } from "./ToolShell";
import { baseName, downloadBlob, formatBytes, MAX_FILES, MAX_TOTAL_BYTES, num, tick } from "./pdf/engine";
import { isImageFile } from "./pdf/images";
import { ErrorNote, FileDrop, ProgressPanel, ResultCard } from "./pdf/ui";
import { translate as t } from "../../lib/i18n";

// المهام الجاهزة عشان الطالب ما يحتاج يفهم الإعدادات
const TASKS = [
  { id: "compress", name: "صغّر الحجم", note: "نفس الشكل تقريبًا، حجم أصغر بكثير" },
  { id: "target", name: "أقل من حجم معيّن", note: "للمواقع اللي تطلب صورة أقل من ٢٠٠ ك.ب مثلًا" },
  { id: "convert", name: "غيّر الصيغة", note: "HEIC أو PNG أو WebP ← JPG، أو العكس" },
];
const SIDES = [
  { id: 0, name: "الأصلي" },
  { id: 2000, name: "كبير (٢٠٠٠)" },
  { id: 1280, name: "متوسط (١٢٨٠)" },
  { id: 800, name: "صغير (٨٠٠)" },
];
const TARGETS = [100, 200, 500, 1000];

let ids = 0;

export default function ImageTool() {
  const [items, setItems] = useState([]);
  const [task, setTask] = useState("compress");
  const [format, setFormat] = useState("jpg");
  const [side, setSide] = useState(2000);
  const [targetKB, setTargetKB] = useState(200);
  const [progress, setProgress] = useState(null);
  const [result, setResult] = useState(null);
  const [error, setError] = useState("");
  const cancel = useRef(false);

  const add = (files) => {
    setError("");
    setResult(null);
    const imgs = files.filter(isImageFile);
    if (imgs.length < files.length) setError(t("تجاهلنا ملفات مو صور."));
    setItems((cur) => {
      const next = [...cur, ...imgs.map((f) => ({ id: ++ids, file: f }))];
      if (next.length > MAX_FILES) {
        setError(t("الحد {v0} صورة في المرة.", { v0: num(MAX_FILES) }));
        return next.slice(0, MAX_FILES);
      }
      if (next.reduce((s, i) => s + i.file.size, 0) > MAX_TOTAL_BYTES) {
        setError(t("المجموع أكبر من {v0}.", { v0: formatBytes(MAX_TOTAL_BYTES) }));
        return cur;
      }
      return next;
    });
  };

  useEffect(() => {
    const h = takeHandoff();
    if (h?.files.length) add(h.files);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const opts = () => {
    if (task === "compress") return { format: "jpg", maxSide: side || 2000, quality: 0.78 };
    if (task === "target") return { format: "jpg", maxSide: side, quality: 0.9, targetKB };
    return { format, maxSide: side, quality: 0.9 };
  };

  const run = async () => {
    setError("");
    setResult(null);
    if (task === "target" && !(targetKB >= 10)) return setError(t("اكتب حجم ١٠ ك.ب أو أكثر."));
    cancel.current = false;
    setProgress(0);
    const files = {};
    const rows = [];
    let failed = 0;
    try {
      for (let i = 0; i < items.length; i++) {
        if (cancel.current) return;
        setProgress(i / items.length);
        const { file } = items[i];
        try {
          let out = await convertImage(file, opts());
          // الضغط زاد الحجم (صورة صغيرة أصلًا)؟ نرجّع الأصلية لو المتصفح يفهمها وأبعادها مناسبة
          const o = opts();
          const keepable = /^image\/(jpeg|png|webp)$/.test(file.type) && (!o.maxSide || Math.max(out.srcWidth, out.srcHeight) <= o.maxSide);
          if (task !== "convert" && keepable && out.blob.size >= file.size) {
            out = { ...out, blob: file, ext: file.type === "image/jpeg" ? "jpg" : file.type.split("/")[1], width: out.srcWidth, height: out.srcHeight };
          }
          let name = `${baseName(file.name)}.${out.ext}`;
          for (let n = 2; files[name]; n++) name = `${baseName(file.name)}-${n}.${out.ext}`;
          files[name] = new Uint8Array(await out.blob.arrayBuffer());
          rows.push({ name, before: file.size, after: out.blob.size, w: out.width, h: out.height, type: out.blob.type || "image/jpeg", overTarget: task === "target" && out.blob.size > targetKB * 1024 });
        } catch (e) {
          noteToolError(e);
          failed += 1;
        }
        await tick();
      }
      const names = Object.keys(files);
      if (!names.length) return setError(t("ما قدرنا نقرأ الصور. جرّب صور ثانية."));
      let blob, name;
      if (names.length === 1) {
        blob = new Blob([files[names[0]]], { type: rows[0].type });
        name = names[0];
      } else {
        const { zipSync } = await import("fflate");
        blob = new Blob([zipSync(files, { level: 0 })], { type: "application/zip" });
        name = t("صور-سفر.zip");
      }
      setResult({ blob, name, rows, failed });
      if (failed) toolError(`ما قدرنا نقرأ ${failed} صورة من ${items.length}`);
    } finally {
      setProgress(null);
    }
  };

  const busy = progress !== null;
  const before = items.reduce((s, i) => s + i.file.size, 0);
  return (
    <ToolShell meta={IMAGE_TOOL}>
      <div className="grid gap-5">
        <FileDrop accept="image/*,.heic,.heif" multiple disabled={busy} onFiles={add} title={items.length ? t("أضف صور ثانية") : t("اضغط واختر صورك (أو اسحبها هنا)")} hint={t("JPG وPNG وWebP وصور الآيفون HEIC · لين {v0} صورة", { v0: num(MAX_FILES) })} />
        <ErrorNote>{error}</ErrorNote>

        {items.length > 0 && (
          <>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="font-bold">{num(items.length)} {items.length > 1 ? t("صور") : t("صورة")} · {formatBytes(before)}</span>
              <button type="button" className="btn btn-sm btn-paper" disabled={busy} onClick={() => { setItems([]); setResult(null); }}>{t("امسح الكل")}</button>
            </div>
            <ul className="list-none p-0 m-0 flex flex-wrap gap-2">
              {items.map((it) => (
                <li key={it.id} className="tag !bg-card inline-flex items-center gap-1 max-w-full">
                  <span className="truncate max-w-[180px]" dir="auto">{t(it.file.name)}</span>
                  <button type="button" aria-label={t("شيل {name}", { name: it.file.name })} disabled={busy} className="grid place-items-center w-7 h-7 rounded-full hover:bg-pink" onClick={() => { setItems((c) => c.filter((x) => x.id !== it.id)); setResult(null); }}>
                    <X size={16} aria-hidden="true" />
                  </button>
                </li>
              ))}
            </ul>

            <fieldset className="border-0 p-0 m-0 grid gap-2.5" disabled={busy}>
              <legend className="label">{t("وش تبي تسوي؟")}</legend>
              {TASKS.map((k) => (
                <label key={k.id} className={`flex items-start gap-3 rounded-[16px] border-2 border-ink p-3.5 cursor-pointer ${task === k.id ? "bg-mint" : "bg-card"}`}>
                  <input type="radio" name="task" className="mt-1.5 w-5 h-5 accent-[var(--color-leaf)]" checked={task === k.id} onChange={() => { setTask(k.id); setResult(null); }} />
                  <span>
                    <span className="block font-bold text-[17px]">{t(k.name)}</span>
                    <span className="block text-[14px] text-ink-soft">{t(k.note)}</span>
                  </span>
                </label>
              ))}
            </fieldset>

            {task === "target" && (
              <div className="grid gap-2">
                <label htmlFor="img-kb" className="label">{t("الحجم الأقصى لكل صورة (ك.ب)")}</label>
                <div className="flex flex-wrap gap-2">
                  {TARGETS.map((kb) => (
                    <button key={kb} type="button" className="chip" aria-pressed={targetKB === kb} onClick={() => { setTargetKB(kb); setResult(null); }}>{kb >= 1000 ? t("١ م.ب") : t("{v0} ك.ب", { v0: num(kb) })}</button>
                  ))}
                </div>
                <input id="img-kb" className="field max-w-[160px]" type="number" inputMode="numeric" min={10} dir="ltr" value={targetKB} onChange={(e) => { setTargetKB(Number(e.target.value)); setResult(null); }} />
              </div>
            )}
            {task === "convert" && (
              <div role="group" aria-label={t("الصيغة الجديدة")} className="flex flex-wrap gap-2">
                {Object.entries(FORMATS).map(([id, f]) => (
                  <button key={id} type="button" className="chip" aria-pressed={format === id} onClick={() => { setFormat(id); setResult(null); }}>{t(f.name)}</button>
                ))}
              </div>
            )}
            <div className="grid gap-2">
              <p className="m-0 label">{t("الأبعاد (أطول ضلع بالبكسل)")}</p>
              <div role="group" aria-label={t("الأبعاد")} className="flex flex-wrap gap-2">
                {SIDES.filter((s) => task !== "compress" || s.id).map((s) => (
                  <button key={s.id} type="button" className="chip" aria-pressed={side === s.id} onClick={() => { setSide(s.id); setResult(null); }}>{t(s.name)}</button>
                ))}
              </div>
            </div>

            {busy ? (
              <ProgressPanel label={t("جاري تجهيز الصور…")} value={progress} onCancel={() => (cancel.current = true)} />
            ) : (
              <div>
                <button type="button" className="btn btn-pink" onClick={run}>{t("جهّز الصور")}</button>
              </div>
            )}
          </>
        )}

        {result && (
          <ResultCard title={t("جاهز!")} downloadLabel={result.rows.length > 1 ? t("نزّل الصور (ZIP)") : t("نزّل الصورة")} onDownload={() => downloadBlob(result.blob, result.name)} onReset={() => { setItems([]); setResult(null); }}>
            <ul className="list-none p-0 m-0 grid gap-1 text-[14px]">
              {result.rows.slice(0, 8).map((r) => (
                <li key={t(r.name)} className="flex flex-wrap justify-between gap-x-3">
                  <span className="truncate max-w-[60%]" dir="auto">{t(r.name)}</span>
                  <span className={r.overTarget ? "text-[#8c2640] font-bold" : "text-ink-soft"}>{formatBytes(r.before)} ← {formatBytes(r.after)} · {num(r.w)}×{num(r.h)}</span>
                </li>
              ))}
              {result.rows.length > 8 && <li className="text-ink-soft">{t("و{n} غيرها", { n: num(result.rows.length - 8) })}</li>}
            </ul>
            {result.rows.some((r) => r.overTarget) && <p className="m-0 text-[14px] text-[#8c2640]">{t("بعض الصور ما نزلت تحت الحجم المطلوب حتى بأقل جودة. جرّب أبعاد أصغر.")}</p>}
            {result.failed > 0 && <p className="m-0 text-[14px] text-ink-soft">{t("ما قدرنا نقرأ {n} صورة.", { n: num(result.failed) })}</p>}
          </ResultCard>
        )}
      </div>
    </ToolShell>
  );
}
