import { useEffect, useState } from "react";
import { CheckCircle2, HandCoins, CreditCard } from "lucide-react";
import { Receipt } from "../components/receipt/Receipt";
import { ReceiptPrinter } from "../components/receipt/ReceiptPrinter";
import { SavePdfButton } from "../components/receipt/SavePdfButton";
import { ApiError, api } from "../lib/api";
import { vatNote } from "../../shared/tax";
import { useStore } from "../lib/store";
import { formatPrice } from "../lib/format";

const errorText = (e) => (e instanceof ApiError ? e.message : "صار خطأ، جرّب مرة ثانية.");

// صفحة «ادفع طلبك» (رابط يرسله لك المتجر): الرابط السري يكفي بدون تسجيل دخول، والعميل يدفع بميسّر أو بعد الاستلام
export function PayPage({ code }) {
  return <Request code={code} />;
}

const STAMP = { open: "بانتظار الدفع", received: "بانتظار الدفع", paid: "مدفوع ✓", cancelled: "ملغي" };
const day = (iso) => new Date(iso || Date.now()).toLocaleDateString("ar-SA", { year: "numeric", month: "long", day: "numeric" });

function Request({ code }) {
  const [state, setState] = useState({ status: "loading" });
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const { vatRate } = useStore();
  const load = () =>
    api(`/api/pay/${encodeURIComponent(code)}`)
      .then((data) => setState({ status: "ready", data }))
      .catch((e) => setState({ status: "error", message: errorText(e), mismatch: e.status === 403 }));
  useEffect(() => {
    load();
  }, [code]);

  const act = async (key, path, then) => {
    setBusy(key);
    setError("");
    try {
      const r = await api(`/api/pay/${encodeURIComponent(code)}/${path}`, { method: "POST", json: key === "after" ? { mode: "after" } : {} });
      if (then) then(r);
      else await load();
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy("");
    }
  };
  const pay = () => act("pay", "checkout", (r) => (window.location.href = r.url));

  if (state.status === "loading")
    return (
      <section className="wrap pt-10 max-w-[640px]">
        <p className="lead text-center mt-8">جاري تحميل الطلب…</p>
      </section>
    );
  if (state.status === "error")
    return (
      <section className="wrap pt-10 max-w-[640px]">
      <div className="panel p-6 mt-8 grid gap-4 text-center">
        <p role="alert" className="m-0 font-bold text-[18px]">
          {state.message}
        </p>
      </div>
      </section>
    );
  const r = state.data;
  const ref = `PAY-${String(code).replace(/[^A-Za-z0-9]/g, "").slice(0, 6).toUpperCase()}`;
  const receipt = (
    <Receipt
      meta={[
        ...(r.name ? [{ label: "العميل", value: r.name }] : []),
        { label: "التاريخ", value: day(r.createdAt) },
        { label: "الرقم", value: ref, mono: true },
      ]}
      items={[{ name: r.title, sub: r.note, price: formatPrice(r.amount) }]}
      rows={r.vat > 0 ? [{ label: "المبلغ", value: formatPrice(r.amount) }, { label: "ضريبة القيمة المضافة", value: formatPrice(r.vat) }] : []}
      total={formatPrice(r.total ?? r.amount)}
      stamp={STAMP[r.status] ?? STAMP.open}
      stampTone={r.status === "cancelled" ? "warn" : "leaf"}
      note={!(r.vat > 0) ? vatNote(vatRate) : ""}
      code={ref}
    />
  );
  return (
    <ReceiptPrinter title="ادفع طلبك" receipt={receipt}>
      <SavePdfButton name={`safarlibrary-${ref}`} className="btn btn-sm btn-butter justify-center" />
      {r.status === "paid" && (
        <div className="panel !bg-mint p-5 flex items-center gap-3 justify-center font-extrabold text-[18px]">
          <CheckCircle2 aria-hidden="true" /> تم الدفع، شكرًا لك 💚
        </div>
      )}
      {r.status === "cancelled" && <p className="panel p-5 m-0 text-center font-bold">هذا الطلب ملغي. تواصل معنا لو تحتاج مساعدة.</p>}

      {r.status === "open" && !r.mode && (
        <div className="grid gap-4">
          <button className="btn btn-pink justify-center" disabled={!r.onlineAvailable || busy !== ""} onClick={pay}>
            <CreditCard size={20} aria-hidden="true" /> {busy === "pay" ? "لحظة…" : "ادفع الآن بالبطاقة أو مدى"}
          </button>
          {!r.onlineAvailable && <p className="m-0 text-center text-[14px] text-ink-soft">الدفع الإلكتروني غير متاح حاليًا، تواصل معنا.</p>}
          {r.allowAfter && (
            <button className="btn btn-butter justify-center" disabled={busy !== ""} onClick={() => act("after", "choose")}>
              <HandCoins size={20} aria-hidden="true" /> استلام يد بيد، وأدفع بعد الاستلام
            </button>
          )}
        </div>
      )}

      {r.status === "open" && r.mode === "after" && (
        <div className="panel p-5 grid gap-3 text-center">
          <p className="m-0 font-bold text-[17px]">تمام، تستلم طلبك أول وبعدها تدفع.</p>
          <p className="m-0 text-[15px] text-ink-soft">لما يوصلك الطلب اضغط الزر، ويظهر لك الدفع.</p>
          <button className="btn justify-center" disabled={busy !== ""} onClick={() => act("received", "received")}>
            {busy === "received" ? "لحظة…" : "وصلني الطلب ✓"}
          </button>
        </div>
      )}

      {r.status === "received" && (
        <div className="grid gap-3">
          <p className="m-0 text-center font-bold">استلمت طلبك، تقدر تدفع الحين:</p>
          <button className="btn btn-pink justify-center" disabled={!r.onlineAvailable || busy !== ""} onClick={pay}>
            <CreditCard size={20} aria-hidden="true" /> {busy === "pay" ? "لحظة…" : "ادفع الآن"}
          </button>
        </div>
      )}

      {r.status === "open" && r.mode === "now" && (
        <button className="btn btn-pink justify-center" disabled={busy !== ""} onClick={pay}>
          <CreditCard size={20} aria-hidden="true" /> ادفع الآن
        </button>
      )}

      {error && (
        <p role="alert" className="m-0 text-center font-bold text-[#b0354f]">
          {error}
        </p>
      )}
      <p className="m-0 text-center text-[14px] text-ink-soft">الدفع عن طريق ميسّر (صفحة آمنة)، ما نشوف بيانات بطاقتك.</p>
    </ReceiptPrinter>
  );
}
