import { Receipt } from "./Receipt";
import { ReceiptPrinter } from "./ReceiptPrinter";
import { SavePdfButton } from "./SavePdfButton";
import { formatPrice } from "../../lib/format";

const KEY = "satr-last-order";
// نحفظ رقم الطلب وجوال صاحبه في هذا التبويب بس (sessionStorage) عشان نعرض له فاتورته بعد الدفع بدون ما يكتبهم من جديد
export const rememberOrder = (number, phone) => {
  try {
    sessionStorage.setItem(KEY, JSON.stringify({ number, phone }));
  } catch {
    /* ما نحتاج نخزّن */
  }
};
export const rememberedPhone = (number) => {
  try {
    const v = JSON.parse(sessionStorage.getItem(KEY) || "null");
    return v?.number === number ? v.phone : null;
  } catch {
    return null;
  }
};

const day = (iso) => new Date(iso).toLocaleDateString("ar-SA", { year: "numeric", month: "long", day: "numeric" });

// فاتورة طلب مدفوع بتصميم الطابعة، مع حفظ PDF
export function OrderReceipt({ order }) {
  const lines = order.items.map((l) => ({
    name: l.qty > 1 ? `${l.name} × ${l.qty}` : l.name,
    sub: l.color ? `اللون: ${l.color}` : "",
    price: formatPrice(l.price * l.qty),
  }));
  const rows = [
    { label: "المنتجات", value: formatPrice(order.subtotal) },
    { label: "التوصيل", value: order.shipping ? formatPrice(order.shipping) : "مجاني" },
    ...(order.vat > 0 ? [{ label: "ضريبة القيمة المضافة", value: formatPrice(order.vat) }] : []),
  ];
  return (
    <ReceiptPrinter
      compact
      title="تم الدفع، شكرًا لك"
      receipt={
        <Receipt
          compact
          meta={[...(order.customerName ? [{ label: "العميل", value: order.customerName }] : []), { label: "التاريخ", value: day(order.createdAt) }, { label: "رقم الطلب", value: order.number, mono: true }]}
          items={lines}
          rows={rows}
          total={formatPrice(order.total)}
          stamp="مدفوع"
          code={order.number}
        />
      }
    >
      <div className="grid grid-cols-2 gap-3">
        <div className="col-span-2 grid">
          <SavePdfButton name={`safarlibrary-${order.number}`} />
        </div>
        <a href="#/track" className="btn btn-sm btn-paper justify-center">
          تتبع الطلب
        </a>
        <a href="#/shop" className="btn btn-sm justify-center">
          ارجع للمتجر
        </a>
      </div>
    </ReceiptPrinter>
  );
}
