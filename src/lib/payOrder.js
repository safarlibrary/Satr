import { ApiError, api } from "./api";

// طلب «عند الاستلام» يتحوّل لدفع إلكتروني: ميسّر إذا مفعّل، وإلا صفحة الدفع التجريبية.
export const canPayOnline = (order, { onlinePayment, demoPayment }) =>
  order.status !== "cancelled" && ["cod", "awaiting_payment"].includes(order.paymentStatus) && Boolean(onlinePayment || demoPayment);

export async function startOnlinePayment(order, phone, { onlinePayment, demoPayment }) {
  if (!onlinePayment && demoPayment) {
    try {
      sessionStorage.setItem(
        "satr-demo-pay",
        JSON.stringify({ lines: order.items.map((i) => ({ name: i.name, color: i.color, qty: i.qty, price: i.price })), customer: { name: "" }, shipping: order.shipping ?? 0, vat: order.vat ?? 0, total: order.total, subtotal: order.subtotal }),
      );
    } catch {}
    window.location.hash = "#/demo-pay";
    return;
  }
  const res = await api("/api/orders/pay-online", { method: "POST", json: { number: order.number, phone } });
  window.location.href = res.paymentUrl;
}

export const payErrorText = (e) => (e instanceof ApiError ? e.message : "صار خطأ، جرّب مرة ثانية.");
