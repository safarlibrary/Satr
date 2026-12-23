import { useEffect, useRef, useState } from "react";
import { takeSignatureHandoff } from "../handoff";
import { CHECKER, SignatureControls, useSignatureCleaner } from "../SignatureTool";
import { ErrorNote, FileDrop } from "./ui";
import { translate as t } from "../../../lib/i18n";

const INKS = [
  { id: "#111827", name: "أسود" },
  { id: "#1d4ed8", name: "أزرق" },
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

// اختيار التوقيع (رسم، تصوير من ورقة، أو جاهز من «توقيع بدون خلفية»). يُستخدم في توقيع PDF وتوقيع Word.
// sig = { url, bytes (PNG), ratio = الطول ÷ العرض }
export function SignatureInput({ sig, onChange }) {
  const [ink, setInk] = useState("#111827");
  const [mode, setMode] = useState("draw");
  const photo = useSignatureCleaner();
  const setSig = onChange;

  // توقيع جاهز من أداة «توقيع بدون خلفية» أو من «توقيع ملف Word»
  useEffect(() => {
    const h = takeSignatureHandoff();
    if (!h) return;
    setMode("ready");
    setSig({ url: URL.createObjectURL(new Blob([h.bytes], { type: "image/png" })), bytes: h.bytes, ratio: h.ratio });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (mode !== "photo") return undefined;
    if (!photo.out) {
      setSig(null);
      return undefined;
    }
    let stop = false;
    photo.out.blob.arrayBuffer().then((b) => !stop && setSig({ url: photo.out.url, bytes: new Uint8Array(b), ratio: photo.out.ratio }));
    return () => {
      stop = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode, photo.out]);

  return (
    <div className="grid gap-2">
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
            <SignaturePad key={ink} ink={ink} onChange={setSig} />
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
  );
}
