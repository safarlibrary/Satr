import { noteToolError } from "../../lib/toolEvents";
import { useEffect, useRef, useState } from "react";
import { SVG_TOOL } from "../../../shared/tools";
import { takeHandoff } from "./handoff";
import { readForVector, vectorize } from "./image/vectorize";
import { CHECKER } from "./SignatureTool";
import { ToolShell } from "./ToolShell";
import { baseName, downloadBlob, formatBytes } from "./pdf/engine";
import { isImageFile } from "./pdf/images";
import { ErrorNote, FileDrop, ProgressPanel } from "./pdf/ui";
import { translate as t } from "../../lib/i18n";

const MODES = [
  { id: "color", name: "شعار أو رسمة", note: "بألوانها" },
  { id: "mono", name: "توقيع أو خط يدوي", note: "حتى لو مصوّر على ورقة" },
];

export default function SvgTool() {
  const [src, setSrc] = useState(null);
  const [mode, setMode] = useState("color");
  const [transparentBg, setTransparentBg] = useState(true);
  const [busy, setBusy] = useState(false);
  const [out, setOut] = useState(null);
  const [error, setError] = useState("");
  const srcUrl = useRef(null);

  const load = async (file, preset) => {
    setError("");
    setOut(null);
    if (!file || !isImageFile(file)) return setError(t("اختر صورة (PNG أو JPG أو WebP أو صورة آيفون)."));
    setBusy(true);
    try {
      const s = await readForVector(file);
      if (srcUrl.current) URL.revokeObjectURL(srcUrl.current);
      srcUrl.current = URL.createObjectURL(s.blob);
      setMode(preset?.mode ?? "color");
      setSrc({ ...s, url: srcUrl.current });
    } catch (e) {
      noteToolError(e);
      setBusy(false);
      setError(t("ما قدرنا نقرأ الصورة. جرّب صورة ثانية."));
    }
  };

  useEffect(() => {
    const h = takeHandoff();
    if (h?.files[0]) load(h.files[0], h.extra);
    return () => srcUrl.current && URL.revokeObjectURL(srcUrl.current);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // نحوّل تلقائي مع كل تغيير في الإعدادات
  useEffect(() => {
    if (!src) return;
    let stop = false;
    setBusy(true);
    const timer = setTimeout(async () => {
      try {
        const r = await vectorize(src, { mode, colors: 8, detail: "normal", transparentBg, ink: mode === "mono" ? src.ink : null });
        if (stop) return;
        if (!r.paths) {
          setOut(null);
          setError(mode === "mono" ? t("ما لقينا خطوط واضحة. جرّب صورة أوضح أو اختر «شعار أو رسمة ملوّنة».") : t("ما طلع شي. جرّب صورة أوضح."));
          return;
        }
        setError("");
        setOut((prev) => {
          if (prev) URL.revokeObjectURL(prev.url);
          return { ...r, url: URL.createObjectURL(r.blob) };
        });
      } catch (e) {
        noteToolError(e);
        if (!stop) setError(t("صار خطأ أثناء التحويل. جرّب صورة أصغر أو أعد تحميل الصفحة."));
      } finally {
        if (!stop) setBusy(false);
      }
    }, 150);
    return () => {
      stop = true;
      clearTimeout(timer);
    };
  }, [src, mode, transparentBg]);

  const reset = () => {
    setSrc(null);
    setOut(null);
    setError("");
    setBusy(false);
  };

  const preview = (url, alt) => (
    <div className={`rounded-[16px] border-2 border-ink h-[260px] sm:h-[320px] overflow-hidden p-3`} style={CHECKER}>
      <img src={url} alt={alt} className="block w-full h-full object-contain" />
    </div>
  );

  return (
    <ToolShell meta={SVG_TOOL}>
      <div className="grid gap-5">
        {!src ? (
          <FileDrop accept="image/*,.heic,.heif" disabled={busy} onFiles={(f) => load(f[0])} title={t("اختر الشعار أو الرسمة اللي تبيها SVG")} hint={t("PNG أو JPG أو صورة آيفون")} />
        ) : (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-[16px] border-2 border-ink bg-card p-3">
            <span className="min-w-0 truncate font-bold" dir="auto">{src.name}</span>
            <button type="button" className="btn btn-sm btn-paper" onClick={reset}>{t("غيّر الصورة")}</button>
          </div>
        )}
        {!src && busy && <ProgressPanel label={t("جاري قراءة الصورة…")} value={0.5} />}
        <ErrorNote>{error}</ErrorNote>

        {src && (
          <>
            {src.photoLike && mode === "color" && (
              <p role="note" className="m-0 rounded-[14px] border-2 border-ink/30 bg-butter/60 px-4 py-2.5 text-[15px]">
                <b>{t("هذي تبدو صورة حقيقية،")}</b> {t("وبتطلع مثل لوحة ألوان. الأداة للشعارات والرسومات.")}
              </p>
            )}

            <fieldset className="border-0 p-0 m-0 grid gap-2.5 sm:grid-cols-2">
              <legend className="label mb-2.5">{t("وش نوع الصورة؟")}</legend>
              {MODES.map((m) => (
                <label key={m.id} className={`flex items-start gap-3 rounded-[16px] border-2 border-ink p-3.5 cursor-pointer ${mode === m.id ? "bg-mint" : "bg-card"}`}>
                  <input type="radio" name="svg-mode" className="mt-1.5 w-5 h-5 accent-[var(--color-leaf)]" checked={mode === m.id} onChange={() => setMode(m.id)} />
                  <span>
                    <span className="block font-bold text-[17px]">{t(m.name)}</span>
                    <span className="block text-[14px] text-ink-soft">{t(m.note)}</span>
                  </span>
                </label>
              ))}
            </fieldset>

            {mode === "color" && src.bg && (
              <label className="inline-flex items-center gap-2.5 font-bold cursor-pointer w-fit">
                <input type="checkbox" className="w-5 h-5 accent-[var(--color-leaf)]" checked={transparentBg} onChange={(e) => setTransparentBg(e.target.checked)} />
                {t("شيل الخلفية (تصير شفافة)")}
              </label>
            )}

            <div className="grid gap-3 sm:grid-cols-2">
              <div className="grid gap-1.5 min-w-0">
                <span className="font-bold">{t("الأصل")}</span>
                {preview(src.url, t("الصورة الأصلية"))}
              </div>
              <div className="grid gap-1.5 min-w-0">
                <span className="font-bold">SVG {busy && <span className="font-normal text-ink-soft">{t("· جاري التحويل…")}</span>}</span>
                {out ? preview(out.url, t("الصورة بعد التحويل إلى SVG")) : <div className="rounded-[16px] border-2 border-ink h-[260px] sm:h-[320px] grid place-items-center text-ink-soft" style={CHECKER}>…</div>}
              </div>
            </div>

            {out && !busy && (
              <div className="panel stitched !rounded-[22px] p-5 grid gap-3" role="status">
                <p className="relative m-0 text-[20px] font-extrabold">{t("SVG جاهز")}</p>
                <p className="relative m-0 text-[14px] text-ink-soft">
                  <span dir="rtl">{formatBytes(out.blob.size)}</span> · {t("تكبّره لأي حجم بدون ما يتكسّر")}
                </p>
                <div className="relative flex flex-wrap gap-3">
                  <button type="button" className="btn btn-pink" onClick={() => downloadBlob(out.blob, `${baseName(src.name)}.svg`)}>{t("نزّل SVG")}</button>
                </div>
              </div>
            )}
          </>
        )}

        <p className="m-0 text-[15px] text-ink-soft">{t("يناسب الشعارات والرسومات والتواقيع. الصور الحقيقية (أشخاص، منتجات) ما تطلع حلوة.")}</p>
      </div>
    </ToolShell>
  );
}
