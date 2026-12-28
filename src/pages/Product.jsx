import { oneCardPerGroup } from "../../shared/variants.js";
import { colorName, getLang } from "../lib/i18n";
import { loc } from "../lib/i18n";
import { useEffect, useMemo, useState } from "react";
import { ArrowRight } from "lucide-react";
import { CatalogState } from "../components/CatalogState";
import { ProductCard } from "../components/ProductCard";
import { QtyStepper } from "../components/QtyStepper";
import { WavyFrame } from "../components/WavyFrame";
import { formatPrice } from "../lib/format";
import { linkTo } from "../lib/router";
import { useStore } from "../lib/store";
import { NotFoundPage } from "./NotFound";
import { ProductGallery } from "../components/ProductGallery";
import { Stars } from "../components/Stars";
import { NotifyMe } from "../components/ProductExtras";
import { ProductReviews } from "../components/ProductReviews";
import { track } from "../lib/tracking";
import { useSeo } from "../lib/seo";
import { productSeo } from "../../shared/seo";
import { translate as t } from "../lib/i18n";

export function ProductPage({ id: c }) {
  const {
    products: r,
    categories: o,
    add: f,
    setPanel: g,
    catalog: m,
    ratings,
    store,
    vatRate,
  } = useStore();
  const [b, S] = useState(1);
  const [y, h] = useState();
  const [note, setNote] = useState("");
  const [picked, setPicked] = useState([]);
  const [qtys, setQtys] = useState({});
  const viewed = m.status === "ready" ? r.find((w) => w.id === c) : undefined;
  useEffect(() => {
    if (viewed) {
      track("view_item", {
        value: viewed.price,
        items: [{ id: viewed.id, name: viewed.name, price: viewed.price, qty: 1 }],
      });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [viewed?.id]);
  const seoMeta = useMemo(
    () => (viewed ? productSeo(viewed, o.find((w) => w.id === viewed.category), store?.storeName, getLang()) : null),
    [viewed, o, store?.storeName],
  );
  useSeo(seoMeta, { full: true });
  if (m.status !== "ready") {
    return <CatalogState catalog={m} />;
  }
  const E = r.find((w) => w.id === c);
  if (!E) {
    return <NotFoundPage />;
  }
  const z = E.colors ?? [];
  // الألوان اللي خلصت ما تنختار
  const inStock = (w) => E.colorStock?.[w] === undefined || E.colorStock[w] > 0;
  const Q = y && z.includes(y) && inStock(y) ? y : z.find(inStock);
  // كمية لكل لون (دفاتر وأقلام): كل لون له عدّاد، والسعر يتحدّث مع المجموع
  const cq = Boolean(E.colorQty) && z.length > 0;
  const multi = Boolean(E.multiColor) && z.length > 0 && !cq;
  const pickedNow = picked.filter((w) => z.includes(w) && inStock(w));
  const qtyLines = cq ? z.filter((w) => inStock(w) && (qtys[w] ?? 0) > 0).map((w) => [w, qtys[w]]) : [];
  const qtyTotal = qtyLines.reduce((n, [, q]) => n + q, 0);
  const Z = cq ? qtyTotal === 0 : multi ? pickedNow.length === 0 : z.length > 0 && !Q;
  const shownQty = cq ? Math.max(1, qtyTotal) : multi ? Math.max(1, pickedNow.length) : b;
  const setQty = (w, n) => setQtys((m) => ({ ...m, [w]: Math.max(0, Math.min(99, n)) }));
  const O = o.find((w) => w.id === E.category);
  const C = oneCardPerGroup(r)
    .filter((w) => w.category === E.category && w.id !== E.id && !E.variants?.items?.some((v) => v.id === w.id))
    .slice(0, 4);
  return (
    <section className="wrap pt-6">
      <a
        href={linkTo(`/shop/${E.category}`)}
        className="inline-flex items-center gap-1.5 text-ink font-bold no-underline min-h-11"
      >
        <ArrowRight size={18} />
        {O?.name}
      </a>
      <div className="mt-3 grid gap-8 lg:grid-cols-2 lg:gap-14 lg:items-start">
        <div
          className="panel !rounded-[28px] aspect-square relative overflow-hidden"
          style={{
            background: E.tint,
          }}
        >
          {/-cover\./.test(E.image ?? "") ? (
            // صور المنتجات الحقيقية تنعرض كاملة مثل ما انرفعت، بدون إطار فوقها
            <div className="absolute inset-0">
              <ProductGallery product={E} color={Q} onColor={(w) => inStock(w) && h(w)} />
            </div>
          ) : (
            <>
              <WavyFrame />
              <div className="absolute inset-[9%] rounded-[18px] overflow-hidden">
                <ProductGallery product={E} color={Q} onColor={(w) => inStock(w) && h(w)} />
              </div>
            </>
          )}
        </div>
        <div>
          {E.badge && (
            <span className="tag !bg-butter -rotate-3">{E.badge}</span>
          )}
          <h1 className="mt-4 mb-0 text-[32px] lg:text-[44px] font-extrabold leading-tight">
            {E.name}
          </h1>
          {ratings[E.id] && (
            <p className="mt-1 mb-0 inline-flex items-center gap-2 text-ink text-[15px]">
              <Stars value={ratings[E.id].avg} size={16} />
              {t("{v0} · {v1} تقييم", { v0: ratings[E.id].avg.toLocaleString(loc()), v1: ratings[E.id].count.toLocaleString(loc()) })}
            </p>
          )}
          <p className="mt-2 mb-0 text-[26px] font-extrabold">
            {formatPrice(E.price * shownQty)}
            {E.perPiece && !multi && !cq && b === 1 && (
              <span className="text-[17px] text-ink-soft font-normal ms-2">{t("للحبة")}</span>
            )}
            {vatRate > 0 && <span className="text-[14px] text-ink-soft font-normal ms-2">{t("شامل الضريبة")}</span>}
            {E.oldPrice && (
              <s className="text-[17px] text-ink-soft font-normal ms-3">
                {formatPrice(E.oldPrice * shownQty)}
              </s>
            )}
          </p>
          {multi && (
            <p className="mt-1 mb-0 text-[15px] text-ink-soft" aria-live="polite">
              {pickedNow.length > 0
                ? t(pickedNow.length > 2 && pickedNow.length < 11 ? "{n} ألوان × {p} للحبة" : "{n} لون × {p} للحبة", { n: pickedNow.length.toLocaleString(loc()), p: formatPrice(E.price) })
                : t("كل لون تختاره بـ {v0}", { v0: formatPrice(E.price) })}
            </p>
          )}
          {cq && (
            <p className={`mt-1 mb-0 text-[15px] text-ink-soft min-h-[24px] ${qtyTotal > 0 ? "" : "invisible"}`} aria-live="polite">
              {t("{v0} × {v1} للحبة", { v0: Math.max(1, qtyTotal).toLocaleString(loc()), v1: formatPrice(E.price) })}
            </p>
          )}
          {!multi && !cq && b > 1 && (
            <p className="mt-1 mb-0 text-[15px] text-ink-soft" aria-live="polite">
              {t("{v0} × {v1} للحبة", { v0: b.toLocaleString(loc()), v1: formatPrice(E.price) })}
            </p>
          )}
          {E.variants?.items?.length > 1 && (
            <nav className="mt-4" aria-label={E.variants.label}>
              <span className="label">{t(E.variants.label)}</span>
              <div className="flex flex-wrap gap-2.5">
                {E.variants.items.map((v) => (
                  <a
                    key={v.id}
                    href={linkTo(`/product/${v.id}`)}
                    data-replace
                    className="chip !min-h-11 no-underline"
                    aria-current={v.id === E.id ? "page" : undefined}
                    aria-pressed={v.id === E.id}
                  >
                    {t(v.label)}
                  </a>
                ))}
              </div>
            </nav>
          )}
          <p className="lead mt-4 mb-0 max-w-[46ch]">{E.description}</p>
          {(E.brand || E.madeIn) && (
            <dl className="mt-4 mb-0 grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-[16px]">
              {E.brand && (
                <>
                  <dt className="text-ink-soft">{t("الشركة")}</dt>
                  <dd className="m-0 font-bold">{E.brand}</dd>
                </>
              )}
              {E.madeIn && (
                <>
                  <dt className="text-ink-soft">{t("بلد الصنع")}</dt>
                  <dd className="m-0 font-bold">{E.madeIn}</dd>
                </>
              )}
            </dl>
          )}
          {cq && (
            <fieldset className="mt-6 border-0 p-0 m-0">
              <legend className="label">{t("اختر اللون والكمية")}</legend>
              <ul className="m-0 p-0 list-none grid gap-2.5">
                {z.map((w) => (
                  <li key={w} className="flex items-center justify-between gap-3">
                    <button
                      type="button"
                      className="chip !min-h-11 disabled:opacity-50 disabled:cursor-not-allowed"
                      aria-pressed={Q === w}
                      disabled={!inStock(w)}
                      onClick={() => h(w)}
                    >
                      {colorName(w)}
                      {!inStock(w) && t(" · خلص")}
                    </button>
                    {inStock(w) && (
                      <QtyStepper small value={qtys[w] ?? 0} onChange={(n) => { setQty(w, n); h(w); }} label={`${E.name} ${colorName(w)}`} />
                    )}
                  </li>
                ))}
              </ul>
              {E.colorSet && (
                <button
                  type="button"
                  className="chip !min-h-11 mt-3"
                  onClick={() => setQtys(Object.fromEntries(z.filter(inStock).map((w) => [w, 1])))}
                >
                  {t("الألوان كلها · حبة من كل لون")}
                </button>
              )}
            </fieldset>
          )}
          {!cq && z.length > 0 && (
            <fieldset className="mt-6 border-0 p-0 m-0">
              <legend className="label">{multi ? t("اختر الألوان (كل لون حبة)") : t("اختر اللون")}</legend>
              <div className="flex flex-wrap gap-2.5">
                {z.map((w) => (
                  <button
                    key={w}
                    type="button"
                    className="chip !min-h-11 disabled:opacity-50 disabled:cursor-not-allowed"
                    aria-pressed={multi ? pickedNow.includes(w) : Q === w}
                    disabled={!inStock(w)}
                    onClick={() => (multi ? setPicked((l) => (l.includes(w) ? l.filter((x) => x !== w) : [...l, w])) : h(w))}
                  >
                    {colorName(w)}
                    {!inStock(w) && t(" · خلص")}
                  </button>
                ))}
              </div>
            </fieldset>
          )}
          {/* أوصاف المنتج: صندوق منقّط بعنوان، مو بشكل زر عشان ما ينحسب خيار */}
          {E.details.length > 0 && (
            <div className="mt-6 rounded-[16px] border-2 border-dashed border-ink/35 px-4 py-2.5">
              <p className="m-0 text-[14px] font-bold">{t("وش فيه؟")}</p>
              <ul className="m-0 ps-5 text-[15px] leading-[1.9] text-ink-soft list-disc">
                {E.details.map((w) => (
                  <li key={w}>{w}</li>
                ))}
              </ul>
            </div>
          )}
          {E.category === "pens" && (
            <div className="mt-6">
              <label className="label" htmlFor="p-note">
                {E.perPiece && !multi ? t("اكتب اللون أو الشكل اللي تبيه") : t("ملاحظة (اختياري)")}
              </label>
              <input
                id="p-note"
                className="field"
                maxLength={120}
                placeholder={E.perPiece ? t("مثلًا: أبي الشكل الوردي") : t("مثلًا: أبي اللون الوردي")}
                value={note}
                onChange={(w) => setNote(w.target.value)}
              />
            </div>
          )}
          <div className="mt-8 flex gap-3 items-center">
            {!multi && !cq && <QtyStepper
              value={b}
              onChange={(w) => S(Math.max(1, w))}
              label={E.name}
            />}
            <button
              className="btn btn-pink flex-1 lg:flex-none lg:px-12"
              disabled={Z || E.stock <= 0}
              onClick={() => {
                if (cq) {
                  qtyLines.forEach(([w, q], i) => f(E.id, q, w, i === 0 && E.category === "pens" ? note : undefined));
                  setQtys({});
                } else if (multi) {
                  pickedNow.forEach((w, i) => f(E.id, 1, w, i === 0 && E.category === "pens" ? note : undefined));
                  setPicked([]);
                } else f(E.id, b, Q, E.category === "pens" ? note : undefined);
                setNote("");
                g("cart");
              }}
            >
              {E.stock <= 0
                ? t("خلص من المخزون")
                : Z
                  ? multi || cq ? t("اختر لون واحد على الأقل") : t("اختر اللون أولاً")
                  : t("أضف للسلة")}
            </button>
          </div>
          {(E.stock <= 0 || z.some((w) => !inStock(w))) && (
            <NotifyMe product={E} soldOut={E.stock <= 0 ? [] : z.filter((w) => !inStock(w))} />
          )}
        </div>
      </div>
      <ProductReviews productId={E.id} />
      {C.length > 0 && (
        <div className="mt-16">
          <h2 className="text-[26px] font-extrabold m-0 mb-5">{t("من نفس القسم")}</h2>
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 lg:gap-6">
            {C.map((w) => (
              <ProductCard key={w.id} product={w} />
            ))}
          </div>
        </div>
      )}
    </section>
  );
}
