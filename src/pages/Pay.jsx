import { useEffect, useState } from "react";
import { CheckCircle2, HandCoins, CreditCard } from "lucide-react";
import { Squiggle } from "../components/Decor";
import { ApiError, api } from "../lib/api";
import { useAccount } from "../lib/account";
import { vatNote } from "../../shared/tax";
import { useStore } from "../lib/store";
import { formatPrice } from "../lib/format";
import { Login } from "./Account";

const errorText = (e) => (e instanceof ApiError ? e.message : "صار خطأ، جرّب مرة ثانية.");

// صفحة «ادفع طلبك» (رابط يرسله لك المتجر): العميل يسجّل برقم جواله ويشوف طلبه ومبلغه ويدفع بميسّر أو بعد الاستلام
export function PayPage({ code }) {
  const account = useAccount();
  const { vatRate } = useStore();
  return (
    <section className="wrap pt-10 max-w-[640px]">
      <div className="text-center">
        <h1 className="section-title !text-[34px]">ادفع طلبك</h1>
        <Squiggle />
      </div>
      {account.status === "loading" && <p className="lead text-center mt-8">جاري التحميل…</p>}
      {account.status === "error" && <p className="lead text-center mt-8">{account.message}</p>}
      {account.status === "guest" && <Login intro="سجّل برقم الجوال اللي وصله رابط الدفع، ونرسل لك رمز دخول، وبعدها يظهر لك طلبك." />}
      {account.status === "ready" && <Request code={code} account={account} />}
    </section>
  );
}

function Request({ code, account }) {
  const [state, setState] = useState({ status: "loading" });
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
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

  if (state.status === "loading") return <p className="lead text-center mt-8">جاري تحميل الطلب…</p>;
  if (state.status === "error")
    return (
      <div className="panel p-6 mt-8 grid gap-4 text-center">
        <p role="alert" className="m-0 font-bold text-[18px]">
          {state.message}
        </p>
        {state.mismatch && (
          <button className="btn btn-paper justify-self-center" onClick={account.logout}>
            سجّل دخول برقم ثاني
          </button>
        )}
      </div>
    );
  const r = state.data;
  return (
    <div className="grid gap-5 mt-8">
      <div className="panel stitched !rounded-[26px] p-6 sm:p-8 grid gap-3 text-center">
        {r.name && <p className="relative m-0 text-ink-soft">أهلًا {r.name}</p>}
        <p className="relative m-0 text-[20px] font-extrabold">{r.title}</p>
        {r.note && <p className="relative m-0 text-[15px] text-ink-soft">{r.note}</p>}
        <p className="relative m-0 text-[14px] text-ink-soft">المبلغ المطلوب</p>
        <p className="relative m-0 text-[44px] font-extrabold leading-none">{formatPrice(r.total ?? r.amount)}</p>
        {r.vat > 0 && (
          <p className="relative m-0 text-[14px] text-ink-soft">
            {formatPrice(r.amount)} + ضريبة القيمة المضافة {formatPrice(r.vat)}
          </p>
        )}
        {!(r.vat > 0) && vatNote(vatRate) && <p className="relative m-0 text-[13px] text-ink-soft">{vatNote(vatRate)}</p>}
      </div>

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
    </div>
  );
}
