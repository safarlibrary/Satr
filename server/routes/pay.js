import { Router } from "express";
import { getConfig, onlineProvider } from "../integrations/index.js";
import * as tuwaiqpay from "../integrations/tuwaiqpay.js";
import { internationalPhone } from "../util.js";
import * as moyasar from "../integrations/moyasar.js";
import { payRequestPaid } from "../notify.js";
import { getPayRequestByCode, markPayRequestPaid, publicPayRequest, updatePayRequest } from "../payrequests.js";
import { fail, rateLimit } from "../util.js";
import { baseUrl, handle } from "./helpers.js";

// صفحة «ادفع طلبك»: الرابط السري يكفي: بدون تسجيل دخول
export const payRouter = Router();

function mine(req) {
  // الرابط نفسه فيه كود سري طويل (72 بت)، فما نطلب تسجيل دخول ولا رمز SMS
  return getPayRequestByCode(req.params.code) ?? fail(404, "الرابط غير صحيح أو انتهى");
}

// نسأل ميسّر مباشرة (ما نصدّق أي بيانات من المتصفح)
export async function verifyPayRequest(request) {
  if (!request?.paymentRef || request.status === "paid") return request;
  // مرجع طويق باي (معرّفان بينهم «:») يتأكد من الـ Webhook بس، ما نسأل ميسّر عنه
  if (request.paymentRef.includes(":") || !getConfig("moyasar").active) return request;
  const invoice = await moyasar.getInvoice(getConfig("moyasar").values, request.paymentRef);
  if (invoice.status === "paid" && invoice.amount === Math.round(request.total * 100) && invoice.currency === "SAR") {
    const updated = markPayRequestPaid(request, "online");
    payRequestPaid(updated);
    return updated;
  }
  return request;
}

payRouter.get(
  "/pay/:code",
  rateLimit("pay-view", 60, 10 * 60 * 1000),
  handle(async (req, res) => {
    let request = mine(req);
    if (request.status !== "paid") request = await verifyPayRequest(request).catch(() => request);
    res.json({ ...publicPayRequest(request), onlineAvailable: Boolean(onlineProvider()) });
  }),
);

// بيانات العميل وموقع التوصيل: لازم تتعبّى قبل الدفع (الجوال من الفاتورة نفسها ما يتغيّر)
payRouter.post("/pay/:code/details", rateLimit("pay-details", 30, 10 * 60 * 1000), (req, res) => {
  const request = mine(req);
  if (request.status === "paid") fail(400, "الطلب مدفوع");
  if (request.status === "cancelled") fail(400, "هذا الطلب ملغي");
  const b = req.body ?? {};
  const text = (v, min, max) => {
    const t = typeof v === "string" ? v.trim().slice(0, max) : "";
    return t.length >= min ? t : null;
  };
  const name = text(b.name, 2, 60);
  const city = text(b.city, 2, 40);
  const district = text(b.district, 2, 60);
  const address = text(b.address, 3, 160);
  if (!name || !city || !district || !address) fail(400, "في حقول ناقصة: الاسم والمدينة والحي والشارع كلها مطلوبة.");
  const loc = b.location;
  const location = Number.isFinite(loc?.lat) && Number.isFinite(loc?.lng) ? { lat: Number(loc.lat.toFixed(6)), lng: Number(loc.lng.toFixed(6)) } : null;
  const updated = updatePayRequest(request.id, { name, delivery: JSON.stringify({ city, district, address, location, note: text(b.note, 1, 300) ?? "" }) });
  res.json(publicPayRequest(updated));
});

// العميل يختار «استلام يد بيد، الدفع بعد الاستلام»
payRouter.post("/pay/:code/choose", rateLimit("pay-choose", 30, 10 * 60 * 1000), (req, res) => {
  const request = mine(req);
  if (request.status !== "open") fail(400, "ما يمكن تغيير الخيار الحين");
  if (!request.delivery) fail(400, "عبّ بياناتك وموقع التوصيل أول");
  if (req.body?.mode === "after") {
    if (!request.allowAfter) fail(400, "الدفع بعد الاستلام غير متاح لهذا الطلب");
    return res.json(publicPayRequest(updatePayRequest(request.id, { mode: "after" })));
  }
  res.json(publicPayRequest(updatePayRequest(request.id, { mode: "now" })));
});

// «وصلني الطلب»: بعدها يظهر له زر الدفع
payRouter.post("/pay/:code/received", rateLimit("pay-received", 30, 10 * 60 * 1000), (req, res) => {
  const request = mine(req);
  if (request.status === "paid") return res.json(publicPayRequest(request));
  if (request.status === "cancelled") fail(400, "هذا الطلب ملغي");
  if (request.mode !== "after") fail(400, "اختر الدفع بعد الاستلام أول");
  res.json(publicPayRequest(updatePayRequest(request.id, { status: "received", receivedAt: new Date().toISOString() })));
});

// يفتح صفحة الدفع الآمنة حقت ميسّر (فيها خانات البطاقة ومدى وApple Pay)
payRouter.post(
  "/pay/:code/checkout",
  rateLimit("pay-checkout", 20, 10 * 60 * 1000),
  handle(async (req, res) => {
    const request = mine(req);
    if (request.status === "paid") fail(400, "الطلب مدفوع");
    if (request.status === "cancelled") fail(400, "هذا الطلب ملغي");
    if (!request.delivery) fail(400, "عبّ بياناتك وموقع التوصيل أول");
    if (request.mode === "after" && request.status !== "received") fail(400, "اضغط «وصلني الطلب» بعد ما يوصلك، وبعدها تقدر تدفع");
    const provider = onlineProvider();
    if (!provider) fail(503, "الدفع الإلكتروني غير متاح حالياً");
    if (provider === "tuwaiqpay") {
      // فاتورة طويق باي تنتهي، فنسوّي جديدة كل مرة. التأكيد من الـ Webhook
      const base = baseUrl(req);
      const bill = await tuwaiqpay.createBill(getConfig("tuwaiqpay").values, {
        amount: request.total,
        description: request.title,
        customerName: request.name,
        customerPhone: `+${internationalPhone(request.phone)}`,
        redirectUrl: `${base}/api/payments/tuwaiqpay/pay-return?code=${encodeURIComponent(request.code)}`,
      });
      updatePayRequest(request.id, { paymentRef: bill.ref });
      return res.json({ url: bill.url });
    }
    const moyasarConfig = getConfig("moyasar");
    const cfg = moyasarConfig.values;
    // لو فيه فاتورة سابقة لسا ما اندفعت نرجّع نفس الرابط
    if (request.paymentRef) {
      const old = await moyasar.getInvoice(cfg, request.paymentRef).catch(() => null);
      if (old?.status === "paid") {
        await verifyPayRequest(request);
        fail(400, "الطلب مدفوع");
      }
      if (old?.status === "initiated" && old.url && old.amount === Math.round(request.total * 100)) return res.json({ url: old.url });
    }
    const base = baseUrl(req);
    const invoice = await moyasar.createInvoice(cfg, {
      amount: request.total,
      description: request.title.slice(0, 120),
      callbackUrl: `${base}/api/payments/moyasar/callback`,
      successUrl: `${base}/api/payments/moyasar/pay-return?code=${encodeURIComponent(request.code)}`,
      backUrl: `${base}/#/pay/${encodeURIComponent(request.code)}`,
      metadata: { payRequest: request.code },
    });
    updatePayRequest(request.id, { paymentRef: invoice.id });
    res.json({ url: invoice.url });
  }),
);
