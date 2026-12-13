import { useState } from "react";
import { Squiggle } from "../components/Decor";
import { Field } from "../components/Field";
import { Cat } from "../components/Cat";
import { OrderProgress, PAYMENT_STATUS } from "../components/Order";
import { StarPicker, Stars } from "../components/Stars";
import { ApiError, api } from "../lib/api";
import { dropClaims, readClaims, saveCustomerToken, useAccount } from "../lib/account";
import { formatPrice } from "../lib/format";
import { linkTo } from "../lib/router";
import { isSaudiMobile } from "../lib/validate";
import { CreditCard } from "lucide-react";
import { useStore } from "../lib/store";
import { canPayOnline, payErrorText, startOnlinePayment } from "../lib/payOrder";
import { loc, translate as t, colorName, itemName } from "../lib/i18n";

const errorText = (e) => (e instanceof ApiError ? e.message : t("صار خطأ، جرّب مرة ثانية."));

export function AccountPage() {
  const account = useAccount();
  return (
    <section className="wrap pt-10 max-w-[760px]">
      <div className="text-center">
        <h1 className="section-title !text-[36px]">{t("حسابي")}</h1>
        <Squiggle />
      </div>
      {account.status === "loading" && <p className="lead text-center mt-8">{t("جاري التحميل…")}</p>}
      {account.status === "error" && <p className="lead text-center mt-8">{account.message}</p>}
      {account.status === "guest" && <Login />}
      {account.status === "ready" && <Dashboard account={account} />}
    </section>
  );
}

// تسجيل الدخول: الجوال + رقم سري (دخول أو حساب جديد)، وخيار ثانوي برمز SMS
export function Login({ intro } = {}) {
  const [mode, setMode] = useState("login"); // login | register | otp
  if (mode === "otp") return <OtpLogin intro={intro} onBack={() => setMode("login")} />;
  return <PasswordForm mode={mode} setMode={setMode} intro={intro} />;
}

function PasswordForm({ mode, setMode, intro }) {
  const { store } = useStore();
  const waNumber = String(store?.supportWhatsapp ?? "").replace(/\D/g, "").replace(/^05/, "9665");
  const register = mode === "register";
  const [form, setForm] = useState({ name: "", phone: "", password: "" });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [show, setShow] = useState(false);
  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }));

  const submit = async (e) => {
    e.preventDefault();
    if (register && form.name.trim().length < 2) return setError(t("اكتب اسمك"));
    if (!isSaudiMobile(form.phone)) return setError(t("رقم الجوال مو صحيح، اكتبه مثل 0536689919"));
    if (form.password.length < 6) return setError(t("الرمز السري لازم يكون ٦ خانات على الأقل"));
    setBusy(true);
    setError("");
    try {
      const r = await api(register ? "/api/auth/register" : "/api/auth/login", { method: "POST", json: { ...(register ? form : { phone: form.phone, password: form.password }), claims: readClaims() } });
      dropClaims(r.claimed);
      if (r.claimed?.length) {
        try { sessionStorage.setItem("satr-claimed", String(r.claimed.length)); } catch {}
      }
      saveCustomerToken(r.token);
    } catch (err) {
      setError(errorText(err));
      setBusy(false);
      // الرقم مسجّل من قبل: ننقله لتبويب الدخول وجواله مكتوب
      if (register && err?.status === 409) setMode("login");
    }
  };

  return (
    <div className="panel stitched !rounded-[28px] p-6 sm:p-8 mt-8 grid gap-5 sm:grid-cols-[1fr_auto] sm:items-center">
      <form className="relative grid gap-4" onSubmit={submit} noValidate>
        <div className="flex gap-2" role="group" aria-label={t("نوع الدخول")}>
          <button type="button" className="chip" aria-pressed={!register} onClick={() => { setMode("login"); setError(""); }}>
            {t("دخول")}
          </button>
          <button type="button" className="chip" aria-pressed={register} onClick={() => { setMode("register"); setError(""); }}>
            {t("حساب جديد")}
          </button>
        </div>
        <p className="m-0 text-[17px]">{intro ?? (register ? t("اكتب اسمك وجوالك واختر رمز سري، وتصير عندك حساب بدون رسائل.") : t("ادخل بجوالك ورمزك السري."))}</p>
        {register && <Field id="acc-name" label={t("الاسم")} autoComplete="name" value={form.name} onChange={set("name")} />}
        <Field id="acc-phone" label={t("رقم الجوال")} type="tel" dir="ltr" placeholder="05xxxxxxxx" autoComplete="tel" value={form.phone} onChange={set("phone")} />
        <Field id="acc-password" label={t("الرمز السري")} type={show ? "text" : "password"} dir="ltr" autoComplete={register ? "new-password" : "current-password"} placeholder={register ? t("٦ خانات على الأقل") : ""} value={form.password} onChange={set("password")} />
        <label className="flex items-center gap-2 text-[14px] cursor-pointer">
          <input type="checkbox" className="w-4 h-4 accent-[var(--color-leaf)]" checked={show} onChange={(e) => setShow(e.target.checked)} /> {t("أظهر الرمز السري")}
        </label>
        {error && (
          <p role="alert" className="m-0 font-bold text-[#b0354f]">
            {error}
          </p>
        )}
        <div className="flex flex-wrap items-center gap-3">
          <button className="btn" disabled={busy}>
            {busy ? t("لحظة…") : register ? t("سجّل حسابي") : t("دخول")}
          </button>
          {/* نسيان الرقم السري: يتواصل مع المتجر واتساب ونغيّره له من لوحة التحكم (بدون SMS) */}
          {waNumber ? (
            <a
              className="underline text-[14px]"
              href={`https://wa.me/${waNumber}?text=${encodeURIComponent(`هلا، نسيت الرقم السري لحسابي${form.phone ? ` (جوالي ${form.phone})` : ""}، ممكن تغيّرونه لي؟`)}`}
              target="_blank"
              rel="noopener noreferrer"
            >
              {t("نسيت الرقم السري؟ كلّمنا واتساب ونغيّره لك")}
            </a>
          ) : (
            <span className="text-[14px] text-ink-soft">{t("نسيت الرقم السري؟ تواصل معنا ونغيّره لك.")}</span>
          )}
        </div>
      </form>
      <Cat awake className="relative w-32 mx-auto hidden sm:block" />
    </div>
  );
}

// الدخول برمز يوصل SMS (يعرض كل طلبات الرقم لأن الجوال متحقَّق منه)
function OtpLogin({ intro, onBack }) {
  const [phone, setPhone] = useState("");
  const [code, setCode] = useState("");
  const [step, setStep] = useState("phone");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [devCode, setDevCode] = useState("");

  const requestCode = async (e) => {
    e?.preventDefault();
    if (!isSaudiMobile(phone)) return setError(t("رقم الجوال مو صحيح، اكتبه مثل 0536689919"));
    setBusy(true);
    setError("");
    try {
      const r = await api("/api/auth/otp", { method: "POST", json: { phone } });
      setDevCode(r.devCode ?? "");
      setStep("code");
    } catch (err) {
      setError(errorText(err));
    } finally {
      setBusy(false);
    }
  };

  const verify = async (e) => {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      const r = await api("/api/auth/verify", { method: "POST", json: { phone, code } });
      saveCustomerToken(r.token);
    } catch (err) {
      setError(errorText(err));
      setBusy(false);
    }
  };

  return (
    <div className="panel stitched !rounded-[28px] p-6 sm:p-8 mt-8 grid gap-5 sm:grid-cols-[1fr_auto] sm:items-center">
      <form className="relative grid gap-4" onSubmit={step === "phone" ? requestCode : verify} noValidate>
        <p className="m-0 text-[17px]">
          {step === "phone" ? intro ?? t("سجّل برقم جوالك، ونرسل لك رمز دخول برسالة نصية.") : t("أرسلنا رمز من ٤ أرقام إلى {phone}", { phone: phone })}
        </p>
        {step === "phone" ? (
          <Field id="acc-phone" label={t("رقم الجوال")} type="tel" dir="ltr" placeholder="05xxxxxxxx" autoComplete="tel" value={phone} onChange={(e) => setPhone(e.target.value)} />
        ) : (
          <Field
            id="acc-code"
            label={t("رمز الدخول")}
            inputMode="numeric"
            autoComplete="one-time-code"
            dir="ltr"
            maxLength={4}
            value={code}
            onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))}
            autoFocus
          />
        )}
        {devCode && step === "code" && <p className="m-0 text-[14px] text-ink-soft">{t("وضع التجربة (الرسائل مو مفعّلة): الرمز {code}", { code: devCode })}</p>}
        {error && (
          <p role="alert" className="m-0 font-bold text-[#b0354f]">
            {error}
          </p>
        )}
        <div className="flex flex-wrap gap-3">
          <button className="btn" disabled={busy}>
            {busy ? t("لحظة…") : step === "phone" ? t("أرسل الرمز") : t("دخول")}
          </button>
          {step === "code" && (
            <button type="button" className="btn btn-sm btn-paper" disabled={busy} onClick={() => { setStep("phone"); setCode(""); }}>
              {t("غيّر الرقم")}
            </button>
          )}
          <button type="button" className="btn btn-sm btn-paper" onClick={onBack}>
            {t("رجوع")}
          </button>
        </div>
      </form>
      <Cat awake className="relative w-32 mx-auto hidden sm:block" />
    </div>
  );
}

function Dashboard({ account }) {
  const { customer, orders, reviews, payments = [], invoices = [] } = account;
  const [form, setForm] = useState({ name: customer.name, email: customer.email });
  const [msg, setMsg] = useState({ ok: true, text: "" });
  // لو ربطنا طلبات الضيف بحسابه وقت التسجيل نقول له
  const [linked] = useState(() => {
    try {
      const n = Number(sessionStorage.getItem("satr-claimed") || 0);
      sessionStorage.removeItem("satr-claimed");
      return n;
    } catch {
      return 0;
    }
  });
  const save = async (e) => {
    e.preventDefault();
    try {
      await api("/api/me", { method: "PUT", json: form });
      setMsg({ ok: true, text: t("انحفظ ✓") });
      account.reload();
    } catch (err) {
      setMsg({ ok: false, text: errorText(err) });
    }
  };
  return (
    <div className="grid gap-8 mt-8">
      {linked > 0 && (
        <p role="status" className="panel m-0 p-4 font-bold">
          {t("ربطنا {what} من هذا الجهاز بحسابك ✓", { what: linked === 1 ? t("طلبك السابق") : t("{v0} طلبات سابقة", { v0: linked.toLocaleString(loc()) }) })}
        </p>
      )}
      <form className="panel p-6 grid gap-4 sm:grid-cols-2" onSubmit={save} noValidate>
        <div className="sm:col-span-2 flex flex-wrap items-center justify-between gap-2">
          <h2 className="m-0 text-[22px] font-extrabold">{t("هلا {name} 👋", { name: customer.name || "" })}</h2>
          <button type="button" className="btn btn-sm btn-paper" onClick={account.logout}>
            {t("تسجيل خروج")}
          </button>
        </div>
        <Field id="me-name" label={t("الاسم")} value={form.name} onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))} />
        <Field id="me-email" label={t("البريد (للفواتير)")} type="email" dir="ltr" value={form.email} onChange={(e) => setForm((f) => ({ ...f, email: e.target.value }))} />
        <p className="m-0 text-[15px] text-ink-soft sm:col-span-2" dir="auto">
          {t("الجوال:")} <span dir="ltr">{customer.phone}</span>
        </p>
        {msg.text && <p className={`m-0 font-bold sm:col-span-2 ${msg.ok ? "text-leaf" : "text-[#b0354f]"}`}>{msg.text}</p>}
        <div className="sm:col-span-2">
          <button className="btn btn-sm">{t("احفظ")}</button>
        </div>
      </form>

      {invoices.length > 0 && (
        <section aria-labelledby="my-invoices" className="grid gap-3">
          <h2 id="my-invoices" className="m-0 text-[24px] font-extrabold">
            {t("فواتير بانتظار الدفع")}
          </h2>
          {invoices.map((inv) => (
            <article key={inv.code} className="panel p-5 grid gap-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <b className="text-[18px]">{inv.title}</b>
                <b className="text-[18px]">{formatPrice(inv.total)}</b>
              </div>
              {inv.items?.length > 0 && (
                <ul className="list-none p-0 m-0 grid gap-1 text-[16px] text-ink-soft">
                  {inv.items.map((it, i) => (
                    <li key={i} className="flex justify-between gap-3">
                      <span>
                        {t(it.name)} × {it.qty.toLocaleString(loc())}
                      </span>
                      <span>{formatPrice(it.qty * it.price)}</span>
                    </li>
                  ))}
                </ul>
              )}
              {inv.needsDetails && <p className="m-0 text-[15px] font-bold">{t("قبل الدفع عبّ اسمك وموقع التوصيل.")}</p>}
              <a className="btn btn-sm btn-pink justify-self-start" href={`#/pay/${encodeURIComponent(inv.code)}`}>
                {inv.needsDetails ? t("عبّ بياناتك وادفع") : t("ادفع الفاتورة")}
              </a>
            </article>
          ))}
        </section>
      )}

      {payments.length > 0 && (
        <section aria-labelledby="my-payments" className="panel p-5 grid gap-3">
          <h2 id="my-payments" className="m-0 text-[20px] font-extrabold">
            {t("مدفوعات على رقمك")}
          </h2>
          <ul className="list-none p-0 m-0 grid gap-2">
            {payments.map((p, i) => (
              <li key={i} className="flex flex-wrap justify-between gap-2 text-[16px]">
                <span>{p.title}</span>
                <b>{formatPrice(p.total)}</b>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section aria-labelledby="my-orders">
        <h2 id="my-orders" className="m-0 mb-4 text-[24px] font-extrabold">
          {t("طلباتي")}
        </h2>
        {orders.length === 0 ? (
          <p className="lead m-0">
            {t("ما عندك طلبات لين الحين.")} <a href="#/shop">{t("ابدأ تسوّق")}</a>
          </p>
        ) : (
          <div className="grid gap-4">
            {orders.map((o) => (
              <MyOrder key={o.number} order={o} phone={customer.phone} reviews={reviews} onReviewed={account.reload} />
            ))}
          </div>
        )}
      </section>
    </div>
  );
}

function MyOrder({ order, phone, reviews, onReviewed }) {
  const [open, setOpen] = useState(null);
  const { onlinePayment, demoPayment } = useStore();
  const [pay, setPay] = useState({ busy: false, error: "" });
  const payNow = async () => {
    setPay({ busy: true, error: "" });
    try {
      await startOnlinePayment(order, phone, { onlinePayment, demoPayment });
    } catch (e) {
      setPay({ busy: false, error: payErrorText(e) });
    }
  };
  return (
    <article className="panel p-5 grid gap-4">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <p className="m-0 font-extrabold text-[18px]" dir="ltr">
          {order.number}
        </p>
        <p className="m-0 text-[14px] text-ink-soft">{new Date(order.createdAt).toLocaleDateString(loc(), { year: "numeric", month: "long", day: "numeric" })}</p>
      </div>
      <OrderProgress status={order.status} />
      <p className="m-0 text-[15px]">
        {t("الإجمالي")} <b>{formatPrice(order.total)}</b> · {t("الدفع:")} <b>{t(PAYMENT_STATUS[order.paymentStatus] ?? order.paymentStatus)}</b>
        {order.trackingNumber && (
          <>
            {t(" · الشحنة: ")}
            {order.trackingUrl ? (
              <a href={order.trackingUrl} target="_blank" rel="noopener noreferrer" className="font-bold text-leaf" dir="ltr">
                {order.trackingNumber}
              </a>
            ) : (
              <b dir="ltr">{order.trackingNumber}</b>
            )}
          </>
        )}
      </p>
      {canPayOnline(order, { onlinePayment, demoPayment }) && (
        <div className="grid gap-2 rounded-[18px] border-2 border-ink bg-mint-soft p-4">
          <p className="m-0 font-bold">{t("وصلك الطلب؟ تقدر تدفع الحين بدل الكاش (مدى أو Apple Pay)")}{!onlinePayment && t(" · تجريبي")}.</p>
          <button type="button" className="btn btn-sm btn-pink justify-center" disabled={pay.busy} onClick={payNow}>
            <CreditCard size={18} aria-hidden="true" /> {pay.busy ? t("لحظة…") : t("ادفع الآن {v0}", { v0: formatPrice(order.total) })}
          </button>
          {pay.error && (
            <p role="alert" className="m-0 font-bold text-[#b0354f]">
              {pay.error}
            </p>
          )}
        </div>
      )}
      <ul className="list-none p-0 m-0 grid gap-2 border-t-2 border-dashed border-ink/20 pt-3">
        {order.items.map((item) => {
          const key = `${item.id}-${item.color ?? ""}`;
          const review = reviews.find((r) => r.productId === item.id && r.orderNumber === order.number);
          return (
            <li key={key} className="grid gap-2">
              <div className="flex flex-wrap items-center justify-between gap-2 text-[15px]">
                <span>
                  <a href={linkTo(`/product/${item.id}`)} className="text-ink font-bold">
                    {itemName(item)}
                  </a>
                  {item.color && ` (${colorName(item.color)})`} × {item.qty.toLocaleString(loc())}
                  {item.note && <span className="block text-[14px] text-ink-soft break-words">{t("ملاحظة:")} {item.note}</span>}
                </span>
                {order.status === "delivered" &&
                  (review ? (
                    <button type="button" className="inline-flex items-center gap-1 bg-transparent border-0 text-[14px] text-ink-soft" onClick={() => setOpen(open === key ? null : key)}>
                      <Stars value={review.rating} /> {t("عدّل تقييمك")}
                    </button>
                  ) : (
                    <button type="button" className="btn btn-sm btn-butter !min-h-9" onClick={() => setOpen(open === key ? null : key)}>
                      {t("قيّم المنتج")}
                    </button>
                  ))}
              </div>
              {open === key && (
                <ReviewForm
                  order={order}
                  item={item}
                  review={review}
                  onDone={() => {
                    setOpen(null);
                    onReviewed();
                  }}
                />
              )}
            </li>
          );
        })}
      </ul>
    </article>
  );
}

function ReviewForm({ order, item, review, onDone }) {
  const [rating, setRating] = useState(review?.rating ?? 0);
  const [comment, setComment] = useState(review?.comment ?? "");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const submit = async (e) => {
    e.preventDefault();
    if (!rating) return setError(t("اختر عدد النجوم"));
    setBusy(true);
    try {
      await api("/api/reviews", { method: "POST", json: { orderNumber: order.number, productId: item.id, rating, comment } });
      onDone();
    } catch (err) {
      setError(errorText(err));
      setBusy(false);
    }
  };
  return (
    <form className="rounded-[18px] border-2 border-ink bg-mint-soft p-4 grid gap-3" onSubmit={submit} noValidate>
      <StarPicker value={rating} onChange={setRating} />
      <label className="sr-only" htmlFor={`rv-${item.id}`}>
        {t("تعليقك")}
      </label>
      <textarea
        id={`rv-${item.id}`}
        className="field min-h-20"
        placeholder={t("وش عجبك في المنتج؟ (اختياري)")}
        maxLength={600}
        value={comment}
        onChange={(e) => setComment(e.target.value)}
      />
      {error && (
        <p role="alert" className="m-0 font-bold text-[#b0354f]">
          {error}
        </p>
      )}
      <div>
        <button className="btn btn-sm" disabled={busy}>
          {busy ? t("جاري الإرسال…") : t("أرسل التقييم")}
        </button>
      </div>
    </form>
  );
}
