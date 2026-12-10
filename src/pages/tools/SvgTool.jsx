import { useEffect, useRef, useState } from "react";
import { SVG_TOOL } from "../../../shared/tools";
import { takeHandoff } from "./handoff";
import { readForVector, vectorize } from "./image/vectorize";
import { CHECKER } from "./SignatureTool";
import { ToolShell } from "./ToolShell";
import { baseName, downloadBlob, formatBytes, num } from "./pdf/engine";
import { isImageFile } from "./pdf/images";
import { ErrorNote, FileDrop, ProgressPanel } from "./pdf/ui";

const MODES = [
  { id: "color", name: "شعار أو رسمة ملوّنة", note: "ألوان قليلة وحدود واضحة، مثل الشعارات والأيقونات والرسومات" },
  { id: "mono", name: "لون واحد", note: "توقيع، خط يدوي، أو شعار بلون واحد. ينفع حتى لو مصوّر على ورقة" },
];
const COLORS = [2, 4, 6, 8, 12, 16];
const DETAILS = [
  { id: "smooth", name: "ناعم" },
  { id: "normal", name: "متوسط" },
  { id: "fine", name: "دقيق" },
];
const INKS = [
  { id: "original", name: "لونه الأصلي" },
  { id: "#111827", name: "أسود" },
  { id: "#1d3fae", name: "أزرق" },
];

export default function SvgTool() {
  const [src, setSrc] = useState(null);
  const [mode, setMode] = useState("color");
  const [colors, setColors] = useState(8);
  const [detail, setDetail] = useState("normal");
  const [ink, setInk] = useState("original");
  const [transparentBg, setTransparentBg] = useState(true);
  const [zoom, setZoom] = useState(false);
  const [busy, setBusy] = useState(false);
  const [out, setOut] = useState(null);
  const [error, setError] = useState("");
  const [copied, setCopied] = useState(false);
  const srcUrl = useRef(null);

  const load = async (file, preset) => {
    setError("");
    setOut(null);
    if (!file || !isImageFile(file)) return setError("اختر صورة (PNG أو JPG أو WebP أو صورة آيفون).");
    setBusy(true);
    try {
      const s = await readForVector(file);
      if (srcUrl.current) URL.revokeObjectURL(srcUrl.current);
      srcUrl.current = URL.createObjectURL(s.blob);
      setMode(preset?.mode ?? "color");
      setSrc({ ...s, url: srcUrl.current });
    } catch {
      setBusy(false);
      setError("ما قدرنا نقرأ الصورة. جرّب صورة ثانية.");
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
    const t = setTimeout(async () => {
      try {
        const r = await vectorize(src, { mode, colors, detail, transparentBg, ink: mode === "mono" ? (ink === "original" ? src.ink : ink) : null });
        if (stop) return;
        if (!r.paths) {
          setOut(null);
          setError(mode === "mono" ? "ما لقينا خطوط واضحة. جرّب صورة أوضح أو اختر «شعار أو رسمة ملوّنة»." : "ما طلع شي. جرّب ألوان أكثر أو «دقيق».");
          return;
        }
        setError("");
        setOut((prev) => {
          if (prev) URL.revokeObjectURL(prev.url);
          return { ...r, url: URL.createObjectURL(r.blob) };
        });
      } catch {
        if (!stop) setError("صار خطأ أثناء التحويل. جرّب صورة أصغر أو أعد تحميل الصفحة.");
      } finally {
        if (!stop) setBusy(false);
      }
    }, 150);
    return () => {
      stop = true;
      clearTimeout(t);
    };
  }, [src, mode, colors, detail, ink, transparentBg]);

  const reset = () => {
    setSrc(null);
    setOut(null);
    setError("");
    setBusy(false);
  };

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(out.svg);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      setError("المتصفح ما سمح بالنسخ. نزّل الملف بدالها.");
    }
  };

  const preview = (url, alt) => (
    <div className={`rounded-[16px] border-2 border-ink h-[260px] sm:h-[320px] ${zoom ? "overflow-auto" : "overflow-hidden"} p-3`} style={CHECKER}>
      <img src={url} alt={alt} className={zoom ? "block max-w-none w-[300%]" : "block w-full h-full object-contain"} />
    </div>
  );

  return (
    <ToolShell meta={SVG_TOOL}>
      <div className="grid gap-5">
        {!src ? (
          <FileDrop accept="image/*,.heic,.heif" disabled={busy} onFiles={(f) => load(f[0])} title="اختر الشعار أو الرسمة اللي تبيها SVG" hint="PNG أو JPG أو WebP أو صورة آيفون · كل ما كانت أوضح طلعت أحسن" />
        ) : (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-[16px] border-2 border-ink bg-card p-3">
            <span className="min-w-0 truncate font-bold" dir="auto">{src.name}</span>
            <button type="button" className="btn btn-sm btn-paper" onClick={reset}>غيّر الصورة</button>
          </div>
        )}
        {!src && busy && <ProgressPanel label="جاري قراءة الصورة…" value={0.5} />}
        <ErrorNote>{error}</ErrorNote>

        {src && (
          <>
            {src.photoLike && mode === "color" && (
              <p role="note" className="m-0 rounded-[14px] border-2 border-ink/30 bg-butter/60 px-4 py-2.5 text-[15px]">
                <b>هذي تبدو صورة حقيقية.</b> التحويل لـ SVG يناسب الشعارات والرسومات، والصور الحقيقية تطلع مثل لوحة ألوان وحجمها كبير. لو تبي تصغّر الصورة استخدم «ضغط وتحويل الصور».
              </p>
            )}

            <fieldset className="border-0 p-0 m-0 grid gap-2.5 sm:grid-cols-2">
              <legend className="label mb-2.5">وش نوع الصورة؟</legend>
              {MODES.map((m) => (
                <label key={m.id} className={`flex items-start gap-3 rounded-[16px] border-2 border-ink p-3.5 cursor-pointer ${mode === m.id ? "bg-mint" : "bg-card"}`}>
                  <input type="radio" name="svg-mode" className="mt-1.5 w-5 h-5 accent-[var(--color-leaf)]" checked={mode === m.id} onChange={() => setMode(m.id)} />
                  <span>
                    <span className="block font-bold text-[17px]">{m.name}</span>
                    <span className="block text-[14px] text-ink-soft">{m.note}</span>
                  </span>
                </label>
              ))}
            </fieldset>

            {mode === "color" ? (
              <div className="grid gap-2">
                <p className="m-0 label">عدد الألوان</p>
                <div role="group" aria-label="عدد الألوان" className="flex flex-wrap gap-2">
                  {COLORS.map((c) => (
                    <button key={c} type="button" className="chip" aria-pressed={colors === c} onClick={() => setColors(c)}>{num(c)}</button>
                  ))}
                </div>
                {src.bg && (
                  <label className="inline-flex items-center gap-2.5 font-bold cursor-pointer w-fit">
                    <input type="checkbox" className="w-5 h-5 accent-[var(--color-leaf)]" checked={transparentBg} onChange={(e) => setTransparentBg(e.target.checked)} />
                    شيل الخلفية (تصير شفافة)
                  </label>
                )}
              </div>
            ) : (
              <div className="grid gap-2">
                <p className="m-0 label">اللون</p>
                <div role="group" aria-label="اللون" className="flex flex-wrap gap-2">
                  {INKS.map((c) => (
                    <button key={c.id} type="button" className="chip" aria-pressed={ink === c.id} onClick={() => setInk(c.id)}>{c.name}</button>
                  ))}
                </div>
              </div>
            )}

            <div className="grid gap-2">
              <p className="m-0 label">الحواف</p>
              <div role="group" aria-label="الحواف" className="flex flex-wrap gap-2">
                {DETAILS.map((d) => (
                  <button key={d.id} type="button" className="chip" aria-pressed={detail === d.id} onClick={() => setDetail(d.id)}>{d.name}</button>
                ))}
              </div>
              <p className="m-0 text-[14px] text-ink-soft">«ناعم» يعطي منحنيات أنظف وملف أصغر، و«دقيق» يحافظ على التفاصيل الصغيرة.</p>
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <div className="grid gap-1.5 min-w-0">
                <span className="font-bold">الأصل</span>
                {preview(src.url, "الصورة الأصلية")}
              </div>
              <div className="grid gap-1.5 min-w-0">
                <span className="font-bold">SVG {busy && <span className="font-normal text-ink-soft">· جاري التحويل…</span>}</span>
                {out ? preview(out.url, "الصورة بعد التحويل إلى SVG") : <div className="rounded-[16px] border-2 border-ink h-[260px] sm:h-[320px] grid place-items-center text-ink-soft" style={CHECKER}>…</div>}
              </div>
            </div>
            <label className="inline-flex items-center gap-2.5 font-bold cursor-pointer w-fit">
              <input type="checkbox" className="w-5 h-5 accent-[var(--color-leaf)]" checked={zoom} onChange={(e) => setZoom(e.target.checked)} />
              قرّب عشان تشوف الحواف
            </label>

            {out && !busy && (
              <div className="panel stitched !rounded-[22px] p-5 grid gap-3" role="status">
                <p className="relative m-0 text-[20px] font-extrabold">SVG جاهز</p>
                <p className="relative m-0 text-[14px] text-ink-soft">
                  <span dir="rtl">{formatBytes(out.blob.size)}</span> · {num(out.fills)} {out.fills === 1 ? "لون" : "ألوان"} · {num(out.paths)} شكل
                </p>
                {out.blob.size > 1.5 * 1048576 && <p className="relative m-0 text-[14px] text-[#8c2640]">الملف كبير. قلّل الألوان أو اختر «ناعم» عشان يصغر ويسهل تعديله.</p>}
                <div className="relative flex flex-wrap gap-3">
                  <button type="button" className="btn btn-pink" onClick={() => downloadBlob(out.blob, `${baseName(src.name)}.svg`)}>نزّل SVG</button>
                  <button type="button" className="btn btn-paper" onClick={copy}>{copied ? "انتسخ ✓" : "انسخ الكود"}</button>
                </div>
              </div>
            )}
          </>
        )}

        <div className="text-[15px] text-ink-soft grid gap-1">
          <p className="m-0"><b className="text-ink">يطلع أحسن شي مع:</b> الشعارات والأيقونات والرسومات بألوان واضحة، والتواقيع والخط اليدوي.</p>
          <p className="m-0"><b className="text-ink">ما يناسب:</b> الصور الحقيقية (أشخاص، منتجات، مناظر). والصورة الصغيرة أو المضغوطة تعطي حواف أقل دقة.</p>
        </div>
      </div>
    </ToolShell>
  );
}
