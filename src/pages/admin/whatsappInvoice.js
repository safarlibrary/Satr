import { toJpeg } from "html-to-image";
import { api } from "../../lib/api";

// رقم الجوال بصيغة الواتساب الدولية (05xxxxxxxx ← 9665xxxxxxxx)
export function whatsappNumber(phone) {
  const d = String(phone ?? "").replace(/\D/g, "");
  if (d.startsWith("966")) return d;
  if (d.startsWith("05")) return `966${d.slice(1)}`;
  if (d.startsWith("5") && d.length === 9) return `966${d}`;
  return d;
}

// رسالة قصيرة تنكتب في الشات: رقم الطلب ورابط الفاتورة (الواتساب يعرض صورتها فوق الرسالة)
export function invoiceMessage({ name, number, url }) {
  const first = String(name ?? "").trim().split(/\s+/)[0];
  return [
    first ? `هلا ${first} 🌿` : "هلا 🌿",
    "شكرًا لطلبك من مكتبة سفر!",
    `رقم طلبك: ${number}`,
    // رابط قصير يبيّن اسم سفر: بدون https:// و www (الواتساب يتعرّف عليه ويحوّله رابط)
    ...(url ? [`فاتورتك: ${url.replace(/^https?:\/\/(www\.)?/, "")}`] : []),
    "أي سؤال حنا حاضرين 🤍",
  ].join("\n");
}

export const whatsappLink = (phone, text) => `https://wa.me/${whatsappNumber(phone)}?text=${encodeURIComponent(text)}`;

// نرسم فاتورة الطلب (نفس صفحة الطباعة) صورة JPG داخل إطار مخفي، ونرفعها للسيرفر ونرجّع رابطها العام
export async function prepareInvoiceLink(token, orderId) {
  const r = await fetch(`/api/admin/orders/${orderId}/invoice`, { headers: { Authorization: `Bearer ${token}` } });
  if (!r.ok) throw new Error("ما قدرنا نجيب الفاتورة");
  const html = await r.text();
  const frame = document.createElement("iframe");
  frame.setAttribute("aria-hidden", "true");
  frame.tabIndex = -1;
  Object.assign(frame.style, { position: "fixed", left: "-10000px", top: "0", width: "480px", height: "1600px", border: "0" });
  const loaded = new Promise((resolve, reject) => {
    frame.onload = resolve;
    setTimeout(() => reject(new Error("الفاتورة تأخرت في التحميل")), 15000);
  });
  frame.srcdoc = html;
  document.body.append(frame);
  try {
    await loaded;
    const doc = frame.contentDocument;
    doc.querySelector(".bar")?.remove();
    await doc.fonts?.ready;
    await Promise.all([...doc.images].map((img) => img.decode?.().catch(() => {})));
    const receipt = doc.querySelector(".receipt");
    const height = Math.ceil((receipt?.getBoundingClientRect().bottom ?? doc.body.scrollHeight) + 28);
    // الخطوط مضمّنة في صفحة الفاتورة، نمرّرها للرسم عشان ما يطلع النص بخط بديل
    const fontEmbedCSS = ([...doc.querySelectorAll("style")].map((s) => s.textContent).join("").match(/@font-face\{[^}]*\}/g) ?? []).join("");
    const file = await toJpeg(doc.body, {
      width: 480,
      height,
      pixelRatio: 1.6,
      quality: 0.86,
      fontEmbedCSS,
      backgroundColor: frame.contentWindow.getComputedStyle(doc.body).backgroundColor,
      style: { margin: "0", minHeight: "0" },
    });
    const { url } = await api(`/api/admin/orders/${orderId}/invoice-image`, { method: "POST", json: { file }, token });
    return url;
  } finally {
    frame.remove();
  }
}
