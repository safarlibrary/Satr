import { BrandMark } from "./Brand";
import { Menu, ShoppingBasket, UserRound } from "lucide-react";
import { useRef } from "react";
import { linkTo, navigate } from "../lib/router";
import { useStore } from "../lib/store";
import { translate as t, useLang } from "../lib/i18n";
import { fmtNum } from "../lib/i18n";

// زر اللغة: عربي ⇄ English
function LangButton() {
  const { lang, setLang } = useLang();
  return (
    <button
      type="button"
      className="btn btn-butter btn-sm !min-h-[44px] !px-2.5 sm:!px-4 !text-[13px] sm:!text-[16px]"
      lang={lang === "en" ? "ar" : "en"}
      onClick={() => setLang(lang === "en" ? "ar" : "en")}
    >
      {lang === "en" ? "عربي" : "English"}
    </button>
  );
}

export const NAV_LINKS = [
  {
    get href() {
      return linkTo("/");
    },
    label: "الرئيسية",
  },
  {
    get href() {
      return linkTo("/shop");
    },
    label: "المتجر",
    active: (route) => route === "/shop" || route.startsWith("/shop/") || route.startsWith("/product/"),
  },
  {
    href: "#/school-list",
    label: "قائمة المدرسة",
  },
  {
    get href() {
      return linkTo("/print");
    },
    label: "نسخ وطباعة",
    active: (route) => route === "/print",
  },
  {
    get href() {
      return linkTo("/tools");
    },
    label: "أدوات الطالب",
    active: (route) => route === "/tools" || route.startsWith("/tools/"),
  },
  {
    href: "#/track",
    label: "تتبع طلبك",
  },
];
// لوحة التحكم ما تظهر للزوار: افتحها من #/admin

// مدخل لوحة التحكم المخفي: ٥ ضغطات ورا بعض على الشعار خلال ٣ ثواني (الضغطة الوحدة تروح للرئيسية عادي)
function Logo() {
  const taps = useRef([]);
  const onClick = (e) => {
    const now = Date.now();
    taps.current = [...taps.current.filter((x) => now - x < 3000), now];
    if (taps.current.length >= 5) {
      taps.current = [];
      e.preventDefault();
      navigate("/admin");
    }
  };
  return (
    <a href={linkTo("/")} onClick={onClick} className="flex items-center no-underline" aria-label={t("سفر — الرئيسية")}>
      <BrandMark />
    </a>
  );
}

export function Header({ route: c }) {
  const { count: r, setPanel: o } = useStore();
  return (
    <header className="sticky top-0 z-50 bg-paper border-b-2 border-ink">
      <div className="wrap flex items-center justify-between h-[66px] gap-3">
        <div className="flex items-center gap-2 sm:gap-3">
          <button
            className="icon-btn lg:hidden"
            aria-label={t("فتح القائمة")}
            onClick={() => o("menu")}
          >
            <Menu size={22} strokeWidth={2.4} />
          </button>
          <Logo />
        </div>
        <nav className="hidden lg:flex items-center gap-1" aria-label={t("الأقسام")}>
          {NAV_LINKS.map((f) => {
            const g = f.active ? f.active(c) : f.href === `#${c}` || (f.href === "#/" && c === "/");
            return (
              <a
                key={f.href}
                href={f.href}
                aria-current={g ? "page" : undefined}
                className={`px-4 py-1.5 rounded-full font-bold text-[17px] no-underline text-ink border-2 ${g ? "bg-mint border-ink" : "border-transparent hover:bg-mint-soft"}`}
              >
                {t(f.label)}
              </a>
            );
          })}
        </nav>
        <div className="flex items-center gap-2 sm:gap-3">
          <LangButton />
          <a href="#/account" className="icon-btn !bg-butter text-ink" aria-label={t("حسابي")}>
            <UserRound size={22} strokeWidth={2.4} />
          </a>
          <button
            className="icon-btn !bg-mint"
            data-cart-btn
            aria-label={t("السلة، {n} منتجات", { n: r })}
            onClick={() => o("cart")}
          >
            <ShoppingBasket size={22} strokeWidth={2.4} />
            {r > 0 && (
              <span className="absolute -top-2 -left-2 min-w-6 h-6 px-1 grid place-items-center rounded-full bg-pink-deep border-2 border-ink text-[13px] font-bold leading-none">
                {fmtNum(r)}
              </span>
            )}
          </button>
        </div>
      </div>
    </header>
  );
}
