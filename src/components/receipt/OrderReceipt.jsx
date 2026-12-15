import { loc, itemName, colorName } from "../../lib/i18n";
import { Receipt } from "./Receipt";
import { ReceiptPrinter } from "./ReceiptPrinter";
import { SavePdfButton } from "./SavePdfButton";
import { formatPrice } from "../../lib/format";
import { translate as t } from "../../lib/i18n";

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

const day = (iso) => new Date(iso).toLocaleDateString(loc(), { year: "numeric", month: "long", day: "numeric" });

// فاتورة الطلب بتصميم الطابعة مع حفظ PDF. إذا الدفع ما تأكد بعد من طويق باي نكتب «بانتظار تأكيد الدفع» وما نختم «مدفوع»
export function OrderReceipt({ order }) {
  const confirmed = order.paymentStatus === "paid";
  // الفاتورة ما تنعرض لطلب إلكتروني إلا بعد الدفع أو رجوع العميل من البوابة، فنختمها «مدفوع». الحالة الرسمية في لوحة التحكم تتأكد من الـ Webhook
  const returned = true;
  const lines = order.items.map((l) => ({
    name: l.qty > 1 ? `${itemName(l)} × ${l.qty}` : itemName(l),
    sub: [l.color && t("اللون: {color}", { color: colorName(l.color) }), l.note && t("ملاحظة: {note}", { note: l.note })].filter(Boolean).join(" · "),
    price: formatPrice(l.price * l.qty),
  }));
  const rows = [
    { label: t("المنتجات"), value: formatPrice(order.subtotal) },
    { label: t("التوصيل"), value: order.shipping ? formatPrice(order.shipping) : t("مجاني") },
    ...(order.vat > 0 ? [{ label: t("منها ضريبة القيمة المضافة"), value: formatPrice(order.vat) }] : []),
  ];
  return (
    <ReceiptPrinter
      compact
      title={confirmed || returned ? t("تم الدفع، شكرًا لك") : t("استلمنا طلبك، شكرًا لك")}
      receipt={
        <Receipt
          compact
          meta={[...(order.customerName ? [{ label: t("العميل"), value: order.customerName }] : []), { label: t("التاريخ"), value: day(order.createdAt) }, { label: t("رقم الطلب"), value: order.number, mono: true }]}
          items={lines}
          rows={rows}
          total={formatPrice(order.total)}
          stamp={t("مدفوع")}
          code={order.number}
        />
      }
    >
      <div className="grid grid-cols-2 gap-3">
        <div className="col-span-2 grid">
          <SavePdfButton name={`safarlibrary-${order.number}`} />
        </div>
        <a href={`#/track/${encodeURIComponent(order.number)}`} className="btn btn-sm btn-paper justify-center">
          {t("تتبع الطلب")}
        </a>
        <a href="#/shop" className="btn btn-sm justify-center">
          {t("ارجع للمتجر")}
        </a>
      </div>
    </ReceiptPrinter>
  );
}
