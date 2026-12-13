import { useEffect, useState } from "react";
import { track } from "../lib/tracking";
import { Squiggle } from "../components/Decor";
import { OrderProgress } from "../components/Order";
import { api } from "../lib/api";
import { useStore } from "../lib/store";
import { OrderReceipt, rememberedPhone } from "../components/receipt/OrderReceipt";
import { translate as t } from "../lib/i18n";

// حدث "شراء" للتحليلات — مرة وحدة لكل طلب (حتى لو العميل حدّث الصفحة)
function purchased(order) {
  if (order.paymentMethod === "online" && order.paymentStatus !== "paid") return;
  const key = `satr-purchase-${order.number}`;
  try {
    if (sessionStorage.getItem(key)) return;
    sessionStorage.setItem(key, "1");
  } catch {}
  track("purchase", { value: order.total, orderNumber: order.number });
}

export function OrderPage({ number: c }) {
  const [r, o] = useState({
    status: "loading",
  });
  useEffect(() => {
    let f = true;
    api(`/api/orders/${encodeURIComponent(c)}`)
      .then(
        (g) => {
          if (!f) return;
          purchased(g);
          o({
            status: "ready",
            order: g,
          });
        },
      )
      .catch(
        (g) =>
          f &&
          o({
            status: "error",
            message: g.message,
          }),
      );
    return () => {
      f = false;
    };
  }, [c]);
  // الدفع يتأكد من إشعار يوصل السيرفر، وممكن يتأخر ثواني بعد رجوع العميل: نحدّث الحالة شوي
  const unpaidOnline = r.status === "ready" && r.order.paymentMethod === "online" && r.order.paymentStatus === "awaiting_payment";
  // رجع من طويق باي (بعد الدفع الناجح) وننتظر تأكيد الإشعار. اللي ما رجع منها ما دفع: ما نعرض له فاتورة.
  const pending = unpaidOnline && Boolean(r.order.paymentReturned);
  const notPaid = unpaidOnline && !r.order.paymentReturned;
  useEffect(() => {
    // الدفع ما اكتمل (انرفض أو انقطع): نرجّعه لصفحة تعبئة البيانات وبياناته محفوظة
    if (!notPaid) return;
    try {
      sessionStorage.setItem("satr-pay-failed", String(Date.now()));
    } catch {}
    window.location.hash = "#/checkout";
  }, [notPaid]);
  useEffect(() => {
    if (!pending) return;
    let tries = 0;
    const timer = setInterval(() => {
      tries += 1;
      api(`/api/orders/${encodeURIComponent(c)}`)
        .then((g) => {
          purchased(g);
          o({ status: "ready", order: g });
        })
        .catch(() => {});
      if (tries >= 20) clearInterval(timer);
    }, 4000);
    return () => clearInterval(timer);
  }, [pending, c]);
  // الطلب مدفوع وهذا نفس المتصفح اللي سوّاه: نجيب تفاصيله (بالجوال المحفوظ) ونعرض الفاتورة بالطابعة
  const paid = r.status === "ready" && r.order.paymentStatus === "paid";
  const [receipt, setReceipt] = useState(null);
  const { clear } = useStore();
  useEffect(() => {
    // نفضّي السلة فقط بعد ما يتأكد دفع نفس الطلب
    if (!paid) return;
    try {
      if (localStorage.getItem("satr-clear-after") === c) {
        localStorage.removeItem("satr-clear-after");
        localStorage.removeItem("satr-checkout-v1");
        clear();
      }
    } catch {}
  }, [paid, c]);
  useEffect(() => {
    // نعرض الفاتورة للطلب المدفوع، وللطلب الإلكتروني اللي ننتظر تأكيد دفعه (بختم «بانتظار تأكيد الدفع»)
    if (!paid && !pending) return;
    const phone = rememberedPhone(c);
    if (!phone) return;
    let alive = true;
    api("/api/orders/track", { method: "POST", json: { number: c, phone } })
      .then((full) => alive && setReceipt(full))
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [paid, pending, c]);
  if (receipt) return <OrderReceipt order={receipt} />;
  return (
    <section className="wrap pt-10 max-w-[640px]">
      {r.status === "loading" && (
        <p className="lead text-center">{t("جاري تحميل الطلب…")}</p>
      )}
      {r.status === "error" && (
        <div className="text-center">
          <h1 className="text-[26px] font-extrabold m-0">{r.message}</h1>
          <a href="#/track" className="btn mt-6">
            {t("تتبع طلب ثاني")}
          </a>
        </div>
      )}
      {r.status === "ready" && (
        <div className="grid gap-6">
          <div className="text-center">
            <h1 className="section-title !text-[32px]">{t("شكراً! استلمنا طلبك")}</h1>
            <Squiggle />
          </div>
          <div className="panel p-6 sm:p-8 grid gap-6">
            <p
              className="m-0 font-extrabold text-[22px] tracking-wide text-center"
              dir="ltr"
            >
              {r.order.number}
            </p>
            <OrderProgress status={r.order.status} />
            <p className="m-0 text-center text-[15px]">
              {r.order.paymentStatus === "awaiting_payment"
                ? t("لم نستلم الدفع بعد. إذا انقطعت أثناء الدفع، ارجع لصفحة الدفع من جديد.")
                : r.order.paymentMethod === "cod"
                  ? t("بندفع عند الاستلام، ما تحتاج تسوي شي الحين.")
                  : t("تم الدفع، شكراً لك.")}
            </p>
          </div>
          <div className="text-center">
            <a href={`#/track/${encodeURIComponent(r.order.number)}`} className="btn btn-paper">
              {t("تابع طلبك لاحقاً بالجوال")}
            </a>
          </div>
        </div>
      )}
    </section>
  );
}
