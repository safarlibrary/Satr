import { useEffect, useState } from "react";
import { BellRing } from "lucide-react";
import { ApiError, api } from "../lib/api";
import { useAccount } from "../lib/account";
import { isSaudiMobile } from "../lib/validate";
import { translate as t } from "../lib/i18n";

// «نبّهني إذا توفّر»: للمنتج اللي خلص، أو للألوان اللي خلصت
export function NotifyMe({ product, soldOut }) {
  const account = useAccount();
  const [phone, setPhone] = useState("");
  const [color, setColor] = useState(soldOut[0] ?? "");
  const [state, setState] = useState({ busy: false, done: false, error: "" });

  useEffect(() => {
    if (account.status === "ready" && !phone) setPhone(account.customer.phone);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [account.status]);

  const submit = async (e) => {
    e.preventDefault();
    if (!isSaudiMobile(phone)) return setState({ busy: false, done: false, error: t("رقم الجوال مو صحيح، اكتبه مثل 0536689919") });
    setState({ busy: true, done: false, error: "" });
    try {
      await api("/api/stock-alerts", { method: "POST", json: { productId: product.id, color: soldOut.length ? color : "", phone } });
      setState({ busy: false, done: true, error: "" });
    } catch (err) {
      setState({ busy: false, done: false, error: err instanceof ApiError ? err.message : t("صار خطأ، جرّب مرة ثانية.") });
    }
  };

  if (state.done) {
    return (
      <p className="mt-6 mb-0 panel !rounded-[18px] !shadow-none p-4 font-bold flex items-center gap-2" role="status">
        <BellRing size={20} className="text-leaf" aria-hidden="true" />
        {t("تم! بنرسل لك رسالة أول ما يتوفّر.")}
      </p>
    );
  }

  return (
    <form className="mt-6 panel !rounded-[18px] !shadow-none p-4 grid gap-3" onSubmit={submit} noValidate>
      <p className="m-0 font-extrabold flex items-center gap-2">
        <BellRing size={20} className="text-leaf" aria-hidden="true" />
        {soldOut.length ? t("خلص لون؟ نبّهك أول ما يرجع") : t("نبّهني إذا توفّر")}
      </p>
      {soldOut.length > 1 && (
        <div className="flex flex-wrap gap-2" role="group" aria-label={t("اللون")}>
          {soldOut.map((c) => (
            <button key={c} type="button" className="chip !min-h-10" aria-pressed={color === c} onClick={() => setColor(c)}>
              {colorName(c)}
            </button>
          ))}
        </div>
      )}
      {soldOut.length === 1 && <p className="m-0 text-[15px] text-ink-soft">{t("اللون: {c}", { c: colorName(soldOut[0]) })}</p>}
      <div className="flex gap-2">
        <label className="sr-only" htmlFor="notify-phone">
          {t("رقم الجوال")}
        </label>
        <input
          id="notify-phone"
          className="field !min-h-12"
          type="tel"
          dir="ltr"
          placeholder="05xxxxxxxx"
          value={phone}
          onChange={(e) => setPhone(e.target.value)}
        />
        <button className="btn btn-sm btn-butter shrink-0" disabled={state.busy}>
          {state.busy ? "…" : t("نبّهني")}
        </button>
      </div>
      {state.error && (
        <p role="alert" className="m-0 text-[14px] font-bold text-[#b0354f]">
          {state.error}
        </p>
      )}
    </form>
  );
}
