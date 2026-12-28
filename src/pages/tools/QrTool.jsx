import { useEffect, useMemo, useState } from "react";
import { QR_TOOL } from "../../../shared/tools";
import { ToolShell } from "./ToolShell";
import { downloadBlob } from "./pdf/engine";
import { ErrorNote } from "./pdf/ui";
import { translate as t } from "../../lib/i18n";
import { toolStep as trackTool, noteToolError } from "../../lib/toolEvents";
import { logoUrl, prepareLogo } from "./image/logo";

// رابط بدون http (مثل safarlibrary.com) نكمّله بـ https:// عشان الجوال يفتحه كرابط مو كنص
const fixLink = (s) => {
  const v = s.trim();
  if (/^[a-z][a-z0-9+.-]*:/i.test(v)) return v;
  if (/^(www\.)?[^\s/]+\.[a-z]{2,}(\/\S*)?$/i.test(v)) return `https://${v}`;
  return v;
};

const LOGO = 0.22; // عرض الشعار من عرض الباركود. مع تصحيح H (٣٠٪) يبقى ينقرأ
const INK = "#000000";
const loadImg = (src) => new Promise((ok, bad) => { const i = new Image(); i.onload = () => ok(i); i.onerror = bad; i.src = src; });

// نحط الشعار في الوسط فوق مربع أبيض بحواف دائرية
function withLogo(svg, logo) {
  if (!logo) return svg;
  const size = Number(svg.match(/viewBox="0 0 (\d+)/)?.[1] ?? 0);
  if (!size) return svg;
  const box = size * (LOGO + 0.06);
  const b0 = (size - box) / 2;
  const w = logo.w >= logo.h ? size * LOGO : (size * LOGO * logo.w) / logo.h;
  const h = logo.w >= logo.h ? (size * LOGO * logo.h) / logo.w : size * LOGO;
  const add = `<rect x="${b0}" y="${b0}" width="${box}" height="${box}" rx="${box * 0.18}" fill="#fff"/><image href="${logo.url}" x="${(size - w) / 2}" y="${(size - h) / 2}" width="${w}" height="${h}" preserveAspectRatio="xMidYMid meet"/>`;
  return svg.replace("</svg>", `${add}</svg>`);
}

// رابط أو نص ← باركود QR داخل المتصفح (مكتبة qrcode، رخصة MIT)، مع شعار اختياري في الوسط
export default function QrTool() {
  const [text, setText] = useState("");
  const [svg, setSvg] = useState("");
  const [error, setError] = useState("");
  const [raw, setRaw] = useState(null); // الشعار بعد شيل الخلفية
  const [tint, setTint] = useState(false); // بلون الباركود (الافتراضي: الشعار بألوانه والخلفية بيضاء)
  const value = fixLink(text);
  const logo = useMemo(() => (raw ? { url: logoUrl(raw, raw.transparent && (tint || raw.light) ? INK : null), w: raw.w, h: raw.h } : null), [raw, tint]);

  const pickLogo = async (file) => {
    setError("");
    if (!file) return;
    if (!/^image\//.test(file.type) || file.size > 5 * 1024 * 1024) return setError(t("الشعار لازم يكون صورة (PNG أو JPG أو SVG) أقل من ٥ م.ب."));
    try {
      setRaw(await prepareLogo(file));
      setTint(false);
    } catch (e) {
      noteToolError(e);
      setError(t("ما قدرنا نقرأ الصورة."));
    }
  };

  useEffect(() => {
    let stop = false;
    setError("");
    if (!value) return setSvg("");
    (async () => {
      try {
        const QR = await import("qrcode");
        const out = await QR.toString(value, { type: "svg", errorCorrectionLevel: logo ? "H" : "M", margin: 2, color: { dark: "#000000", light: "#ffffff" } });
        if (!stop) setSvg(withLogo(out, logo));
      } catch {
        if (!stop) {
          setSvg("");
          setError(t("النص طويل مرة على الباركود. قصّره أو استخدم رابط أقصر."));
        }
      }
    })();
    return () => {
      stop = true;
    };
  }, [value, logo]);

  const name = "qr-code";
  // PNG من نفس الـSVG (فيه الشعار) على لوحة ١٠٢٤
  const savePng = async () => {
    const img = await loadImg(`data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`);
    const c = document.createElement("canvas");
    c.width = c.height = 1024;
    const g = c.getContext("2d");
    g.imageSmoothingEnabled = false;
    g.fillStyle = "#fff";
    g.fillRect(0, 0, 1024, 1024);
    g.drawImage(img, 0, 0, 1024, 1024);
    c.toBlob((b) => b && downloadBlob(b, `${name}.png`), "image/png");
  };
  const saveSvg = () => downloadBlob(new Blob([svg], { type: "image/svg+xml" }), `${name}.svg`);

  return (
    <ToolShell meta={QR_TOOL}>
      <div className="grid gap-5">
        <div className="grid gap-1.5">
          <label htmlFor="qr-text" className="label">{t("الرابط")}</label>
          <input id="qr-text" className="field" dir="ltr" inputMode="url" autoComplete="off" value={text} onChange={(e) => { setText(e.target.value); if (e.target.value.trim()) trackTool("start"); }} placeholder="https://" />
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <label className="btn btn-sm btn-paper cursor-pointer">
            {logo ? t("غيّر الشعار") : t("أضف شعارك في الوسط (اختياري)")}
            <input type="file" className="sr-only" accept="image/png,image/jpeg,image/webp,image/svg+xml" onChange={(e) => { const f = e.target.files[0]; e.target.value = ""; pickLogo(f); }} />
          </label>
          {raw && <button type="button" className="btn btn-sm btn-paper" onClick={() => setRaw(null)}>{t("بدون شعار")}</button>}
        </div>
        {raw?.transparent && !raw.light && (
          <div role="group" aria-label={t("لون الشعار")} className="flex flex-wrap gap-2">
            <button type="button" className="chip" aria-pressed={!tint} onClick={() => setTint(false)}>{t("ألوانه الأصلية")}</button>
            <button type="button" className="chip" aria-pressed={tint} onClick={() => setTint(true)}>{t("بلون الباركود")}</button>
          </div>
        )}
        {raw && !raw.transparent && <p className="m-0 text-[14px] text-ink-soft">{t("خلفية الشعار مو لون واحد فما شلناها. للأفضل استخدم شعار بخلفية سادة أو شفافة.")}</p>}
        <ErrorNote>{error}</ErrorNote>
        {svg && (
          <div className="grid gap-4 justify-items-center">
            <div className="w-[min(280px,80vw)] rounded-[16px] border-2 border-ink bg-white p-3" role="img" aria-label={t("الباركود")} dangerouslySetInnerHTML={{ __html: svg }} />
            {value !== text.trim() && <p className="m-0 text-[14px] text-ink-soft break-all" dir="ltr">{value}</p>}
            <div className="flex flex-wrap justify-center gap-3">
              <button type="button" className="btn btn-pink" onClick={savePng}>{t("نزّل PNG")}</button>
              <button type="button" className="btn btn-paper" onClick={saveSvg}>{t("نزّل SVG للطباعة")}</button>
            </div>
            <p className="m-0 text-[13px] text-ink-soft text-center">{t("جرّبه بكاميرا جوالك قبل الطباعة.")}</p>
          </div>
        )}
      </div>
    </ToolShell>
  );
}
