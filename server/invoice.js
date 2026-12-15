import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { getSettings } from "./db.js";
import { formatSar } from "./util.js";
import { COLOR_EN } from "../shared/catalog-en.js";
import { L, itemName, locale, orderLang } from "./i18n.js";

// فاتورة على شكل إيصال: حافة مسنّنة، خطوط متقطعة، شعار safarlibrary بخط مخطوط، والشخصية (الولد بالكاب) فوق في كل فاتورة.
// كل شي داخل الصفحة نفسها (الخطوط والصور) عشان تنطبع وتنحفظ بدون إنترنت.
const HERE = path.dirname(fileURLToPath(import.meta.url));
const ASSETS = path.join(HERE, "../src/assets/brand");
const FONTS = path.join(HERE, "../src/assets/fonts");
const b64 = (file) => readFileSync(file).toString("base64");

let cache = null;
function assets() {
  if (cache) return cache;
  const face = (weight, file) => `@font-face{font-family:"Baloo Bhaijaan 2";font-weight:${weight};src:url(data:font/woff2;base64,${b64(path.join(FONTS, file))}) format("woff2")}`;
  cache = {
    fonts: [face(400, "baloo-bhaijaan-2-1-400.woff2"), face(700, "baloo-bhaijaan-2-4-700.woff2"), face(800, "baloo-bhaijaan-2-5-800.woff2")].join(""),
    boy: `data:image/webp;base64,${b64(path.join(ASSETS, "boy.webp"))}`,
    wordPath: readFileSync(path.join(ASSETS, "wordmark.path"), "utf8"),
    wordWidth: Number(readFileSync(path.join(ASSETS, "wordmark.meta"), "utf8")),
  };
  return cache;
}

const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const PAY = {
  ar: { cod: "الدفع عند الاستلام", paid: "مدفوع", awaiting_payment: "بانتظار الدفع" },
  en: { cod: "Cash on delivery", paid: "Paid", awaiting_payment: "Awaiting payment" },
};
const dateText = (iso, lang) => new Date(iso).toLocaleDateString(locale(lang), { year: "numeric", month: "long", day: "numeric" });
const two = (n) => String(n).padStart(2, "0");

export function receiptPage(order, langOverride) {
  const lang = langOverride ?? orderLang(order);
  const en = lang === "en";
  const t = (ar, enText) => L(lang, ar, enText);
  const s = getSettings();
  const a = assets();
  const site = String(s.storeUrl || "safarlibrary.com").replace(/^https?:\/\//, "").replace(/\/$/, "");
  const handle = s.instagram ? `@${String(s.instagram).replace(/^@/, "").replace(/^https?:\/\/(www\.)?instagram\.com\//, "").replace(/\/$/, "")}` : "";
  const items = order.items
    .map(
      (i, idx) => `<li>
  <span class="n">${two(idx + 1)}.</span>
  <span class="t"><b>${esc(itemName(i, lang))}</b><small>${i.color ? `${esc(en ? COLOR_EN[i.color] ?? i.color : i.color)} · ` : ""}${esc(Number(i.qty).toLocaleString(locale(lang)))} × ${esc(formatSar(i.price, lang))}</small></span>
  <span class="p">${esc(formatSar(i.price * i.qty, lang))}</span>
</li>`,
    )
    .join("");
  const pay = PAY[lang][order.paymentStatus] ?? order.paymentStatus;
  const foot = [site, s.officialEmail, handle].filter(Boolean);
  const legal = [s.freelanceNumber && t(`وثيقة العمل الحر ${s.freelanceNumber}`, `Freelance licence ${s.freelanceNumber}`), s.businessCenterNumber && t(`مركز الأعمال ${s.businessCenterNumber}`, `Business Center ${s.businessCenterNumber}`)].filter(Boolean);
  const tooth = (d) => `url("data:image/svg+xml,${encodeURIComponent(`<svg xmlns='http://www.w3.org/2000/svg' width='22' height='11'><polygon points='${d}' fill='#fffaf0'/></svg>`)}")`;

  return `<!doctype html><html lang="${lang}" dir="${en ? "ltr" : "rtl"}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${t("فاتورة", "Invoice")} ${esc(order.number)}</title>
<style>
${a.fonts}
:root{--paper:#fffaf0;--ink:#3b3242;--soft:#675e6b;--leaf:#3f7963;--mint:#cbe4da;--butter:#fdecaa}
*{box-sizing:border-box}
body{margin:0;min-height:100vh;background:var(--leaf) radial-gradient(rgba(255,255,255,.16) 1.4px,transparent 1.6px) 0 0/22px 22px;font-family:"Baloo Bhaijaan 2",Tahoma,Arial,sans-serif;color:var(--ink);padding:34px 14px 60px;-webkit-print-color-adjust:exact;print-color-adjust:exact}
.bar{max-width:420px;margin:0 auto 22px;display:flex;justify-content:flex-start}
.bar button{padding:9px 22px;border-radius:12px;border:2px solid var(--ink);background:var(--butter);color:var(--ink);font:700 16px inherit;font-family:inherit;box-shadow:3px 3px 0 var(--ink);cursor:pointer}
.receipt{position:relative;max-width:420px;margin:12px auto;background:var(--paper);padding:30px 24px 26px;transform:rotate(-1.4deg);filter:drop-shadow(5px 6px 0 rgba(30,60,50,.45))}
.receipt::before,.receipt::after{content:"";position:absolute;left:0;right:0;height:11px;background-repeat:repeat-x;background-size:22px 11px}
.receipt::before{top:-10px;background-image:${tooth("0,11 11,0 22,11")}}
.receipt::after{bottom:-10px;background-image:${tooth("0,0 11,11 22,0")}}
.dash{border:0;border-top:2px dashed var(--ink);margin:14px 0;opacity:.75}
header{position:relative;display:flex;align-items:center;justify-content:space-between;gap:10px;direction:ltr}
.mark{flex:1;min-width:0}
.mark svg{display:block;width:100%;height:auto;transform:rotate(-4deg);overflow:visible}
.mark small{display:block;margin:2px 0 0 6px;font-size:11px;font-weight:700;letter-spacing:.14em;color:var(--ink);text-align:left;direction:${en ? "ltr" : "rtl"}}
.boy{width:104px;height:auto;flex:none;transform:rotate(2deg)}
.lead{margin:0;font-size:15px;line-height:1.6;font-weight:700;text-align:center}
.lead b{background:var(--butter);padding:0 6px;border-radius:6px}
.meta{display:grid;grid-template-columns:auto 1fr;align-items:baseline;gap:2px 12px;font-size:14px;margin:0}
.meta dt{color:var(--soft)}
.meta dd{margin:0;font-weight:700;overflow-wrap:anywhere}
.mono{font-family:"Courier New",ui-monospace,monospace;direction:ltr;unicode-bidi:isolate;display:inline-block}
h2{margin:0 0 4px;font-size:13px;letter-spacing:.08em;color:var(--leaf);font-weight:800}
ol{list-style:none;margin:0;padding:0}
li{display:grid;grid-template-columns:34px 1fr auto;gap:8px;align-items:start;padding:9px 0;border-bottom:2px dashed rgba(59,50,66,.45)}
li:last-child{border-bottom:0}
.n{font:700 15px "Courier New",ui-monospace,monospace;direction:ltr;color:var(--leaf);padding-top:3px}
.t b{display:block;font-size:17px;line-height:1.35;font-weight:800}
.t small{display:block;color:var(--soft);font-size:13px;line-height:1.5}
.p{font-weight:800;font-size:16px;white-space:nowrap}
.sum{font-size:15px;margin:0}
.sum div{display:flex;justify-content:space-between;align-items:baseline;gap:12px;padding:2px 0}
.sum dt,.sum dd{margin:0}
.sum dd{font-weight:700}
.total{margin-top:8px;display:flex;justify-content:space-between;align-items:center;background:var(--mint);border:2px solid var(--ink);border-radius:14px;padding:8px 14px;font-weight:800;font-size:21px;box-shadow:3px 3px 0 var(--ink)}
.stamp{display:inline-block;margin-top:12px;padding:2px 14px;border:2px solid var(--leaf);color:var(--leaf);border-radius:10px;font-weight:800;font-size:16px;transform:rotate(-3deg)}
.note{margin:10px 0 0;font-size:13px;color:var(--soft)}
footer{text-align:center;font-size:13px;line-height:1.7}
footer .thanks{font-size:17px;font-weight:800;margin:0 0 2px}
footer .mono{font-size:12px;letter-spacing:.04em;display:block;margin:0 auto}
@media print{body{background:#fff;padding:0;min-height:0}.bar{display:none}.receipt{transform:none;filter:none;margin:14px auto;max-width:360px;padding:22px 20px;break-inside:avoid;border:2px dashed var(--ink)}.receipt::before,.receipt::after{display:none}@page{margin:10mm}}
</style></head><body>
<div class="bar"><button onclick="print()">${t("طباعة", "Print")}</button></div>
<article class="receipt">
  <header>
    <div class="mark">
      <svg viewBox="-20 -900 ${a.wordWidth + 60} 1330" role="img" aria-label="safarlibrary"><path d="${a.wordPath}" fill="#3f7963" stroke="#3b3242" stroke-width="26" paint-order="stroke" stroke-linejoin="round"/></svg>
      <small>${t("مكتبة سفر · فاتورة", "Safar Library · Invoice")}</small>
    </div>
    <img class="boy" src="${a.boy}" alt="">
  </header>
  <hr class="dash">
  <p class="lead">${t("شكرًا لاختيارك <b>مكتبة سفر</b>", "Thank you for choosing <b>Safar Library</b>")}</p>
  <hr class="dash">
  <dl class="meta">
    <dt>${t("رقم الطلب", "Order no.")}</dt><dd><span class="mono">${esc(order.number)}</span></dd>
    <dt>${t("التاريخ", "Date")}</dt><dd>${esc(dateText(order.createdAt, lang))}</dd>
    <dt>${t("العميل", "Customer")}</dt><dd>${esc(order.customer.name)}</dd>
    <dt>${t("الجوال", "Mobile")}</dt><dd><span class="mono">${esc(order.customer.phone)}</span></dd>
    <dt>${t("العنوان", "Address")}</dt><dd>${esc(order.customer.city)}، ${esc(order.customer.district)}، ${esc(order.customer.address)}</dd>
  </dl>
  <hr class="dash">
  <h2>${t("الطلب", "ORDER")}</h2>
  <ol>${items}</ol>
  <hr class="dash">
  <dl class="sum">
    <div><dt>${t("المنتجات", "Items")}</dt><dd>${esc(formatSar(order.subtotal, lang))}</dd></div>
    <div><dt>${t("التوصيل", "Delivery")}</dt><dd>${order.shipping ? esc(formatSar(order.shipping, lang)) : t("مجاني", "Free")}</dd></div>
    ${order.vat ? `<div><dt>${t("منها ضريبة القيمة المضافة", "Includes VAT")}</dt><dd>${esc(formatSar(order.vat, lang))}</dd></div>` : ""}
  </dl>
  <div class="total"><span>${t("الإجمالي", "Total")}</span><span>${esc(formatSar(order.total, lang))}</span></div>
  <span class="stamp">${esc(pay)}</span>
  ${order.note ? `<p class="note">${t("ملاحظة", "Note")}: ${esc(order.note)}</p>` : ""}
  <hr class="dash">
  <footer>
    <p class="thanks">${t("يعطيك العافية 💚", "Thank you 💚")}</p>
    ${foot.map((f) => `<span class="mono">${esc(f)}</span>`).join("")}
    ${legal.length ? `<span>${legal.map(esc).join(" · ")}</span>` : ""}
  </footer>
</article>
</body></html>`;
}
