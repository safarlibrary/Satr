import { Router } from "express";
import { getConfig } from "../integrations/index.js";
import * as moyasar from "../integrations/moyasar.js";
import { payRequestPaid } from "../notify.js";
import { getPayRequestByCode, markPayRequestPaid, publicPayRequest, updatePayRequest } from "../payrequests.js";
import { fail, rateLimit } from "../util.js";
import { baseUrl, handle } from "./helpers.js";
import { currentCustomer } from "./customer.js";

// صفحة «ادفع طلبك»: العميل يسجّل برقم جواله، وما يشوف إلا الرابط اللي لرقمه
export const payRouter = Router();

function mine(req) {
  const customer = currentCustomer(req) ?? fail(401, "سجّل دخولك برقم جوالك أول");
  const request = getPayRequestByCode(req.params.code) ?? fail(404, "الرابط غير صحيح أو انتهى");
  if (request.phone !== customer.phone) fail(403, "هذا الرابط مخصص لرقم جوال ثاني. سجّل الدخول بالرقم اللي وصله الرابط.");
  return request;
}

// نسأل ميسّر مباشرة (ما نصدّق أي بيانات من المتصفح)
export async function verifyPayRequest(request) {
  if (!request?.paymentRef || request.status === "paid") return request;
  const invoice = await moyasar.getInvoice(getConfig("moyasar").values, request.paymentRef);
  if (invoice.status === "paid" && invoice.amount === Math.round(request.amount * 100) && invoice.currency === "SAR") {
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
    res.json({ ...publicPayRequest(request), onlineAvailable: getConfig("moyasar").active });
  }),
);

// العميل يختار «استلام يد بيد، الدفع بعد الاستلام»
payRouter.post("/pay/:code/choose", (req, res) => {
  const request = mine(req);
  if (request.status !== "open") fail(400, "ما يمكن تغيير الخيار الحين");
  if (req.body?.mode === "after") {
    if (!request.allowAfter) fail(400, "الدفع بعد الاستلام غير متاح لهذا الطلب");
    return res.json(publicPayRequest(updatePayRequest(request.id, { mode: "after" })));
  }
  res.json(publicPayRequest(updatePayRequest(request.id, { mode: "now" })));
});

// «وصلني الطلب»: بعدها يظهر له زر الدفع
payRouter.post("/pay/:code/received", (req, res) => {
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
    if (request.mode === "after" && request.status !== "received") fail(400, "اضغط «وصلني الطلب» بعد ما يوصلك، وبعدها تقدر تدفع");
    const moyasarConfig = getConfig("moyasar");
    if (!moyasarConfig.active) fail(503, "الدفع الإلكتروني غير متاح حالياً");
    const cfg = moyasarConfig.values;
    // لو فيه فاتورة سابقة لسا ما اندفعت نرجّع نفس الرابط
    if (request.paymentRef) {
      const old = await moyasar.getInvoice(cfg, request.paymentRef).catch(() => null);
      if (old?.status === "paid") {
        await verifyPayRequest(request);
        fail(400, "الطلب مدفوع");
      }
      if (old?.status === "initiated" && old.url && old.amount === Math.round(request.amount * 100)) return res.json({ url: old.url });
    }
    const base = baseUrl(req);
    const invoice = await moyasar.createInvoice(cfg, {
      amount: request.amount,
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
