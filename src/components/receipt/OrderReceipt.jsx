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

// فاتورة الطلب بتصميم الطابعة مع حفظ PDF. إذا الدفع ما تأكد بعد من طويق باي نكتب «بانتظار تأكيد الدفع» وما نختم «مدفوع»
export function OrderReceipt({ order }) {
  const confirmed = order.paymentStatus === "paid";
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
      title={confirmed ? "تم الدفع، شكرًا لك" : "استلمنا طلبك، شكرًا لك"}
      receipt={
        <Receipt
          compact
          meta={[...(order.customerName ? [{ label: "العميل", value: order.customerName }] : []), { label: "التاريخ", value: day(order.createdAt) }, { label: "رقم الطلب", value: order.number, mono: true }]}
          items={lines}
          rows={rows}
          total={formatPrice(order.total)}
          stamp={confirmed ? "مدفوع" : "تم الدفع (قيد التأكيد)"}
          code={order.number}
        />
      }
    >
      {!confirmed && (
        <p className="m-0 mb-3 text-center text-[14px] font-bold" role="status">
          استلمنا دفعتك ونثبّت التأكيد النهائي من البوابة، وأول ما يوصلنا يتحوّل الختم لـ «مدفوع» تلقائيًا. ما تحتاج تدفع مرة ثانية.
        </p>
      )}
      <div className="grid grid-cols-2 gap-3">
        <div className="col-span-2 grid">
          <SavePdfButton name={`safarlibrary-${order.number}`} />
        </div>
        <a href={`#/track/${encodeURIComponent(order.number)}`} className="btn btn-sm btn-paper justify-center">
          تتبع الطلب
        </a>
        <a href="#/shop" className="btn btn-sm justify-center">
          ارجع للمتجر
        </a>
      </div>
    </ReceiptPrinter>
  );
}
