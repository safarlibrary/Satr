import { useEffect, useState } from "react";
import { CheckCircle2, HandCoins, CreditCard } from "lucide-react";
import { Receipt } from "../components/receipt/Receipt";
import { ReceiptPrinter } from "../components/receipt/ReceiptPrinter";
import { SavePdfButton } from "../components/receipt/SavePdfButton";
import { ApiError, api } from "../lib/api";
import { vatNote } from "../../shared/tax";
import { useStore } from "../lib/store";
import { Field } from "../components/Field";
import { MapPicker } from "../components/MapPicker";
import { MAIN_CITIES, OTHER_SORTED } from "../../shared/cities";
import { formatPrice } from "../lib/format";
import { loc, translate as t } from "../lib/i18n";

const errorText = (e) => (e instanceof ApiError ? e.message : t("صار خطأ، جرّب مرة ثانية."));

// صفحة «ادفع طلبك» (رابط يرسله لك المتجر): الرابط السري يكفي بدون تسجيل دخول، والعميل يدفع بميسّر أو بعد الاستلام
export function PayPage({ code }) {
  return <Request code={code} />;
}

const STAMP = { open: "بانتظار الدفع", received: "بانتظار الدفع", paid: "مدفوع ✓", cancelled: "ملغي" };
const day = (iso) => new Date(iso || Date.now()).toLocaleDateString(loc(), { year: "numeric", month: "long", day: "numeric" });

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
        <p className="lead text-center mt-8">{t("جاري تحميل الطلب…")}</p>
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
        ...(r.name ? [{ label: t("العميل"), value: r.name }] : []),
        { label: t("التاريخ"), value: day(r.createdAt) },
        { label: t("الرقم"), value: ref, mono: true },
      ]}
      items={
        r.items?.length
          ? r.items.map((it, i) => ({
              name: t(it.name),
              sub: [`${it.qty.toLocaleString(loc())} × ${formatPrice(it.price)}`, i === 0 ? r.note : ""].filter(Boolean).join(" · "),
              price: formatPrice(it.qty * it.price),
            }))
          : [{ name: r.title, sub: r.note, price: formatPrice(r.amount) }]
      }
      rows={r.vat > 0 ? [{ label: t("المبلغ قبل الضريبة"), value: formatPrice(r.amount) }, { label: t("منها ضريبة القيمة المضافة"), value: formatPrice(r.vat) }] : []}
      total={formatPrice(r.total ?? r.amount)}
      stamp={t(STAMP[r.status] ?? STAMP.open)}
      stampTone={r.status === "cancelled" ? "warn" : "leaf"}
      note={!(r.vat > 0) ? vatNote(vatRate) : ""}
      code={ref}
    />
  );
  return (
    <ReceiptPrinter title={t("ادفع طلبك")} receipt={receipt}>
      <SavePdfButton name={`safarlibrary-${ref}`} className="btn btn-sm btn-butter justify-center" />
      {r.status === "paid" && (
        <div className="panel !bg-mint p-5 flex items-center gap-3 justify-center font-extrabold text-[18px]">
          <CheckCircle2 aria-hidden="true" /> {t("تم الدفع، شكرًا لك 💚")}
        </div>
      )}
      {r.status === "cancelled" && <p className="panel p-5 m-0 text-center font-bold">{t("هذا الطلب ملغي. تواصل معنا لو تحتاج مساعدة.")}</p>}

      {(r.status === "open" || r.status === "received") && (
        <DetailsForm key={r.delivery ? "saved" : "empty"} code={code} r={r} onSaved={load} />
      )}

      {r.needsDetails && (r.status === "open" || r.status === "received") ? null : <>
      {r.status === "open" && !r.mode && (
        <div className="grid gap-4">
          <button className="btn btn-pink justify-center" disabled={!r.onlineAvailable || busy !== ""} onClick={pay}>
            <CreditCard size={20} aria-hidden="true" /> {busy === "pay" ? t("لحظة…") : t("ادفع الآن بالبطاقة أو مدى")}
          </button>
          {!r.onlineAvailable && <p className="m-0 text-center text-[14px] text-ink-soft">{t("الدفع الإلكتروني غير متاح حاليًا، تواصل معنا.")}</p>}
          {r.allowAfter && (
            <button className="btn btn-butter justify-center" disabled={busy !== ""} onClick={() => act("after", "choose")}>
              <HandCoins size={20} aria-hidden="true" /> {t("استلام يد بيد، وأدفع بعد الاستلام")}
            </button>
          )}
        </div>
      )}

      {r.status === "open" && r.mode === "after" && (
        <div className="panel p-5 grid gap-3 text-center">
          <p className="m-0 font-bold text-[17px]">{t("تمام، تستلم طلبك أول وبعدها تدفع.")}</p>
          <p className="m-0 text-[15px] text-ink-soft">{t("لما يوصلك الطلب اضغط الزر، ويظهر لك الدفع.")}</p>
          <button className="btn justify-center" disabled={busy !== ""} onClick={() => act("received", "received")}>
            {busy === "received" ? t("لحظة…") : t("وصلني الطلب ✓")}
          </button>
        </div>
      )}

      {r.status === "received" && (
        <div className="grid gap-3">
          <p className="m-0 text-center font-bold">{t("استلمت طلبك، تقدر تدفع الحين:")}</p>
          <button className="btn btn-pink justify-center" disabled={!r.onlineAvailable || busy !== ""} onClick={pay}>
            <CreditCard size={20} aria-hidden="true" /> {busy === "pay" ? t("لحظة…") : t("ادفع الآن")}
          </button>
        </div>
      )}

      {r.status === "open" && r.mode === "now" && (
        <button className="btn btn-pink justify-center" disabled={busy !== ""} onClick={pay}>
          <CreditCard size={20} aria-hidden="true" /> {t("ادفع الآن")}
        </button>
      )}

      </>}

      {error && (
        <p role="alert" className="m-0 text-center font-bold text-[#b0354f]">
          {error}
        </p>
      )}
      <p className="m-0 text-center text-[14px] text-ink-soft">{t("الدفع عن طريق ميسّر (صفحة آمنة)، ما نشوف بيانات بطاقتك.")}</p>
    </ReceiptPrinter>
  );
}


// بيانات العميل وموقع التوصيل: لازم تتعبّى قبل الدفع. الجوال من الفاتورة نفسها وما يتغيّر
function DetailsForm({ code, r, onSaved }) {
  const saved = r.delivery;
  const [editing, setEditing] = useState(!saved);
  const [f, setF] = useState({ name: r.name ?? "", city: saved?.city ?? "", district: saved?.district ?? "", address: saved?.address ?? "", note: saved?.note ?? "" });
  const [location, setLocation] = useState(saved?.location ?? null);
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const set = (k) => (e) => setF((x) => ({ ...x, [k]: e.target.value }));

  const submit = async (e) => {
    e.preventDefault();
    setBusy(true);
    setErr("");
    try {
      await api(`/api/pay/${encodeURIComponent(code)}/details`, { method: "POST", json: { ...f, location } });
      setEditing(false);
      await onSaved();
    } catch (x) {
      setErr(errorText(x));
    } finally {
      setBusy(false);
    }
  };

  if (!editing && saved)
    return (
      <div className="panel p-5 grid gap-2">
        <b>{t("التوصيل إلى")}</b>
        <p className="m-0 text-[16px]">
          {r.name} · <span dir="ltr">{r.phone}</span>
          <br />
          {saved.city} · {saved.district} · {saved.address}
        </p>
        <button type="button" className="btn btn-sm btn-paper justify-self-start" onClick={() => setEditing(true)}>
          {t("تعديل")}
        </button>
      </div>
    );

  return (
    <form className="panel p-5 grid gap-4" onSubmit={submit} noValidate>
      <h2 className="m-0 text-[20px] font-extrabold">{t("بياناتك وموقع التوصيل")}</h2>
      <p className="m-0 text-[15px] text-ink-soft">{t("عبّها قبل الدفع عشان نوصّل طلبك.")}</p>
      <Field id="pd-name" label={t("الاسم")} autoComplete="name" value={f.name} onChange={set("name")} />
      <Field id="pd-phone" label={t("رقم الجوال")} dir="ltr" value={r.phone} readOnly onChange={() => {}} />
      <div>
        <label className="label" htmlFor="pd-city">
          {t("المدينة")}
        </label>
        <select
          id="pd-city"
          className="field"
          value={f.city}
          onChange={(e) => {
            set("city")(e);
            setLocation(null);
          }}
        >
          <option value="">{t("اختر المدينة")}</option>
          <optgroup label={t("المدن الرئيسية")}>
            {MAIN_CITIES.map((c) => (
              <option key={c} value={c}>
                {t(c)}
              </option>
            ))}
          </optgroup>
          <optgroup label={t("كل المدن")}>
            {OTHER_SORTED.map((c) => (
              <option key={c} value={c}>
                {t(c)}
              </option>
            ))}
          </optgroup>
        </select>
      </div>
      {f.city && (
        <MapPicker
          key={f.city}
          city={f.city}
          value={location}
          onPick={(pick) => {
            setLocation({ lat: pick.lat, lng: pick.lng });
            setF((x) => ({ ...x, district: pick.district || x.district, address: pick.street || x.address }));
          }}
        />
      )}
      <Field id="pd-district" label={t("الحي")} autoComplete="address-level3" value={f.district} onChange={set("district")} />
      <Field id="pd-address" label={t("الشارع ورقم المبنى")} autoComplete="street-address" value={f.address} onChange={set("address")} />
      <Field id="pd-note" label={t("ملاحظة للتوصيل (اختياري)")} value={f.note} onChange={set("note")} />
      {err && (
        <p role="alert" className="m-0 font-bold text-[#b0354f]">
          {err}
        </p>
      )}
      <button className="btn justify-center" disabled={busy}>
        {busy ? t("لحظة…") : t("احفظ البيانات")}
      </button>
    </form>
  );
}
