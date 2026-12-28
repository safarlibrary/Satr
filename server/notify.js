import { addLog, getSettings, listStockAlerts, markAlertNotified } from "./db.js";
import { formatSar } from "./util.js";
import { L, orderLang } from "./i18n.js";
import { COLOR_EN } from "../shared/catalog-en.js";
import { getConfig, trackingUrl } from "./integrations/index.js";
import * as email from "./integrations/email.js";
import * as sms from "./integrations/sms.js";
import * as smtp from "./integrations/smtp.js";
import * as telegram from "./integrations/telegram.js";
import * as webhook from "./integrations/webhook.js";
import * as whatsapp from "./integrations/whatsapp.js";

// بريد التنبيهات: SMTP إذا مشغّل، وإلا Resend
function ownerEmail(event, task) {
  const [key, provider] = getConfig("smtp").active ? ["smtp", smtp] : ["email", email];
  run(key, event, (cfg) => task((message) => provider.send(cfg, message)));
}

const STAGES = { kg: "روضة", primary: "ابتدائي", middle: "متوسط", high: "ثانوي" };
const PAYMENT = { cod: "عند الاستلام", online: "إلكتروني", moyasar: "ميسّر", tuwaiqpay: "طويق باي", tabby: "تابي" };

// يشغّل كل الإرسالات بالخلفية، وأي فشل ينكتب في سجل التكاملات بدون ما يوقف الطلب
function run(integration, event, task) {
  const { active, values } = getConfig(integration);
  if (!active) return;
  Promise.resolve()
    .then(() => task(values))
    .then(() => addLog(integration, event, true, "تم الإرسال"))
    .catch((error) => {
      addLog(integration, event, false, error?.message ?? String(error));
      console.error(`[${integration}] ${event}: ${error?.message ?? error}`);
    });
}

const orderText = (order) =>
  [
    `طلب جديد ${order.number} 🛍️`,
    `${order.customer.name} — ${order.customer.phone}`,
    `${order.customer.city}، ${order.customer.district}، ${order.customer.address}`,
    "",
    ...order.items.map((i) => `• ${i.name}${i.color ? ` (${i.color})` : ""} × ${i.qty}${i.note ? ` — ملاحظة: ${i.note}` : ""}`),
    "",
    ...(order.vat ? [`منها ضريبة القيمة المضافة: ${formatSar(order.vat)}`] : []),
    `الإجمالي: ${formatSar(order.total)} — الدفع: ${PAYMENT[order.paymentProvider ?? order.paymentMethod] ?? order.paymentMethod}`,
    order.note ? `\nملاحظة العميل: ${order.note}` : "",
    order.location ? `الموقع: https://maps.google.com/?q=${order.location.lat},${order.location.lng}` : "",
  ].filter((l) => l !== "").join("\n");

const publicOrder = (order) => ({
  number: order.number,
  status: order.status,
  paymentMethod: order.paymentMethod,
  paymentStatus: order.paymentStatus,
  paymentProvider: order.paymentProvider,
  customer: order.customer,
  items: order.items,
  subtotal: order.subtotal,
  shipping: order.shipping,
  vat: order.vat,
  total: order.total,
  carrier: order.carrier,
  trackingNumber: order.trackingNumber,
  createdAt: order.createdAt,
});

function storeLink(path) {
  const base = getSettings().storeUrl.replace(/\/+$/, "");
  return base ? `${base}/#${path}` : "";
}

export function orderCreated(order) {
  run("telegram", "order.created", (cfg) => telegram.send(cfg, orderText(order)));
  ownerEmail("order.created", (send) => send({ subject: `طلب جديد ${order.number} — ${formatSar(order.total)}`, text: orderText(order) }));
  run("webhook", "order.created", (cfg) => webhook.deliver(cfg, "order.created", publicOrder(order)));
  // رسالة التأكيد للعميل: طلبات الدفع الإلكتروني تنتظر لين يتم الدفع
  if (order.paymentMethod === "cod") customerConfirmed(order);
}

function customerConfirmed(order) {
  run("whatsapp", "order.confirmed", (cfg) =>
    cfg.templateCreated ? whatsapp.sendTemplate(cfg, order.customer.phone, cfg.templateCreated, [order.customer.name, order.number, formatSar(order.total)]) : null,
  );
  run("sms", "order.confirmed", (cfg) =>
    sms.send(cfg, order.customer.phone, L(orderLang(order),
      `هلا ${order.customer.name}، استلمنا طلبك ${order.number} بإجمالي ${formatSar(order.total)}. نبلغك أول ما ينشحن. ${storeLink("/track")}`,
      `Hi ${order.customer.name}, we've received your order ${order.number}, total ${formatSar(order.total, "en")}. We'll let you know when it ships. ${storeLink("/track")}`).trim()),
  );
}

export function orderPaid(order) {
  run("telegram", "payment.paid", (cfg) => telegram.send(cfg, `💳 تم دفع الطلب ${order.number} — ${formatSar(order.total)}`));
  ownerEmail("payment.paid", (send) => send({ subject: `تم دفع الطلب ${order.number}`, text: orderText(order) }));
  run("webhook", "payment.paid", (cfg) => webhook.deliver(cfg, "payment.paid", publicOrder(order)));
  customerConfirmed(order);
}

// تم دفع رابط دفع (طباعة أو خدمة خاصة)
export function payRequestPaid(request) {
  const d = request.delivery;
  const itemsText = request.items?.length ? `\nالبنود:\n${request.items.map((i) => `• ${i.name} × ${i.qty} = ${formatSar(i.qty * i.price)}`).join("\n")}` : "";
  const where = d ? `\nالتوصيل: ${d.city} - ${d.district} - ${d.address}${d.location ? `\nالموقع: https://maps.google.com/?q=${d.location.lat},${d.location.lng}` : ""}` : "";
  const text = `💳 تم دفع «${request.title}»${itemsText}\nالمبلغ: ${formatSar(request.amount)}\nالجوال: ${request.phone}${request.name ? `\nالاسم: ${request.name}` : ""}${where}`;
  run("telegram", "payment.paid", (cfg) => telegram.send(cfg, text));
  ownerEmail("payment.paid", (send) => send({ subject: `تم دفع رابط الدفع: ${request.title}`, text }));
  run("webhook", "payment.paid", (cfg) => webhook.deliver(cfg, "payment.paid", { type: "pay_request", title: request.title, amount: request.amount, phone: request.phone }));
}

export function orderStatusChanged(order, previous) {
  run("webhook", "order.updated", (cfg) => webhook.deliver(cfg, "order.updated", { ...publicOrder(order), previousStatus: previous }));
  if (order.status === "shipped") {
    const link = trackingUrl(order.carrier, order.trackingNumber) ?? storeLink("/track");
    run("whatsapp", "order.shipped", (cfg) =>
      cfg.templateShipped ? whatsapp.sendTemplate(cfg, order.customer.phone, cfg.templateShipped, [order.customer.name, order.number, link || order.number]) : null,
    );
    run("sms", "order.shipped", (cfg) =>
      sms.send(cfg, order.customer.phone, L(orderLang(order),
        `طلبك ${order.number} انشحن 🚚${order.trackingNumber ? ` رقم الشحنة ${order.trackingNumber}` : ""} ${link}`,
        `Your order ${order.number} has shipped 🚚${order.trackingNumber ? ` Tracking number ${order.trackingNumber}` : ""} ${link}`).trim()),
    );
  }
  if (order.status === "delivered") {
    run("whatsapp", "order.delivered", (cfg) =>
      cfg.templateDelivered ? whatsapp.sendTemplate(cfg, order.customer.phone, cfg.templateDelivered, [order.customer.name, order.number]) : null,
    );
    run("sms", "order.delivered", (cfg) => sms.send(cfg, order.customer.phone, L(orderLang(order), `طلبك ${order.number} وصل. شكرًا لك من سفر 💚`, `Your order ${order.number} has been delivered. Thank you for shopping with Safar 💚`)));
  }
}

export function schoolListCreated(list) {
  const text = [`قائمة مدرسة جديدة #${list.id} 📋`, `${list.name} — ${list.phone}`, `المرحلة: ${STAGES[list.stage] ?? list.stage}`, list.text ? `\n${list.text}` : "", list.file ? "\n(فيها ملف مرفوع، افتحه من لوحة التحكم)" : ""].join("\n");
  run("telegram", "school_list.created", (cfg) => telegram.send(cfg, text));
  ownerEmail("school_list.created", (send) => send({ subject: `قائمة مدرسة جديدة #${list.id}`, text }));
  run("webhook", "school_list.created", (cfg) => webhook.deliver(cfg, "school_list.created", { id: list.id, name: list.name, phone: list.phone, stage: list.stage, text: list.text, hasFile: Boolean(list.file) }));
}

// نبّهني إذا توفّر: لما يرجع منتج (أو لون) للمخزون نرسل SMS للي طلبوا التنبيه.
// إذا الرسائل مو مفعّلة يبقون في لوحة التحكم ← نبّهني إذا توفّر، وتراسلهم بالواتساب.
export function notifyBackInStock(before, after) {
  const back = (color) =>
    color
      ? (before.colorStock?.[color] ?? 0) <= 0 && (after.colorStock?.[color] ?? 0) > 0
      : before.stock <= 0 && after.stock > 0;
  const alerts = listStockAlerts().filter((a) => a.productId === after.id && back(a.color || null));
  if (!alerts.length || !getConfig("sms").active) return;
  const link = getSettings().storeUrl ? ` ${getSettings().storeUrl.replace(/\/+$/, "")}/#/product/${encodeURIComponent(after.id)}` : "";
  for (const alert of alerts) {
    run("sms", "stock.back", async (cfg) => {
      const en = alert.lang === "en";
      await sms.send(cfg, alert.phone, en
        ? `"${after.en?.name || after.name}"${alert.color ? ` (${COLOR_EN[alert.color] ?? alert.color})` : ""} is back in stock at ${getSettings().storeName}${link}`
        : `«${after.name}»${alert.color ? ` (${alert.color})` : ""} رجع متوفر في ${getSettings().storeName}${link}`);
      markAlertNotified(alert.id);
    });
  }
}

// مشكلة واجهها ٣ عملاء أو أكثر اليوم (زر ما يستجيب، خطأ في الصفحة...). تنبيه مرة وحدة باليوم لكل مشكلة.
const PROBLEM_NAMES = { stuck: "زر ضغطوه وما صار شي", rage: "ضغطوا كذا مرة ورا بعض وما صار شي", error: "خطأ في الصفحة", fail: "طلب للسيرفر فشل" };
export function customerProblem(p) {
  const text = [`⚠️ ${PROBLEM_NAMES[p.kind] ?? p.kind}`, p.label ? `«${p.label}»` : "", `الصفحة: ${p.path}`, `واجهها ${p.visitors} زوار اليوم.`, "التفاصيل: لوحة التحكم ← الأخطاء"].filter(Boolean).join("\n");
  run("telegram", "customer.problem", (cfg) => telegram.send(cfg, text));
  ownerEmail("customer.problem", (send) => send({ subject: `مشكلة في الموقع: ${PROBLEM_NAMES[p.kind] ?? p.kind}`, text }));
}

export function toolErrorAlert(e) {
  const text = [`⚠️ خطأ في أداة`, `«${e.message}»`, `الصفحة: ${e.path}`, `واجهه ${e.visitors} طلاب اليوم.`, "التفاصيل: لوحة التحكم ← الأخطاء"].join("\n");
  run("telegram", "customer.problem", (cfg) => telegram.send(cfg, text));
  ownerEmail("customer.problem", (send) => send({ subject: "خطأ في أداة: " + e.path, text }));
}

// تنبيه أمني للمالك (تيليجرام + إيميل). المحتوى عربي دايمًا.
export function securityAlert(text, subject = "تنبيه أمني — سفر") {
  run("telegram", "security.alert", (cfg) => telegram.send(cfg, text));
  ownerEmail("security.alert", (send) => send({ subject, text }));
}
