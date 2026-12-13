import { useState } from "react";
import { Plus, Printer, Trash2 } from "lucide-react";
import { Receipt } from "../components/receipt/Receipt";
import { ReceiptPrinter } from "../components/receipt/ReceiptPrinter";
import { round2 } from "../../shared/tax";
import { loc, translate as t } from "../lib/i18n";

const STATUS = { open: "بانتظار الدفع", paid: "مدفوع ✓", cancelled: "ملغي" };
const sar = (n) => t("{v0} ر.س", { v0: round2(n).toFixed(2) });
const today = () => new Date().toLocaleDateString(loc(), { year: "numeric", month: "long", day: "numeric" });

// صفحة تجربة الطابعة: غيّر أي بيانات والفاتورة تتحدث قدامك، واضغط «اطبع من جديد» تشوف الطباعة
export function ReceiptDemo() {
  const [name, setName] = useState(t("نورة العتيبي"));
  const [ref, setRef] = useState("SF1042");
  const [items, setItems] = useState([
    { name: t("شنطة قماش"), sub: t("لون أخضر"), price: "59", qty: "1" },
    { name: t("أقلام ملونة"), sub: "", price: "10", qty: "3" },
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
        ...(name ? [{ label: t("العميل"), value: name }] : []),
        { label: t("التاريخ"), value: today() },
        ...(code ? [{ label: t("الرقم"), value: code, mono: true }] : []),
      ]}
      items={lines.map((l) => ({ name: Number(l.qty) > 1 ? `${l.name} × ${l.qty}` : l.name, sub: l.sub, price: sar(l.sum) }))}
      rows={vat > 0 ? [{ label: t("المنتجات"), value: sar(subtotal) }, { label: t("ضريبة القيمة المضافة {vatRate}٪", { vatRate: vatRate }), value: sar(vat) }] : []}
      total={sar(subtotal + vat)}
      stamp={t(STATUS[status])}
      stampTone={status === "cancelled" ? "warn" : "leaf"}
      code={code}
    />
  );

  return (
    <ReceiptPrinter key={run} title={t("جرّب فاتورتك")} receipt={receipt}>
      <div className="panel p-5 grid gap-4">
        <h2 className="m-0 text-[20px] font-extrabold">{t("بيانات الفاتورة")}</h2>
        <div className="grid grid-cols-2 gap-3">
          <label className="grid gap-1.5">
            <span className="label !mb-0">{t("اسم العميل")}</span>
            <input className="field" value={name} onChange={(e) => setName(e.target.value)} />
          </label>
          <label className="grid gap-1.5">
            <span className="label !mb-0">{t("رقم الفاتورة")}</span>
            <input className="field" dir="ltr" value={ref} onChange={(e) => setRef(e.target.value)} />
          </label>
        </div>
        {items.map((it, i) => (
          <div key={i} className="grid gap-2 border-t-2 border-dashed border-ink/15 pt-3">
            <input className="field" placeholder={t("اسم المنتج")} aria-label={t("اسم المنتج")} value={it.name} onChange={(e) => set(i, "name", e.target.value)} />
            <input className="field" placeholder={t("وصف قصير (اختياري)")} aria-label={t("وصف")} value={it.sub} onChange={(e) => set(i, "sub", e.target.value)} />
            <div className="grid grid-cols-[1fr_1fr_auto] gap-2">
              <input className="field" inputMode="decimal" dir="ltr" placeholder={t("السعر")} aria-label={t("السعر")} value={it.price} onChange={(e) => set(i, "price", e.target.value)} />
              <input className="field" inputMode="numeric" dir="ltr" placeholder={t("الكمية")} aria-label={t("الكمية")} value={it.qty} onChange={(e) => set(i, "qty", e.target.value)} />
              <button type="button" className="btn btn-sm btn-paper" aria-label={t("احذف البند")} onClick={() => setItems(items.filter((_, j) => j !== i))}>
                <Trash2 size={18} aria-hidden="true" />
              </button>
            </div>
          </div>
        ))}
        {items.length < 6 && (
          <button type="button" className="btn btn-sm btn-paper justify-center" onClick={() => setItems([...items, { name: "", sub: "", price: "", qty: "1" }])}>
            <Plus size={18} aria-hidden="true" /> {t("أضف بند")}
          </button>
        )}
        <div className="grid grid-cols-2 gap-3">
          <label className="grid gap-1.5">
            <span className="label !mb-0">{t("الضريبة ٪ (٠ = بدون)")}</span>
            <input className="field" inputMode="decimal" dir="ltr" value={vatRate} onChange={(e) => setVatRate(e.target.value)} />
          </label>
          <label className="grid gap-1.5">
            <span className="label !mb-0">{t("الحالة")}</span>
            <select className="field" value={status} onChange={(e) => setStatus(e.target.value)}>
              {Object.entries(STATUS).map(([k, v]) => (
                <option key={k} value={k}>
                  {t(v)}
                </option>
              ))}
            </select>
          </label>
        </div>
        <button type="button" className="btn btn-pink justify-center" onClick={() => setRun((n) => n + 1)}>
          <Printer size={20} aria-hidden="true" /> {t("اطبع من جديد")}
        </button>
      </div>
    </ReceiptPrinter>
  );
}
