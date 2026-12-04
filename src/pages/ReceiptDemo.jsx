import { useState } from "react";
import { Plus, Printer, Trash2 } from "lucide-react";
import { Receipt } from "../components/receipt/Receipt";
import { ReceiptPrinter } from "../components/receipt/ReceiptPrinter";
import { round2 } from "../../shared/tax";

const STATUS = { open: "بانتظار الدفع", paid: "مدفوع ✓", cancelled: "ملغي" };
const sar = (n) => `${round2(n).toFixed(2)} ر.س`;
const today = () => new Date().toLocaleDateString("ar-SA", { year: "numeric", month: "long", day: "numeric" });

// صفحة تجربة الطابعة: غيّر أي بيانات والفاتورة تتحدث قدامك، واضغط «اطبع من جديد» تشوف الطباعة
export function ReceiptDemo() {
  const [name, setName] = useState("نورة العتيبي");
  const [ref, setRef] = useState("SF1042");
  const [items, setItems] = useState([
    { name: "شنطة قماش", sub: "لون أخضر", price: "59", qty: "1" },
    { name: "أقلام ملونة", sub: "", price: "10", qty: "3" },
  ]);
  const [vatRate, setVatRate] = useState("15");
  const [status, setStatus] = useState("open");
  const [run, setRun] = useState(0);

  const set = (i, k, v) => setItems(items.map((it, j) => (j === i ? { ...it, [k]: v } : it)));
  const lines = items.filter((it) => it.name.trim()).map((it) => ({ ...it, sum: round2((Number(it.price) || 0) * (Number(it.qty) || 1)) }));
  const subtotal = round2(lines.reduce((a, l) => a + l.sum, 0));
  const vat = round2((subtotal * (Number(vatRate) || 0)) / 100);
  const code = ref.replace(/[^A-Za-z0-9-]/g, "").toUpperCase();

  const receipt = (
    <Receipt
      meta={[
        ...(name ? [{ label: "العميل", value: name }] : []),
        { label: "التاريخ", value: today() },
        ...(code ? [{ label: "الرقم", value: code, mono: true }] : []),
      ]}
      items={lines.map((l) => ({ name: Number(l.qty) > 1 ? `${l.name} × ${l.qty}` : l.name, sub: l.sub, price: sar(l.sum) }))}
      rows={vat > 0 ? [{ label: "المنتجات", value: sar(subtotal) }, { label: `ضريبة القيمة المضافة ${vatRate}٪`, value: sar(vat) }] : []}
      total={sar(subtotal + vat)}
      stamp={STATUS[status]}
      stampTone={status === "cancelled" ? "warn" : "leaf"}
      code={code}
    />
  );

  return (
    <ReceiptPrinter key={run} title="جرّب فاتورتك" receipt={receipt}>
      <div className="panel p-5 grid gap-4">
        <h2 className="m-0 text-[20px] font-extrabold">بيانات الفاتورة</h2>
        <div className="grid grid-cols-2 gap-3">
          <label className="grid gap-1.5">
            <span className="label !mb-0">اسم العميل</span>
            <input className="field" value={name} onChange={(e) => setName(e.target.value)} />
          </label>
          <label className="grid gap-1.5">
            <span className="label !mb-0">رقم الفاتورة</span>
            <input className="field" dir="ltr" value={ref} onChange={(e) => setRef(e.target.value)} />
          </label>
        </div>
        {items.map((it, i) => (
          <div key={i} className="grid gap-2 border-t-2 border-dashed border-ink/15 pt-3">
            <input className="field" placeholder="اسم المنتج" aria-label="اسم المنتج" value={it.name} onChange={(e) => set(i, "name", e.target.value)} />
            <input className="field" placeholder="وصف قصير (اختياري)" aria-label="وصف" value={it.sub} onChange={(e) => set(i, "sub", e.target.value)} />
            <div className="grid grid-cols-[1fr_1fr_auto] gap-2">
              <input className="field" inputMode="decimal" dir="ltr" placeholder="السعر" aria-label="السعر" value={it.price} onChange={(e) => set(i, "price", e.target.value)} />
              <input className="field" inputMode="numeric" dir="ltr" placeholder="الكمية" aria-label="الكمية" value={it.qty} onChange={(e) => set(i, "qty", e.target.value)} />
              <button type="button" className="btn btn-sm btn-paper" aria-label="احذف البند" onClick={() => setItems(items.filter((_, j) => j !== i))}>
                <Trash2 size={18} aria-hidden="true" />
              </button>
            </div>
          </div>
        ))}
        {items.length < 6 && (
          <button type="button" className="btn btn-sm btn-paper justify-center" onClick={() => setItems([...items, { name: "", sub: "", price: "", qty: "1" }])}>
            <Plus size={18} aria-hidden="true" /> أضف بند
          </button>
        )}
        <div className="grid grid-cols-2 gap-3">
          <label className="grid gap-1.5">
            <span className="label !mb-0">الضريبة ٪ (٠ = بدون)</span>
            <input className="field" inputMode="decimal" dir="ltr" value={vatRate} onChange={(e) => setVatRate(e.target.value)} />
          </label>
          <label className="grid gap-1.5">
            <span className="label !mb-0">الحالة</span>
            <select className="field" value={status} onChange={(e) => setStatus(e.target.value)}>
              {Object.entries(STATUS).map(([k, v]) => (
                <option key={k} value={k}>
                  {v}
                </option>
              ))}
            </select>
          </label>
        </div>
        <button type="button" className="btn btn-pink justify-center" onClick={() => setRun((n) => n + 1)}>
          <Printer size={20} aria-hidden="true" /> اطبع من جديد
        </button>
      </div>
    </ReceiptPrinter>
  );
}
