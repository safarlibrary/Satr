import { Router } from "express";
import { addLog, getOrderByNumber, getOrderByPaymentRef, updateOrder } from "../db.js";
import { getConfig } from "../integrations/index.js";
import * as moyasar from "../integrations/moyasar.js";
import * as tabby from "../integrations/tabby.js";
import { orderPaid, payRequestPaid } from "../notify.js";
import { markPayRequestPaid } from "../payrequests.js";
import { safeEqual } from "../util.js";
import { getPayRequestByCode, getPayRequestByRef } from "../payrequests.js";
import { verifyPayRequest } from "./pay.js";
import { handle } from "./helpers.js";
import { reviveIfAutoCancelled } from "../expire.js";

export const paymentsRouter = Router();

function markPaid(order) {
  if (order.paymentStatus === "paid") return;
  const updated = updateOrder(reviveIfAutoCancelled(order).id, { paymentStatus: "paid" });
  orderPaid(updated);
}

// ما نصدّق أي بيانات توصلنا من المتصفح: نسأل ميسّر مباشرة عن حالة الفاتورة
async function verifyMoyasar(order) {
  if (!order?.paymentRef || order.paymentProvider !== "moyasar" || order.paymentStatus === "paid") return;
  const invoice = await moyasar.getInvoice(getConfig("moyasar").values, order.paymentRef);
  if (invoice.status === "paid" && invoice.amount === Math.round(order.total * 100) && invoice.currency === "SAR") markPaid(order);
}

// العميل يرجع من صفحة ميسّر بعد الدفع
paymentsRouter.get(
  "/moyasar/return",
  handle(async (req, res) => {
    const order = getOrderByNumber(String(req.query.order ?? ""));
    if (order) await verifyMoyasar(order).catch((e) => console.error(`[moyasar] ${e.message}`));
    res.redirect(`/#/order/${encodeURIComponent(order?.number ?? "")}`);
  }),
);

// ميسّر يبلغنا من سيرفره لما تندفع الفاتورة (حتى لو العميل سكّر الصفحة)
paymentsRouter.post(
  "/moyasar/callback",
  handle(async (req, res) => {
    const id = req.body?.id ?? req.body?.invoice_id ?? req.body?.data?.invoice_id;
    const order = typeof id === "string" ? getOrderByPaymentRef(id) : null;
    if (order) await verifyMoyasar(order);
    const payRequest = typeof id === "string" ? getPayRequestByRef(id) : null;
    if (payRequest) await verifyPayRequest(payRequest).catch((e) => console.error(`[moyasar] ${e.message}`));
    res.json({ ok: true });
  }),
);

// العميل يرجع من ميسّر بعد دفع رابط دفع
paymentsRouter.get(
  "/moyasar/pay-return",
  handle(async (req, res) => {
    const request = getPayRequestByCode(String(req.query.code ?? ""));
    if (request) await verifyPayRequest(request).catch((e) => console.error(`[moyasar] ${e.message}`));
    res.redirect(`/#/pay/${encodeURIComponent(request?.code ?? "")}`);
  }),
);

// Webhook ميسّر (من لوحة ميسّر ← Webhooks): نقبله فقط مع الـ Webhook Secret المحفوظ للوضع الحالي،
// وبعدها نتأكد من الفاتورة مع ميسّر نفسه قبل ما نعتبر الطلب مدفوع
paymentsRouter.post(
  "/moyasar/webhook",
  handle(async (req, res) => {
    const { webhookSecret } = getConfig("moyasar").values;
    const token = req.body?.secret_token;
    if (!webhookSecret || typeof token !== "string" || !safeEqual(token, webhookSecret)) return res.status(401).json({ error: "unauthorized" });
    const invoiceId = req.body?.data?.invoice_id;
    const order = typeof invoiceId === "string" ? getOrderByPaymentRef(invoiceId) : null;
    if (order) await verifyMoyasar(order);
    const payRequest = typeof invoiceId === "string" ? getPayRequestByRef(invoiceId) : null;
    if (payRequest) await verifyPayRequest(payRequest).catch((e) => console.error(`[moyasar] ${e.message}`));
    res.json({ ok: true });
  }),
);

// ───────── طويق باي ─────────
// الرجوع من صفحة الدفع بس يرجّع العميل لموقعنا. ما نعتبر الطلب مدفوع إلا من الـ Webhook (المصدر الوحيد للتأكيد).
paymentsRouter.get("/tuwaiqpay/return", (req, res) => {
  const order = getOrderByNumber(String(req.query.order ?? "").toUpperCase());
  // طويق باي ترجّع العميل بعد الدفع الناجح. نسجّله في السجل عشان تتأكد من تطبيقهم وتأكّد الطلب يدويًا لو تأخر الإشعار
  if (order && order.paymentStatus !== "paid") updateOrder(order.id, { paymentReturnedAt: new Date().toISOString() });
  if (order && order.paymentStatus !== "paid") addLog("tuwaiqpay", "return", true, `العميل رجع من صفحة الدفع للطلب ${order.number} (${order.total} ر.س) وما وصل إشعار التأكيد بعد`);
  res.redirect(`/#/order/${encodeURIComponent(order?.number ?? "")}`);
});
paymentsRouter.get("/tuwaiqpay/pay-return", (req, res) => {
  const request = getPayRequestByCode(String(req.query.code ?? ""));
  res.redirect(`/#/pay/${encodeURIComponent(request?.code ?? "")}`);
});

// حالة الفاتورة (PAID أو APPROVED...) هي المرجع. حالة العملية تختلف حسب طريقة الدفع (بطاقة، محفظة طويق باي...)، فنرفض فقط الحالات الفاشلة الصريحة
const TUWAIQ_FAILED = new Set(["FAILED", "DECLINED", "REJECTED", "CANCELLED", "CANCELED", "VOIDED", "VOID", "REFUNDED", "REVERSED", "EXPIRED"]);
// حالات الفاتورة اللي تعني إن الدفع انقبل. طويق باي ترسل APPROVED (مع PENDING_SETTLEMENT للعملية) للدفع الناجح بالبطاقة
const TUWAIQ_PAID = new Set(["PAID", "APPROVED", "SUCCESS", "SUCCEEDED", "SUCCESSFUL", "COMPLETED", "CAPTURED", "SETTLED"]);
const sameAmount = (a, b) => Math.round(Number(a) * 100) === Math.round(Number(b) * 100);

// Webhook طويق باي: يوصل لما تندفع فاتورة. نتحقق من السر في الهيدر، ونطابق المعرّفين والمبلغ مع الطلب، ونتعامل معه مرة وحدة
paymentsRouter.post(
  "/tuwaiqpay/webhook",
  handle(async (req, res) => {
    const { webhookSecret, webhookHeader } = getConfig("tuwaiqpay").values;
    const header = /^[A-Za-z0-9_-]{1,64}$/.test(String(webhookHeader ?? "").trim()) ? String(webhookHeader).trim() : "x-signature";
    const got = req.get(header);
    if (!webhookSecret || typeof got !== "string" || !safeEqual(got, webhookSecret)) {
      addLog("tuwaiqpay", "webhook", false, "مرفوض: السر في الهيدر غير صحيح أو غير محفوظ");
      return res.status(401).json({ error: "unauthorized" });
    }
    const details = req.body?.transactionDetails;
    const bill = details?.bill;
    if (!details || !bill || typeof details.transactionId !== "string") {
      addLog("tuwaiqpay", "webhook", false, "إشعار بصيغة غير مفهومة");
      return res.status(400).json({ error: "bad payload" });
    }
    if (!TUWAIQ_PAID.has(String(bill.status).toUpperCase()) || TUWAIQ_FAILED.has(String(details.transactionStatus ?? "").toUpperCase())) {
      addLog("tuwaiqpay", "webhook", true, `تجاهلنا إشعار حالته ${bill.status}/${details.transactionStatus}`);
      return res.json({ ok: true });
    }
    const ref = `${details.transactionId}:${bill.id}`;
    const order = getOrderByPaymentRef(ref);
    const payRequest = order ? null : getPayRequestByRef(ref);
    const target = order ?? payRequest;
    if (!target) {
      addLog("tuwaiqpay", "webhook", false, `ما لقينا طلب للفاتورة ${bill.id}`);
      return res.json({ ok: true });
    }
    const currencyOk = !bill.currency?.code || bill.currency.code === "SAR";
    if (!sameAmount(bill.amount, target.total) || !currencyOk) {
      addLog("tuwaiqpay", "webhook", false, `المبلغ ما يطابق (${bill.amount} مقابل ${target.total}) للفاتورة ${bill.id}، ما اعتمدنا الدفع`);
      return res.json({ ok: true });
    }
    if (order) {
      markPaid(order);
      addLog("tuwaiqpay", "webhook", true, `دفع الطلب ${order.number} (${bill.status}/${details.transactionStatus})`);
    } else if (payRequest.status !== "paid") {
      payRequestPaid(markPayRequestPaid(payRequest, "online"));
      addLog("tuwaiqpay", "webhook", true, `دفع رابط الدفع ${payRequest.code}`);
    }
    res.json({ ok: true });
  }),
);

// العميل يرجع من تابي: نتأكد من الدفع ثم نعمل capture
paymentsRouter.get(
  "/tabby/return",
  handle(async (req, res) => {
    const order = getOrderByNumber(String(req.query.order ?? ""));
    if (order?.paymentProvider === "tabby" && order.paymentRef && order.paymentStatus !== "paid" && req.query.result === "success") {
      try {
        const cfg = getConfig("tabby").values;
        const payment = await tabby.getPayment(cfg, order.paymentRef);
        const amountOk = Number(payment.amount) === Number(order.total.toFixed(2));
        if (payment.status === "AUTHORIZED" && amountOk) {
          await tabby.capturePayment(cfg, order.paymentRef, order.total);
          markPaid(order);
        } else if (payment.status === "CLOSED" && amountOk) {
          markPaid(order);
        }
      } catch (error) {
        console.error(`[tabby] ${order.number}: ${error.message}`);
      }
    }
    res.redirect(`/#/order/${encodeURIComponent(order?.number ?? "")}`);
  }),
);
