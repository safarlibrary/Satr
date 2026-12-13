import { useState } from "react";
import { Cat } from "../components/Cat";
import { Squiggle } from "../components/Decor";
import { Field } from "../components/Field";
import { OrderSummary } from "../components/Order";
import { CreditCard } from "lucide-react";
import { ApiError, api } from "../lib/api";
import { useStore } from "../lib/store";
import { rememberOrder } from "../components/receipt/OrderReceipt";
import { canPayOnline, payErrorText, startOnlinePayment } from "../lib/payOrder";
import { translate as t } from "../lib/i18n";

export function TrackPage({ prefill: c }) {
  const [r, o] = useState(c ?? "");
  const [f, g] = useState("");
  const [m, b] = useState(null);
  const [S, y] = useState("");
  const [h, E] = useState(false);
  const { onlinePayment, demoPayment } = useStore();
  const [payBusy, setPayBusy] = useState(false);
  const [payError, setPayError] = useState("");
  const z = async (Q) => {
    Q.preventDefault();
    E(true);
    y("");
    try {
      b(
        await api("/api/orders/track", {
          method: "POST",
          json: {
            number: r.trim(),
            phone: f.trim(),
          },
        }),
      );
    } catch (Z) {
      b(null);
      y(Z instanceof ApiError ? Z.message : t("صار خطأ، جرّب مرة ثانية."));
    } finally {
      E(false);
    }
  };
  const canPay = m && canPayOnline(m, { onlinePayment, demoPayment });
  const payNow = async () => {
    setPayError("");
    setPayBusy(true);
    try {
      await startOnlinePayment(m, f.trim(), { onlinePayment, demoPayment });
    } catch (e) {
      setPayError(payErrorText(e));
      setPayBusy(false);
    }
  };
  return (
    <section className="wrap pt-10 max-w-[720px]">
      <div className="text-center">
        <h1 className="section-title !text-[36px]">{t("تتبع طلبك")}</h1>
        <Squiggle />
        <p className="lead mt-2 mb-0">
          {c ? t("رقم طلبك معبّى لك. اكتب الجوال اللي طلبت فيه وتابع.") : t("اكتب رقم الطلب والجوال اللي طلبت فيه.")}
        </p>
      </div>
      <form
        className="panel p-6 sm:p-8 mt-8 grid gap-5 sm:grid-cols-2"
        onSubmit={z}
        noValidate
      >
        <Field
          id="t-number"
          label={t("رقم الطلب")}
          dir="ltr"
          placeholder="SA-260101-1234"
          autoComplete="off"
          spellCheck={false}
          value={r}
          onChange={(Q) => o(Q.target.value)}
          required
        />
        <Field
          id="t-phone"
          label={t("رقم الجوال")}
          type="tel"
          dir="ltr"
          placeholder="05xxxxxxxx"
          autoComplete="off"
          inputMode="tel"
          value={f}
          onChange={(Q) => g(Q.target.value)}
          autoFocus={Boolean(c)}
          required
        />
        <div className="sm:col-span-2">
          <button className="btn" disabled={h}>
            {h ? t("جاري البحث…") : t("تابع الطلب")}
          </button>
        </div>
        {S && (
          <p
            role="alert"
            className="m-0 sm:col-span-2 font-bold text-[#b0354f]"
          >
            {S}
          </p>
        )}
      </form>
      {m && (
        <div className="mt-8">
          <OrderSummary order={m} />
          {m.paymentStatus === "paid" && (
            <div className="mt-5 text-center">
              <a
                href={`#/order/${encodeURIComponent(m.number)}`}
                className="btn btn-paper justify-center"
                onClick={() => rememberOrder(m.number, f.trim())}
              >
                {t("عرض الفاتورة وحفظها PDF")}
              </a>
            </div>
          )}
          {canPay && (
            <div className="panel mt-5 p-5 grid gap-3 text-center">
              <p className="m-0 font-bold text-[17px]">{t("وصلك الطلب؟ تقدر تدفع الحين بدل الكاش.")}</p>
              <p className="m-0 text-[14px] text-ink-soft">{t("مدى أو Apple Pay، والمبلغ نفس مبلغ طلبك.")}{!onlinePayment && t(" (تجريبي)")}</p>
              <button type="button" className="btn btn-pink justify-center" disabled={payBusy} onClick={payNow}>
                <CreditCard size={20} aria-hidden="true" /> {payBusy ? t("لحظة…") : t("ادفع الآن")}
              </button>
              {payError && (
                <p role="alert" className="m-0 font-bold text-[#b0354f]">
                  {payError}
                </p>
              )}
            </div>
          )}
        </div>
      )}
      {!m && !S && (
        <Cat awake={false} className="w-40 mx-auto mt-10 opacity-90" />
      )}
    </section>
  );
}
