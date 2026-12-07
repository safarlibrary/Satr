import { getConfig, onlineProvider } from "./integrations/index.js";
import * as moyasar from "./integrations/moyasar.js";
import * as tuwaiqpay from "./integrations/tuwaiqpay.js";
import { internationalPhone } from "./util.js";

// فتح صفحة الدفع للطلب عند البوابة المفعّلة (طويق باي أو ميسّر): يرجّع { provider, ref, url }
export async function openOrderPayment(base, order, backUrl) {
  const provider = onlineProvider();
  const description = `طلب ${order.number} من متجر سفر`;
  if (provider === "tuwaiqpay") {
    const bill = await tuwaiqpay.createBill(getConfig("tuwaiqpay").values, {
      amount: order.total,
      description,
      customerName: order.customer.name,
      customerPhone: `+${internationalPhone(order.customer.phone)}`,
      redirectUrl: `${base}/api/payments/tuwaiqpay/return?order=${encodeURIComponent(order.number)}`,
    });
    return { provider, ref: bill.ref, url: bill.url };
  }
  const invoice = await moyasar.createInvoice(getConfig("moyasar").values, {
    amount: order.total,
    description,
    callbackUrl: `${base}/api/payments/moyasar/callback`,
    successUrl: `${base}/api/payments/moyasar/return?order=${encodeURIComponent(order.number)}`,
    backUrl,
    metadata: { order: order.number },
  });
  return { provider: "moyasar", ref: invoice.id, url: invoice.url };
}
