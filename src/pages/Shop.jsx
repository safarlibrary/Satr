import { oneCardPerGroup } from "../../shared/variants.js";
import { getLang, loc } from "../lib/i18n";
import { useEffect, useMemo, useState } from "react";
import { ChevronDown, Search } from "lucide-react";
import { SleepingCat } from "../components/Cat";
import { CatalogState } from "../components/CatalogState";
import { Squiggle } from "../components/Decor";
import { ProductCard } from "../components/ProductCard";
import { useStore } from "../lib/store";
import { useSeo } from "../lib/seo";
import { SHOP_SEO, SEO_EN, categorySeo } from "../../shared/seo";
import { translate as t } from "../lib/i18n";

export function ShopPage({ initialCategory: c }) {
  const { products: r, categories: o, catalog: f } = useStore();
  const [g, m] = useState(c);
  const shopSeo = useMemo(() => {
    const cat = o.find((x) => x.id === g);
    return cat ? categorySeo(cat, r.filter((x) => x.category === cat.id), getLang()) : getLang() === "en" ? SEO_EN.shop : SHOP_SEO;
  }, [g, o, r]);
  useSeo(shopSeo, { full: true });
  const [b, S] = useState("");
  // نرسم أول ٨ بطاقات فورًا والباقي بعد ما تستقر الصفحة، عشان أول عرض على الجوال يطلع أسرع
  const [limit, setLimit] = useState(8);
  useEffect(() => {
    const show = () => setLimit(Infinity);
    const t = window.setTimeout(() => ("requestIdleCallback" in window ? window.requestIdleCallback(show, { timeout: 1500 }) : show()), 400);
    window.addEventListener("scroll", show, { once: true, passive: true });
    return () => {
      window.clearTimeout(t);
      window.removeEventListener("scroll", show);
    };
  }, []);
  const [y, h] = useState("new");
  const E = useMemo(() => {
    const Q = b.trim();
    const Z = oneCardPerGroup(r.filter(
      (O) => (!g || O.category === g) && (!Q || O.name.includes(Q)),
    ));
    if (y === "low") {
      Z.sort((O, C) => O.price - C.price);
    }
    if (y === "high") {
      Z.sort((O, C) => C.price - O.price);
    }
    return Z;
  }, [r, g, b, y]);
  // الـ hooks لازم تكون قبل أي return عشان ترتيبها ما يتغيّر
  if (f.status !== "ready") {
    return <CatalogState catalog={f} />;
  }
  const z = () => {
    m(null);
    S("");
  };
  return (
    <section className="wrap pt-10">
      <div className="text-center">
        <h1 className="section-title !text-[36px]">{o.find((x) => x.id === g)?.name ?? t("المتجر")}</h1>
        <Squiggle />
        <p className="lead mt-2 mb-0">{t("كل أدوات المدرسة والمكتب في مكان واحد.")}</p>
      </div>
      <div className="mt-8 flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
        <div
          className="-mx-[18px] px-[18px] pb-2 overflow-x-auto lg:mx-0 lg:px-0 lg:pb-0"
          role="group"
          aria-label={t("الأقسام")}
        >
          <div className="flex gap-2.5 w-max">
            <button
              className="chip"
              aria-pressed={g === null}
              onClick={() => m(null)}
            >
              {t("الكل")}
            </button>
            {o.map((Q) => (
              <button
                key={Q.id}
                className="chip"
                aria-pressed={g === Q.id}
                onClick={() => m(Q.id)}
              >
                {Q.name}
              </button>
            ))}
          </div>
        </div>
        <div className="flex gap-3 items-center">
          <label className="relative flex-1 lg:w-72">
            <span className="sr-only">{t("ابحث في المتجر")}</span>
            <Search
              size={20}
              className="absolute right-4 top-1/2 -translate-y-1/2 text-ink-soft"
              aria-hidden="true"
            />
            <input
              className="field !pr-11"
              type="search"
              placeholder={t("ابحث: دفتر، مسطرة…")}
              value={b}
              onChange={(Q) => S(Q.target.value)}
            />
          </label>
          <label className="relative shrink-0">
            <span className="sr-only">{t("رتّب حسب")}</span>
            <select
              className="field !w-auto appearance-none !pl-10"
              value={y}
              onChange={(Q) => h(Q.target.value)}
            >
              <option value="new">{t("الأحدث")}</option>
              <option value="low">{t("الأرخص")}</option>
              <option value="high">{t("الأغلى")}</option>
            </select>
            <ChevronDown
              size={18}
              className="absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
              aria-hidden="true"
            />
          </label>
        </div>
      </div>
      <p className="mt-6 mb-4 text-ink-soft text-[15px]" aria-live="polite">
        {t("{n} منتج", { n: E.length.toLocaleString(loc()) })}
      </p>
      {E.length ? (
        <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-4 lg:gap-6">
          {E.slice(0, limit).map((Q, i) => (
            <ProductCard key={Q.id} product={Q} priority={i < 8} />
          ))}
        </div>
      ) : (
        <div className="text-center py-10">
          <SleepingCat className="w-32 mx-auto" />
          <p className="text-[22px] font-extrabold mt-4 mb-1">
            {t("ما لقينا «{q}» في هذا القسم", { q: b })}
          </p>
          <p className="lead m-0">{t("جرّب كلمة ثانية أو شوف كل الأقسام.")}</p>
          <button className="btn btn-pink mt-6" onClick={z}>
            {t("اعرض كل المنتجات")}
          </button>
        </div>
      )}
    </section>
  );
}
