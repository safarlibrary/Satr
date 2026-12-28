import { noteToolError } from "../../lib/toolEvents";
import { useEffect, useRef, useState } from "react";
import { SIGNATURE_TOOL } from "../../../shared/tools";
import { navigate } from "../../lib/router";
import { setHandoff, setSignatureHandoff, takeHandoff } from "./handoff";
import { canvasToPng, cleanSignature, readSignature } from "./image/signature";
import { ToolShell } from "./ToolShell";
import { baseName, downloadBlob, formatBytes } from "./pdf/engine";
import { isImageFile } from "./pdf/images";
import { ErrorNote, FileDrop, ProgressPanel } from "./pdf/ui";
import { translate as t } from "../../lib/i18n";

export const INK_OPTIONS = [
  { id: "original", name: "لونه الأصلي" },
  { id: "#111827", name: "أسود" },
  { id: "#1d3fae", name: "أزرق" },
];

// معاينة على مربعات عشان تبين الشفافية
export const CHECKER = { backgroundImage: "repeating-conic-gradient(#e7e2d6 0% 25%, #fff 0% 50%)", backgroundSize: "18px 18px" };

// يقرأ صورة التوقيع ويرجّع نسخة شفافة تتحدث مع الإعدادات
export function useSignatureCleaner() {
  const [src, setSrc] = useState(null);
  const [strength, setStrength] = useState(50);
  const [ink, setInk] = useState("original");
  const [out, setOut] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const paper = useRef(null);

  const load = async (file) => {
    setError("");
    setOut(null);
    if (!isImageFile(file)) return setError(t("اختر صورة (JPG أو PNG أو صورة آيفون)."));
    setLoading(true);
    try {
      paper.current = null;
      setSrc({ ...(await readSignature(file)), name: file.name });
    } catch (e) {
      noteToolError(e);
      setError(t("ما قدرنا نقرأ الصورة. جرّب صورة ثانية."));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (!src) return;
    let stop = false;
    const timer = setTimeout(async () => {
      const r = cleanSignature(src, { strength, ink, paper: paper.current });
      paper.current = r.paper;
      if (stop) return;
      if (!r.canvas) {
        setOut(null);
        setError(t("ما لقينا توقيع واضح. خفّف «قوة التنظيف» أو صوّر التوقيع أقرب بإضاءة أحسن."));
        return;
      }
      setError("");
      const blob = await canvasToPng(r.canvas);
      if (stop) return;
      setOut((prev) => {
        if (prev) URL.revokeObjectURL(prev.url);
        return { blob, url: URL.createObjectURL(blob), ratio: r.canvas.height / r.canvas.width, w: r.canvas.width, h: r.canvas.height };
      });
    }, 120);
    return () => {
      stop = true;
      clearTimeout(timer);
    };
  }, [src, strength, ink]);

  const reset = () => {
    setSrc(null);
    setOut(null);
    setError("");
  };
  return { src, out, strength, setStrength, ink, setInk, loading, error, load, reset };
}

export function SignatureControls({ s }) {
  return (
    <>
      <label className="grid gap-1.5 font-bold">
        {t("قوة التنظيف")}
        <input type="range" min={1} max={100} value={s.strength} onChange={(e) => s.setStrength(Number(e.target.value))} className="w-full accent-[var(--color-leaf)]" />
        <span className="flex justify-between text-[13px] font-normal text-ink-soft"><span>{t("يحافظ على الخطوط الخفيفة")}</span><span>{t("يشيل الظل والبقع")}</span></span>
      </label>
      <div role="group" aria-label={t("لون الحبر")} className="flex flex-wrap gap-2">
        {INK_OPTIONS.map((c) => (
          <button key={c.id} type="button" className="chip" aria-pressed={s.ink === c.id} onClick={() => s.setInk(c.id)}>{t(c.name)}</button>
        ))}
      </div>
    </>
  );
}

// أداة: صورة توقيع ← PNG شفاف
export default function SignatureTool() {
  const s = useSignatureCleaner();
  useEffect(() => {
    const h = takeHandoff();
    if (h?.files[0]) s.load(h.files[0]);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const toPdf = async () => {
    setSignatureHandoff({ bytes: new Uint8Array(await s.out.blob.arrayBuffer()), ratio: s.out.ratio });
    navigate("/tools/pdf/sign");
  };

  const toSvg = () => {
    setHandoff([new File([s.out.blob], t("{v0}-توقيع.png", { v0: baseName(s.src.name) }), { type: "image/png" })], { mode: "mono" });
    navigate("/tools/svg");
  };

  return (
    <ToolShell meta={SIGNATURE_TOOL}>
      <div className="grid gap-5">
        {!s.src ? (
          <FileDrop accept="image/*,.heic,.heif" disabled={s.loading} onFiles={(f) => s.load(f[0])} title={t("صوّر توقيعك على ورقة بيضاء واختر الصورة")} hint={t("JPG أو PNG أو صورة آيفون · وقّع بقلم غامق")} />
        ) : (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-[16px] border-2 border-ink bg-card p-3">
            <span className="min-w-0 truncate font-bold" dir="auto">{s.src.name}</span>
            <button type="button" className="btn btn-sm btn-paper" onClick={s.reset}>{t("غيّر الصورة")}</button>
          </div>
        )}
        {s.loading && <ProgressPanel label={t("جاري قراءة الصورة…")} value={0.5} />}
        <ErrorNote>{s.error}</ErrorNote>

        {s.src && (
          <>
            <div className="rounded-[16px] border-2 border-ink p-4 grid place-items-center min-h-40" style={CHECKER}>
              {s.out ? <img src={s.out.url} alt={t("التوقيع بعد إزالة الخلفية")} className="block max-w-full max-h-[260px]" /> : <span className="text-ink-soft">…</span>}
            </div>
            <SignatureControls s={s} />
            {s.out && (
              <div className="panel stitched !rounded-[22px] p-5 grid gap-3">
                <p className="relative m-0 text-[20px] font-extrabold">{t("توقيعك جاهز")}</p>
                <p className="relative m-0 text-[14px] text-ink-soft">{t("PNG شفاف")} · {s.out.w}×{s.out.h} · {formatBytes(s.out.blob.size)}</p>
                <div className="relative flex flex-wrap gap-3">
                  <button type="button" className="btn btn-pink" onClick={() => downloadBlob(s.out.blob, t("{v0}-توقيع.png", { v0: baseName(s.src.name) }))}>{t("نزّل PNG")}</button>
                  <button type="button" className="btn btn-paper" onClick={toPdf}>{t("وقّع فيه ملف PDF")}</button>
                  <button type="button" className="btn btn-paper" onClick={toSvg}>{t("حوّله SVG")}</button>
                </div>
              </div>
            )}
          </>
        )}
      </div>
    </ToolShell>
  );
}
