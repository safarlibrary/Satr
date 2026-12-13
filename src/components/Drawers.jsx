import { colorName } from "../lib/i18n";
import { loc } from "../lib/i18n";
import { useEffect } from "react";
import { Trash2, X } from "lucide-react";
import { ProductArt } from "./Art";
import { Cat, SleepingCat } from "./Cat";
import { Squiggle } from "./Decor";
import { NAV_LINKS } from "./Header";
import { QtyStepper } from "./QtyStepper";
import { formatPrice } from "../lib/format";
import { useStore } from "../lib/store";
import { translate as t } from "../lib/i18n";

function useDrawer(c, r) {
  const { returnFocus: o } = useStore();
  useEffect(() => {
    if (!r) {
      return;
    }
    const f = (g) => g.key === "Escape" && c();
    document.addEventListener("keydown", f);
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", f);
      document.body.style.overflow = "";
      o();
    };
  }, [r, c, o]);
}

export function MenuDrawer({ route: c }) {
  const { panel: r, setPanel: o } = useStore();
  const f = () => o(null);
  useDrawer(f, r === "menu");
  if (r !== "menu") {
    return null;
  } else {
    return (
      <>
        <div className="drawer-backdrop" aria-hidden="true" onClick={f} />
        <div
          className="drawer drawer-right"
          role="dialog"
          aria-modal="true"
          aria-label={t("القائمة")}
        >
          <div className="flex items-center justify-between px-5 h-[68px] border-b-2 border-ink">
            <span className="text-[22px] font-extrabold">{t("القائمة")}</span>
            <button
              className="icon-btn !bg-pink"
              aria-label={t("إغلاق القائمة")}
              onClick={f}
              autoFocus
            >
              <X size={22} strokeWidth={2.4} />
            </button>
          </div>
          <nav className="flex flex-col gap-1 p-5">
            {NAV_LINKS.map((g) => {
              const m = g.active ? g.active(c) : g.href === `#${c}`;
              return (
                <a
                  key={g.href}
                  href={g.href}
                  onClick={f}
                  aria-current={m ? "page" : undefined}
                  className="flex items-center justify-between min-h-12 text-[18px] font-bold text-ink no-underline"
                >
                  {t(g.label)}
                  {m && (
                    <Squiggle
                      className="w-16 h-3"
                      color="var(--color-pink-deep)"
                    />
                  )}
                </a>
              );
            })}
          </nav>
          <Cat awake className="w-24 mx-auto mt-auto mb-10" />
        </div>
      </>
    );
  }
}

export function CartDrawer() {
  const {
    panel: c,
    setPanel: r,
    lines: o,
    subtotal: f,
    setQty: g,
    remove: m,
    shipping: { freeMin: FREE_SHIPPING_MIN },
  } = useStore();
  const b = () => r(null);
  useDrawer(b, c === "cart");
  if (c !== "cart") {
    return null;
  }
  const S = Math.max(0, FREE_SHIPPING_MIN - f);
  return (
    <>
      <div className="drawer-backdrop" aria-hidden="true" onClick={b} />
      <div
        className="drawer drawer-left"
        role="dialog"
        aria-modal="true"
        aria-label={t("السلة")}
      >
        <div className="flex items-center justify-between px-5 h-[68px] border-b-2 border-ink">
          <span className="text-[22px] font-extrabold">{t("سلتك")}</span>
          <button
            className="icon-btn !bg-pink"
            aria-label={t("إغلاق السلة")}
            onClick={b}
            autoFocus
          >
            <X size={22} strokeWidth={2.4} />
          </button>
        </div>
        {o.length === 0 ? (
          <div className="flex-1 grid place-content-center text-center gap-3 p-6">
            <SleepingCat className="w-28 mx-auto" />
            <p className="text-[20px] font-bold m-0">{t("السلة فاضية")}</p>
            <p className="lead m-0">{t("ابدأ من المتجر وضيف اللي تحتاجه للدراسة.")}</p>
            <a href="#/shop" className="btn mx-auto mt-2" onClick={b}>
              {t("تسوّق الآن")}
            </a>
          </div>
        ) : (
          <>
            <div className="px-5 py-3 border-b-2 border-dashed border-ink/20 text-[15px]">
              {S > 0 ? (
                <>
                  {t("باقي {amount} وتوصلك الطلبية مجانًا", { amount: formatPrice(S) })}
                </>
              ) : (
                <b>{t("التوصيل مجاني لطلبك 🎉")}</b>
              )}
              <div className="mt-2 h-3 rounded-full border-2 border-ink bg-card overflow-hidden">
                <div
                  className="h-full bg-mint border-l-2 border-ink"
                  style={{
                    width: `${Math.min(100, (f / FREE_SHIPPING_MIN) * 100)}%`,
                  }}
                />
              </div>
            </div>
            <ul className="flex-1 overflow-y-auto list-none m-0 p-5 flex flex-col gap-4">
              {o.map((y) => (
                <li
                  key={`${y.id}-${y.color ?? ""}`}
                  className="flex gap-3 items-center"
                >
                  <div
                    className="w-[72px] h-[72px] shrink-0 rounded-2xl border-2 border-ink grid place-items-center"
                    style={{
                      background: y.product.tint,
                    }}
                  >
                    <ProductArt product={y.product} color={colorName(y.color)} className="w-14 h-14" />
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className="m-0 font-bold leading-snug">
                      {y.product.name}
                    </p>
                    {y.color && (
                      <p className="m-0 text-[14px] text-ink-soft">
                        {t("اللون: ")}
                        {y.color}
                      </p>
                    )}
                    {y.note && (
                      <p className="m-0 text-[14px] text-ink-soft break-words">
                        {t("ملاحظة: ")}
                        {y.note}
                      </p>
                    )}
                    <p className="m-0 text-[15px]">
                      <b>{formatPrice(y.product.price * y.qty)}</b>
                      {y.qty > 1 && (
                        <span className="text-ink-soft">
                          {` (${y.qty.toLocaleString(loc())} × ${formatPrice(y.product.price)})`}
                        </span>
                      )}
                    </p>
                    <div className="flex items-center gap-2 mt-1">
                      <QtyStepper
                        value={y.qty}
                        onChange={(h) => g(y.id, h, y.color)}
                        label={y.product.name}
                        small
                      />
                      <button
                        className="grid place-items-center w-11 h-11 rounded-xl bg-transparent border-0 text-ink-soft"
                        aria-label={t("حذف {name}", { name: y.product.name })}
                        onClick={() => m(y.id, y.color)}
                      >
                        <Trash2 size={18} />
                      </button>
                    </div>
                  </div>
                </li>
              ))}
            </ul>
            <div className="p-5 border-t-2 border-ink bg-card">
              <div className="flex justify-between text-[18px] font-bold mb-3">
                <span>{t("المجموع")}</span>
                <span>{formatPrice(f)}</span>
              </div>
              <a href="#/checkout" className="btn btn-pink w-full" onClick={b}>
                {t("كمّل الطلب")}
              </a>
            </div>
          </>
        )}
      </div>
    </>
  );
}
