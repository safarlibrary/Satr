import { addLog, changeStock, listOrders, updateOrder } from "./db.js";

// الطلبات الإلكترونية (ميسّر/طويق باي/تابي) اللي ما اكتمل دفعها تحجز المخزون.
// بعد ساعتين بدون دفع نلغيها ونرجّع كمياتها. طلبات «عند الاستلام» ما تنلمس
// (حتى لو العميل فتح صفحة الدفع لها بعدين، لأن طريقتها تبقى cod).
export const UNPAID_TTL_MS = 2 * 60 * 60 * 1000;

export function expireUnpaidOrders(now = Date.now()) {
  const expired = listOrders().filter(
    (o) =>
      o.status !== "cancelled" &&
      o.paymentMethod !== "cod" &&
      o.paymentStatus === "awaiting_payment" &&
      !o.stockReleased &&
      // طويق باي ما ترجّع العميل للموقع إلا بعد دفع ناجح، فلو رجع ما نلغي حتى لو تأخر إشعار التأكيد
      !o.paymentReturned &&
      now - new Date(o.createdAt).getTime() > UNPAID_TTL_MS,
  );
  for (const order of expired) {
    for (const item of order.items) changeStock(item.id, item.qty, item.color);
    updateOrder(order.id, { status: "cancelled", stockReleased: true });
  }
  if (expired.length) addLog("orders", "expireUnpaid", true, `إلغاء تلقائي لطلبات ما اكتمل دفعها خلال ساعتين، ورجّعنا مخزونها: ${expired.map((o) => o.number).join("، ")}`);
  return expired.length;
}

// لو وصل الدفع متأخر لطلب انلغى تلقائيًا: نرجّعه طلب جديد ونحجز كمياته من جديد
export function reviveIfAutoCancelled(order) {
  if (order.status !== "cancelled" || !order.stockReleased || order.paymentMethod === "cod") return order;
  for (const item of order.items) changeStock(item.id, -item.qty, item.color);
  addLog("orders", "revivePaid", true, `وصل دفع الطلب ${order.number} بعد ما انلغى تلقائيًا، فرجّعناه طلب جديد. تأكد من توفر الكميات.`);
  return updateOrder(order.id, { status: "new", stockReleased: false });
}

export function startUnpaidExpiry() {
  const run = () => {
    try {
      expireUnpaidOrders();
    } catch (error) {
      console.error(`[expire] ${error.message}`);
    }
  };
  setTimeout(run, 30_000).unref();
  setInterval(run, 10 * 60 * 1000).unref();
}
