import { useEffect, useState } from "react";
import { CreditCard, FlaskConical, Smartphone } from "lucide-react";
import { Squiggle } from "../components/Decor";
import { Receipt } from "../components/receipt/Receipt";
import { ReceiptPrinter } from "../components/receipt/ReceiptPrinter";
import { SavePdfButton } from "../components/receipt/SavePdfButton";
import { formatPrice } from "../lib/format";
import { loc, translate as t } from "../lib/i18n";

const KEY = "satr-demo-pay";
const read = () => {
  try {
    return JSON.parse(sessionStorage.getItem(KEY) || "null");
  } catch {
    return null;
  }
};
const write = (v) => {
  try {
    sessionStorage.setItem(KEY, JSON.stringify(v));
  } catch {}
};
const METHODS = [
  { id: "mada", label: "مدى", icon: CreditCard },
  { id: "card", label: "فيزا / ماستركارد", icon: CreditCard },
  { id: "apple", label: "Apple Pay", icon: Smartphone },
];
const SAMPLE = { number: "4111 1111 1111 1111", holder: "اسم تجريبي", expiry: "12/30", cvv: "123" };
const day = () => new Date().toLocaleDateString(loc(), { year: "numeric", month: "long", day: "numeric" });

// صفحة دفع تجريبية: بيانات وهمية، ما يُنشأ طلب ولا يُخصم مبلغ، وبعد «إتمام» تطلع الفاتورة بالطابعة.
// بيانات البطاقة تبقى في الصفحة فقط (ما تنرسل ولا تنحفظ).
export function DemoPayPage() {
  const [data, setData] = useState(read);
  const [method, setMethod] = useState("mada");
  const [card, setCard] = useState({ number: "", holder: "", expiry: "", cvv: "" });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => {
    window.scrollTo(0, 0);
  }, []);

  if (!data)
    return (
      <section className="wrap py-16 text-center">
        <h1 className="text-[26px] font-extrabold m-0">{t("ما فيه طلب تجريبي")}</h1>
        <p className="lead">{t("ابدأ من السلة واختر «مدى، Apple Pay (تجريبي)» في صفحة الطلب.")}</p>
        <a href="#/shop" className="btn mt-4">
          {t("ارجع للمتجر")}
        </a>
      </section>
    );

  if (data.done) {
    const lines = data.lines.map((l) => ({
      name: l.qty > 1 ? `${l.name} × ${l.qty}` : l.name,
      sub: l.color ? t("اللون: {color}", { color: l.color }) : "",
      price: formatPrice(l.price * l.qty),
    }));
    const rows = [
      { label: t("المنتجات"), value: formatPrice(data.subtotal) },
      { label: t("التوصيل"), value: data.shipping ? formatPrice(data.shipping) : t("مجاني") },
      ...(data.vat > 0 ? [{ label: t("منها ضريبة القيمة المضافة"), value: formatPrice(data.vat) }] : []),
    ];
    return (
      <ReceiptPrinter
        compact
        title={t("تم الدفع (تجريبي)")}
        receipt={
          <Receipt
            compact
            meta={[...(data.customer.name ? [{ label: t("العميل"), value: data.customer.name }] : []), { label: t("التاريخ"), value: day() }, { label: t("الرقم"), value: data.ref, mono: true }]}
            items={lines}
            rows={rows}
            total={formatPrice(data.total)}
            stamp={t("مدفوع · تجريبي")}
            note={t("فاتورة تجريبية: ما انخصم أي مبلغ وما انسجّل طلب.")}
            code={data.ref}
          />
        }
      >
        <div className="grid grid-cols-2 gap-3">
          <div className="col-span-2 grid">
            <SavePdfButton name={`safarlibrary-${data.ref}`} />
          </div>
          <a href="#/shop" className="btn btn-sm justify-center">
            {t("ارجع للمتجر")}
          </a>
          <button
            type="button"
            className="btn btn-sm btn-paper justify-center"
            onClick={() => {
              write({ ...data, done: false });
              setData({ ...data, done: false });
            }}
          >
            {t("جرّب مرة ثانية")}
          </button>
        </div>
      </ReceiptPrinter>
    );
  }

  const set = (k, v) => setCard((c) => ({ ...c, [k]: v }));
  const finish = () => {
    setError("");
    if (method !== "apple" && (card.number.replace(/\D/g, "").length < 12 || !card.expiry || !card.cvv)) {
      setError(t("عبّي بيانات البطاقة (أو اضغط «عبّي بيانات تجريبية»)."));
      return;
    }
    setBusy(true);
    setTimeout(() => {
      const next = { ...data, done: true, ref: `DEMO-${Math.random().toString(36).slice(2, 7).toUpperCase()}` };
      write(next);
      setData(next);
    }, 1700);
  };

  return (
    <section className="wrap pt-10 max-w-[560px]">
      <div className="text-center">
        <h1 className="section-title !text-[32px]">{t("الدفع")}</h1>
        <Squiggle />
      </div>
      <div className="mt-6 grid gap-5">
        <p className="m-0 rounded-[18px] border-2 border-ink bg-butter p-4 font-bold flex gap-3 items-start">
          <FlaskConical size={22} className="shrink-0 mt-0.5" aria-hidden="true" />
          <span>{t("صفحة تجريبية فقط. اكتب أي بيانات وهمية، وما تدخل بطاقتك الحقيقية. ما ينخصم شي وما يتسجّل طلب.")}</span>
        </p>
        <div className="panel p-5 grid gap-4">
          <div className="flex items-baseline justify-between gap-3">
            <span className="text-ink-soft">{t("المبلغ")}</span>
            <b className="text-[30px] leading-none">{formatPrice(data.total)}</b>
          </div>
          <div className="flex flex-wrap gap-2" role="group" aria-label={t("طريقة الدفع")}>
            {METHODS.map((m) => (
              <button key={m.id} type="button" className="chip" aria-pressed={method === m.id} onClick={() => setMethod(m.id)}>
                {t(m.label)}
              </button>
            ))}
          </div>
          {method === "apple" ? (
            <p className="m-0 text-[15px] text-ink-soft">{t("في الدفع الحقيقي تأكّد بوجهك أو بصمتك من جوالك. هنا نكمّل مباشرة للتجربة.")}</p>
          ) : (
            <div className="grid gap-3">
              <label className="grid gap-1.5">
                <span className="label !mb-0">{t("رقم البطاقة")}</span>
                <input className="field" dir="ltr" inputMode="numeric" autoComplete="off" placeholder="0000 0000 0000 0000" value={card.number} onChange={(e) => set("number", e.target.value.replace(/\D/g, "").slice(0, 16).replace(/(.{4})/g, "$1 ").trim())} />
              </label>
              <label className="grid gap-1.5">
                <span className="label !mb-0">{t("الاسم على البطاقة")}</span>
                <input className="field" autoComplete="off" value={card.holder} onChange={(e) => set("holder", e.target.value)} />
              </label>
              <div className="grid grid-cols-2 gap-3">
                <label className="grid gap-1.5">
                  <span className="label !mb-0">{t("الانتهاء")}</span>
                  <input className="field" dir="ltr" inputMode="numeric" autoComplete="off" placeholder="MM/YY" value={card.expiry} onChange={(e) => set("expiry", e.target.value.replace(/[^\d/]/g, "").slice(0, 5))} />
                </label>
                <label className="grid gap-1.5">
                  <span className="label !mb-0">CVV</span>
                  <input className="field" dir="ltr" inputMode="numeric" autoComplete="off" placeholder="123" value={card.cvv} onChange={(e) => set("cvv", e.target.value.replace(/\D/g, "").slice(0, 4))} />
                </label>
              </div>
              <button type="button" className="btn btn-sm btn-paper justify-center" onClick={() => setCard({ ...SAMPLE, holder: t(SAMPLE.holder) })}>
                {t("عبّي بيانات تجريبية")}
              </button>
            </div>
          )}
          {error && (
            <p role="alert" className="m-0 font-bold text-[#b0354f]">
              {error}
            </p>
          )}
          <button type="button" className="btn btn-pink justify-center" disabled={busy} onClick={finish}>
            {busy ? t("جاري المعالجة…") : method === "apple" ? t("ادفع بـ Apple Pay (تجريبي)") : t("إتمام الدفع (تجريبي)")}
          </button>
        </div>
        <a href="#/checkout" className="text-center text-[15px]">
          {t("رجوع لبيانات الطلب")}
        </a>
      </div>
    </section>
  );
}
