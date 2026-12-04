import { Receipt } from "../components/receipt/Receipt";
import { ReceiptPrinter } from "../components/receipt/ReceiptPrinter";

// صفحة تجربة الطابعة ببيانات مثال (غير مربوطة بالقوائم)
export function ReceiptDemo() {
  return (
    <ReceiptPrinter
      title="فاتورتك"
      receipt={
        <Receipt
          meta={[
            { label: "العميل", value: "نورة العتيبي" },
            { label: "التاريخ", value: "٤ ديسمبر ٢٠٢٦" },
            { label: "الرقم", value: "SF-1042", mono: true },
          ]}
          items={[
            { name: "شنطة قماش", sub: "لون أخضر", price: "59.00 ر.س" },
            { name: "أقلام ملونة × 3", sub: "", price: "30.00 ر.س" },
            { name: "دفتر × 2", sub: "", price: "36.00 ر.س" },
          ]}
          rows={[
            { label: "المنتجات", value: "125.00 ر.س" },
            { label: "ضريبة القيمة المضافة", value: "18.75 ر.س" },
          ]}
          total="143.75 ر.س"
          stamp="مدفوع ✓"
          code="SF1042"
        />
      }
    />
  );
}
