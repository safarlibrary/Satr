import { colorName } from "../lib/i18n";
import { loc } from "../lib/i18n";
import { useEffect, useState } from "react";
import { rememberOrder } from "../components/receipt/OrderReceipt";
import { ProductArt } from "../components/Art";
import { SleepingCat } from "../components/Cat";
import { CatalogState } from "../components/CatalogState";
import { Squiggle } from "../components/Decor";
import { Field } from "../components/Field";
import { ApiError, api } from "../lib/api";
import { formatPrice } from "../lib/format";
import { track } from "../lib/tracking";
import { useStore } from "../lib/store";
import { isSaudiMobile } from "../lib/validate";
import { addClaim, useAccount } from "../lib/account";
import { DELIVERY, isRiyadh } from "../../shared/delivery";
import { includedVat, vatNote, round2 } from "../../shared/tax";
import { MapPicker } from "../components/MapPicker";
import { MAIN_CITIES, OTHER_SORTED } from "../../shared/cities";
import { translate as t } from "../lib/i18n";

function validateAddress(c) {
  const r = {};
  if (c.name.trim().length < 2) {
    r.name = t("اكتب اسمك");
  }
  if (!isSaudiMobile(c.phone)) {
    r.phone = t("رقم الجوال مو صحيح، اكتبه مثل 0536689919");
  }
  if (c.city.trim().length < 2) {
    r.city = t("اختر المدينة");
  }
  if (c.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(c.email.trim())) {
    r.email = t("البريد غير صحيح");
  }
  if (c.district.trim().length < 2) {
    r.district = t("اكتب الحي");
  }
  if (c.address.trim().length < 3) {
    r.address = t("اكتب الشارع ورقم المبنى");
  }
  return r;
}

const CHECKOUT_KEY = "satr-checkout-v1";
function readSavedCheckout() {
  try {
    const v = JSON.parse(localStorage.getItem(CHECKOUT_KEY) || "null");
    return v && typeof v === "object" ? v : {};
  } catch {
    return {};
  }
}
export function clearSavedCheckout() {
  try {
    localStorage.removeItem(CHECKOUT_KEY);
  } catch {}
}

export function CheckoutPage() {
  const {
    lines: c,
    subtotal: r,
    clear: o,
    catalog: f,
    onlinePayment: g,
    demoPayment,
    tabby,
    shipping: { fee: SHIPPING_FEE, freeMin: FREE_SHIPPING_MIN },
    vatRate,
    cartId,
    syncCartContact,
    markCheckoutOpen,
  } = useStore();
  const saved = readSavedCheckout();
  const [m, b] = useState({
    name: "",
    phone: "",
    email: "",
    city: "",
    district: "",
    address: "",
    ...(saved.m ?? {}),
  });
  const [S, y] = useState({});
  const [h, E] = useState(saved.h === "online" || saved.h === "tabby" ? saved.h : "cod");
  // خارج الرياض: شحن ودفع إلكتروني فقط (الدفع عند الاستلام داخل الرياض بس)
  const outside = Boolean(m.city) && !isRiyadh(m.city);
  useEffect(() => {
    if (outside && h === "cod") E(g || demoPayment ? "online" : tabby ? "tabby" : "cod");
  }, [outside]);
  const [z, Q] = useState(false);
  const [Z, O] = useState("");
  const [note, setNote] = useState(saved.note ?? "");
  const [location, setLocation] = useState(saved.location ?? null);
  // لو رجع من صفحة دفع ما اكتملت: نعلمه ونقوله إن بياناته محفوظة
  const [payFailed] = useState(() => {
    try {
      // نقرأ الوقت بدون ما نمسحه (الصفحة ممكن تنرسم مرتين)، ونعتبره صالح دقيقة
      return Date.now() - Number(sessionStorage.getItem("satr-pay-failed") || 0) < 60_000;
    } catch {
      return false;
    }
  });
  // نحفظ بيانات الطلب أول بأول عشان ما تضيع لو انقطع الدفع
  useEffect(() => {
    try {
      localStorage.setItem(CHECKOUT_KEY, JSON.stringify({ m, h, note, location }));
    } catch {}
  }, [m, h, note, location]);
  // العميل المسجّل: نعبّي اسمه وجواله وبريده تلقائيًا
  const account = useAccount();
  useEffect(() => {
    if (account.status !== "ready") return;
    const last = account.orders?.[0];
    b((K) => ({
      ...K,
      name: K.name || account.customer.name || last?.customer?.name || "",
      phone: K.phone || account.customer.phone,
      email: K.email || account.customer.email || "",
    }));
  }, [account.status]);
  // حدث "بدء الدفع" للتحليلات — مرة وحدة لما تنفتح الصفحة والسلة فيها منتجات
  const ready = f.status === "ready" && c.length > 0;
  useEffect(() => {
    if (ready) {
      markCheckoutOpen();
      track("begin_checkout", {
        value: r,
        items: c.map((l) => ({ id: l.id, name: l.product.nameAr ?? l.product.name, price: l.product.price, qty: l.qty, color: l.color })),
      });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready]);
  if (f.status !== "ready") {
    return <CatalogState catalog={f} />;
  }
  const C = r >= FREE_SHIPPING_MIN ? 0 : SHIPPING_FEE;
  // الأسعار شاملة الضريبة: الضريبة جزء من الإجمالي
  const vat = includedVat(r + C, vatRate);
  const grandTotal = round2(r + C);
  const w = (J) => (et) => {
    b((K) => ({
      ...K,
      [J]: et.target.value,
    }));
    y((K) => ({
      ...K,
      [J]: undefined,
    }));
  };
  if (c.length === 0) {
    return (
      <section className="wrap py-16 text-center">
        <SleepingCat className="w-32 mx-auto" />
        <h1 className="text-[30px] font-extrabold mt-4 mb-1">{t("السلة فاضية")}</h1>
        <p className="lead m-0">
          {t("أضف منتجات من المتجر وبعدها كمّل الطلب من هنا.")}
        </p>
        <a href="#/shop" className="btn mt-6">
          {t("تسوّق الآن")}
        </a>
      </section>
    );
  }
  const Y = async (J) => {
    J.preventDefault();
    const et = validateAddress(m);
    y(et);
    if (Object.keys(et).length) {
      O(t("في حقول ناقصة، راجعها تحت."));
      return;
    }
    O("");
    Q(true);
    try {
      if (h === "online" && demoPayment && !g) {
        // وضع تجريبي: ما ننشئ طلب، نحفظ ملخص السلة ونفتح صفحة الدفع التجريبية
        const lines = c.map((W) => ({ name: W.product.nameAr ?? W.product.name, color: W.color, qty: W.qty, price: W.product.price }));
        try {
          sessionStorage.setItem("satr-demo-pay", JSON.stringify({ lines, customer: { name: m.name, city: m.city }, shipping: C, vat, total: grandTotal, subtotal: r }));
        } catch {}
        window.location.hash = "#/demo-pay";
        return;
      }
      const K = await api("/api/orders", {
        method: "POST",
        json: {
          items: c.map((W) => ({
            id: W.id,
            qty: W.qty,
            color: W.color,
            note: W.note,
          })),
          customer: m,
          payment: h,
          note,
          location,
          cartId,
        },
      });
      rememberOrder(K.number, m.phone);
      addClaim(K.number, K.claimToken);
      if (K.paymentUrl) {
        // الدفع الإلكتروني: نبقي السلة لين يتأكد الدفع، عشان لو رجع العميل من صفحة الدفع ما تضيع
        try { localStorage.setItem("satr-clear-after", K.number); } catch {}
        window.location.href = K.paymentUrl;
        return;
      }
      clearSavedCheckout();
      o();
      window.location.hash = `#/order/${K.number}`;
    } catch (K) {
      O(K instanceof ApiError ? K.message : t("صار خطأ، جرّب مرة ثانية."));
      Q(false);
    }
  };
  return (
    <section className="wrap pt-10">
      <div className="text-center">
        <h1 className="section-title !text-[36px]">{t("إتمام الطلب")}</h1>
        <Squiggle />
      </div>
      {payFailed && (
        <p role="alert" className="panel mt-6 mb-0 p-4 font-bold text-center">
          {t("ما اكتمل الدفع، وما انسحب منك شي. بياناتك محفوظة، تأكد منها وجرّب الدفع من جديد.")}
        </p>
      )}
      <div className="mt-8 grid gap-8 lg:grid-cols-[1.4fr_1fr] lg:items-start">
        <form
          id="checkout-form"
          className="panel p-6 sm:p-8 grid gap-5"
          onSubmit={Y}
          noValidate
        >
          <h2 className="m-0 text-[22px] font-extrabold">{t("عنوان التوصيل")}</h2>
          <div className="grid gap-5 sm:grid-cols-2">
            <Field
              id="c-name"
              label={t("الاسم")}
              autoComplete="name"
              value={m.name}
              onChange={w("name")}
              onBlur={() => syncCartContact({ name: m.name, phone: m.phone })}
              error={S.name}
            />
            <Field
              id="c-phone"
              label={t("رقم الجوال")}
              type="tel"
              autoComplete="tel"
              placeholder="05xxxxxxxx"
              dir="ltr"
              value={m.phone}
              onChange={w("phone")}
              onBlur={() => syncCartContact({ name: m.name, phone: m.phone })}
              error={S.phone}
            />
            <Field
              id="c-email"
              label={t("البريد (اختياري، للفاتورة)")}
              type="email"
              autoComplete="email"
              dir="ltr"
              value={m.email}
              onChange={w("email")}
              error={S.email}
            />
            <div>
              <label className="label" htmlFor="c-city">
                {t("المدينة")}
              </label>
              <select
                id="c-city"
                className="field"
                autoComplete="address-level2"
                value={m.city}
                onChange={(e) => {
                  w("city")(e);
                  setLocation(null);
                }}
                aria-invalid={S.city ? true : undefined}
              >
                <option value="">{t("اختر المدينة")}</option>
                <optgroup label={t("المدن الرئيسية")}>
                  {MAIN_CITIES.map((city) => (
                    <option key={city} value={city}>
                      {t(city)}
                    </option>
                  ))}
                </optgroup>
                <optgroup label={t("كل المدن")}>
                  {OTHER_SORTED.map((city) => (
                    <option key={city} value={city}>
                      {t(city)}
                    </option>
                  ))}
                </optgroup>
              </select>
              {S.city && <p className="m-0 mt-1.5 text-[14px] font-bold text-[#b0354f]">{S.city}</p>}
              {m.city && <p className="m-0 mt-1.5 text-[14px] text-ink-soft">{t(outside ? DELIVERY.other : DELIVERY.riyadh)}</p>}
            </div>
          </div>
          {m.city && (
            <MapPicker
              key={m.city}
              city={m.city}
              value={location}
              onPick={(pick) => {
                setLocation({ lat: pick.lat, lng: pick.lng });
                b((K) => ({
                  ...K,
                  district: pick.district || K.district,
                  address: pick.street || K.address,
                }));
                y((K) => ({ ...K, district: undefined, address: undefined }));
              }}
            />
          )}
          <div className="grid gap-5 sm:grid-cols-2">
            <Field
              id="c-district"
              label={t("الحي")}
              autoComplete="address-level3"
              value={m.district}
              onChange={w("district")}
              error={S.district}
            />
            <Field
              id="c-address"
              label={t("الشارع ورقم المبنى")}
              autoComplete="street-address"
              value={m.address}
              onChange={w("address")}
              error={S.address}
            />
          </div>
          <div>
            <label className="label" htmlFor="c-note">
              {t("أضف ملاحظة (اختياري)")}
            </label>
            <textarea
              id="c-note"
              className="field min-h-24 resize-y leading-relaxed"
              placeholder={t("مثلًا: تغليف هدية، أو وقت مناسب للتوصيل…")}
              maxLength={500}
              value={note}
              onChange={(e) => setNote(e.target.value)}
            />
          </div>
          <fieldset className="border-0 p-0 m-0 mt-2">
            <legend className="m-0 mb-3 text-[22px] font-extrabold">
              {t("طريقة الدفع")}
            </legend>
            <div className="grid gap-3">
              <PaymentOption
                checked={h === "cod"}
                disabled={outside}
                onSelect={() => E("cod")}
                title={t("الدفع عند الاستلام")}
                note={outside ? t("متاح داخل الرياض فقط") : t("ادفع للمندوب نقداً أو بالبطاقة عند التوصيل")}
              />
              <PaymentOption
                checked={h === "online"}
                disabled={!g && !demoPayment}
                onSelect={() => E("online")}
                title={demoPayment && !g ? t("مدى، Apple Pay (تجريبي)") : t("مدى، Apple Pay، بطاقات")}
                note={
                  g
                    ? t("تنتقل لصفحة الدفع الآمنة وترجع للطلب")
                    : demoPayment
                      ? t("صفحة تجربة: تعبّي بيانات وهمية ويطلع لك فاتورة، بدون خصم")
                      : t("الدفع الإلكتروني غير مفعّل حالياً")
                }
              />
              {tabby && (
                <PaymentOption
                  checked={h === "tabby"}
                  onSelect={() => E("tabby")}
                  title={t("تابي — قسّمها على ٤ دفعات")}
                  note={t("بدون فوائد، تنتقل لصفحة تابي وترجع للطلب")}
                />
              )}
            </div>
          </fieldset>
          {Z && (
            <p
              role="alert"
              className="m-0 text-[15px] font-bold text-[#b0354f]"
            >
              {Z}
            </p>
          )}
        </form>
        <aside
          className="panel !bg-mint-soft p-6 lg:sticky lg:top-24"
          aria-label={t("ملخص الطلب")}
        >
          <h2 className="m-0 text-[22px] font-extrabold">{t("ملخص الطلب")}</h2>
          <ul className="list-none p-0 m-0 mt-4 grid gap-3">
            {c.map((J) => (
              <li
                key={`${J.id}-${J.color ?? ""}`}
                className="flex items-center gap-3"
              >
                <span
                  className="w-12 h-12 shrink-0 rounded-xl border-2 border-ink grid place-items-center"
                  style={{
                    background: J.product.tint,
                  }}
                >
                  <ProductArt product={J.product} color={colorName(J.color)} className="w-9 h-9" />
                </span>
                <span className="flex-1 text-[15px] font-bold leading-snug">
                  {J.product.name}
                  {J.color && (
                    <span className="block font-normal text-ink-soft">
                      {t("اللون: ")}
                      {J.color}
                    </span>
                  )}
                  {J.note && (
                    <span className="block font-normal text-ink-soft break-words">
                      {t("ملاحظة: ")}
                      {J.note}
                    </span>
                  )}
                  <span className="block font-normal text-ink-soft">
                    {"× "}
                    {J.qty.toLocaleString(loc())}
                  </span>
                </span>
                <span className="font-bold">
                  {formatPrice(J.qty * J.product.price)}
                </span>
              </li>
            ))}
          </ul>
          <dl className="m-0 mt-5 pt-4 border-t-2 border-dashed border-ink/30 grid grid-cols-2 gap-y-1.5 text-[16px]">
            <dt>{t("المنتجات")}</dt>
            <dd className="m-0 text-end">{formatPrice(r)}</dd>
            <dt>{t("التوصيل")}</dt>
            <dd className="m-0 text-end">{C ? formatPrice(C) : t("مجاني")}</dd>
            {m.city && <dd className="m-0 col-span-2 text-[14px] text-ink-soft">{t(outside ? DELIVERY.other : DELIVERY.riyadh)}</dd>}
            {vat > 0 && (
              <>
                <dt>{t("منها ضريبة القيمة المضافة ({r}٪)", { r: vatRate.toLocaleString(loc()) })}</dt>
                <dd className="m-0 text-end">{formatPrice(vat)}</dd>
              </>
            )}
            <dt className="font-extrabold text-[19px] pt-2">{t("الإجمالي")}</dt>
            <dd className="m-0 text-end font-extrabold text-[19px] pt-2">
              {formatPrice(grandTotal)}
            </dd>
          </dl>
          {vatNote(vatRate) && <p className="m-0 mt-2 text-[14px] text-ink-soft">{t("الأسعار شاملة ضريبة القيمة المضافة ({r}٪).", { r: Number(vatRate).toLocaleString(loc()) })}</p>}
          <button
            type="submit"
            form="checkout-form"
            className="btn btn-pink w-full mt-5"
            disabled={z}
          >
            {z ? t("جاري تأكيد الطلب…") : t("أكّد الطلب - {v0}", { v0: formatPrice(grandTotal) })}
          </button>
        </aside>
      </div>
    </section>
  );
}

function PaymentOption({
  checked: c,
  disabled: r,
  onSelect: o,
  title: f,
  note: g,
}) {
  return (
    <label
      className={`flex items-start gap-3 rounded-[18px] border-2 border-ink p-4 ${c ? "bg-mint" : "bg-card"} ${r ? "opacity-50" : "cursor-pointer"}`}
    >
      <input
        type="radio"
        name="payment"
        className="mt-1.5 w-5 h-5 accent-[var(--color-leaf)]"
        checked={c}
        disabled={r}
        onChange={o}
      />
      <span>
        <span className="block font-bold text-[17px]">{f}</span>
        <span className="block text-[14px] text-ink-soft">{g}</span>
      </span>
    </label>
  );
}
