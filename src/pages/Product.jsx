import { useEffect, useState } from "react";
import { ArrowRight, Truck } from "lucide-react";
import { CatalogState } from "../components/CatalogState";
import { ProductCard } from "../components/ProductCard";
import { QtyStepper } from "../components/QtyStepper";
import { WavyFrame } from "../components/WavyFrame";
import { formatPrice } from "../lib/format";
import { useStore } from "../lib/store";
import { NotFoundPage } from "./NotFound";
import { ProductGallery } from "../components/ProductGallery";
import { resolveProductThumb } from "../lib/product-images";
import { Stars } from "../components/Stars";
import { NotifyMe } from "../components/ProductExtras";
import { track } from "../lib/tracking";

// متوسط لون الحافة اليسرى العلوية للصورة (الخلفية في صور المنتجات سادة)
function useEdgeColor(src) {
  const [color, setColor] = useState(null);
  useEffect(() => {
    if (!src) return setColor(null);
    let alive = true;
    const img = new Image();
    img.onload = () => {
      try {
        const cv = document.createElement("canvas");
        cv.width = cv.height = 48;
        const ctx = cv.getContext("2d", { willReadFrequently: true });
        ctx.drawImage(img, 0, 0, 48, 48);
        const d = ctx.getImageData(0, 0, 48, 48).data;
        let r = 0, g = 0, b = 0, n = 0;
        // الحواف الأربع، بكسل واحد من الطرف
        for (let i = 0; i < 48; i++) for (const [x, yy] of [[i, 0], [i, 47], [0, i], [47, i]]) {
          const k = (yy * 48 + x) * 4;
          r += d[k]; g += d[k + 1]; b += d[k + 2]; n++;
        }
        if (alive) setColor(`rgb(${Math.round(r / n)}, ${Math.round(g / n)}, ${Math.round(b / n)})`);
      } catch {
        if (alive) setColor(null);
      }
    };
    img.src = src;
    return () => {
      alive = false;
    };
  }, [src]);
  return color;
}

export function ProductPage({ id: c }) {
  const {
    products: r,
    categories: o,
    add: f,
    setPanel: g,
    catalog: m,
    shipping,
    ratings,
  } = useStore();
  const [b, S] = useState(1);
  const [y, h] = useState();
  const [note, setNote] = useState("");
  const viewed = m.status === "ready" ? r.find((w) => w.id === c) : undefined;
  // لون خلفية الصورة المعروضة يكمّل المساحة برا الإطار، فما يبان حد بين الصورة واللوحة
  const shownImage = viewed && ((y && viewed.colorImages?.[y]) || viewed.image);
  const edge = useEdgeColor(shownImage && /-cover\./.test(shownImage) ? resolveProductThumb(shownImage) : null);
  useEffect(() => {
    if (viewed) {
      track("view_item", {
        value: viewed.price,
        items: [{ id: viewed.id, name: viewed.name, price: viewed.price, qty: 1 }],
      });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [viewed?.id]);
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
  const Z = z.length > 0 && !Q;
  const O = o.find((w) => w.id === E.category);
  const C = r
    .filter((w) => w.category === E.category && w.id !== E.id)
    .slice(0, 4);
  return (
    <section className="wrap pt-6">
      <a
        href={`#/shop?c=${E.category}`}
        className="inline-flex items-center gap-1.5 text-ink font-bold no-underline min-h-11"
      >
        <ArrowRight size={18} />
        {O?.name}
      </a>
      <div className="mt-3 grid gap-8 lg:grid-cols-2 lg:gap-14 lg:items-start">
        <div
          className="panel !rounded-[28px] aspect-square relative overflow-hidden"
          style={{
            background: edge ?? E.tint,
            transition: "background-color .3s",
          }}
        >
          <WavyFrame />
          {/* الصورة داخل الإطار، فما يغطي المنتج ولا المقاس المكتوب تحت */}
          <div className="absolute inset-[9%] rounded-[18px] overflow-hidden">
            <ProductGallery product={E} color={Q} onColor={(w) => inStock(w) && h(w)} />
          </div>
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
              {`${ratings[E.id].avg.toLocaleString("ar-SA")} · ${ratings[E.id].count.toLocaleString("ar-SA")} تقييم`}
            </p>
          )}
          <p className="mt-2 mb-0 text-[26px] font-extrabold">
            {formatPrice(E.price * b)}
            {E.oldPrice && (
              <s className="text-[17px] text-ink-soft font-normal ms-3">
                {formatPrice(E.oldPrice * b)}
              </s>
            )}
          </p>
          {b > 1 && (
            <p className="mt-1 mb-0 text-[15px] text-ink-soft" aria-live="polite">
              {`${b.toLocaleString("ar-SA")} × ${formatPrice(E.price)} للحبة`}
            </p>
          )}
          <p className="lead mt-4 mb-0 max-w-[46ch]">{E.description}</p>
          {(E.brand || E.madeIn) && (
            <dl className="mt-4 mb-0 grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-[16px]">
              {E.brand && (
                <>
                  <dt className="text-ink-soft">الشركة</dt>
                  <dd className="m-0 font-bold">{E.brand}</dd>
                </>
              )}
              {E.madeIn && (
                <>
                  <dt className="text-ink-soft">بلد الصنع</dt>
                  <dd className="m-0 font-bold">{E.madeIn}</dd>
                </>
              )}
            </dl>
          )}
          {z.length > 0 && (
            <fieldset className="mt-6 border-0 p-0 m-0">
              <legend className="label">اختر اللون</legend>
              <div className="flex flex-wrap gap-2.5">
                {z.map((w) => (
                  <button
                    key={w}
                    type="button"
                    className="chip !min-h-11 disabled:opacity-50 disabled:cursor-not-allowed"
                    aria-pressed={Q === w}
                    disabled={!inStock(w)}
                    onClick={() => h(w)}
                  >
                    {w}
                    {!inStock(w) && " · خلص"}
                  </button>
                ))}
              </div>
            </fieldset>
          )}
          <ul className="mt-4 mb-0 p-0 list-none flex flex-wrap gap-2">
            {E.details.map((w) => (
              <li key={w} className="chip !min-h-9 !text-[14px] !shadow-none">
                {w}
              </li>
            ))}
          </ul>
          {E.category === "pens" && (
            <div className="mt-6">
              <label className="label" htmlFor="p-note">
                ملاحظة (اختياري)
              </label>
              <input
                id="p-note"
                className="field"
                maxLength={120}
                placeholder="مثلًا: أبي اللون الوردي"
                value={note}
                onChange={(w) => setNote(w.target.value)}
              />
            </div>
          )}
          <div className="mt-8 flex gap-3 items-center">
            <QtyStepper
              value={b}
              onChange={(w) => S(Math.max(1, w))}
              label={E.name}
            />
            <button
              className="btn btn-pink flex-1 lg:flex-none lg:px-12"
              disabled={Z || E.stock <= 0}
              onClick={() => {
                f(E.id, b, Q, E.category === "pens" ? note : undefined);
                setNote("");
                g("cart");
              }}
            >
              {E.stock <= 0
                ? "خلص من المخزون"
                : Z
                  ? "اختر اللون أولاً"
                  : "أضف للسلة"}
            </button>
          </div>
          {(E.stock <= 0 || z.some((w) => !inStock(w))) && (
            <NotifyMe product={E} soldOut={E.stock <= 0 ? [] : z.filter((w) => !inStock(w))} />
          )}
          <ul className="mt-8 p-0 list-none grid gap-3 text-[15px]">
            <li className="flex items-center gap-3">
              <Truck
                size={22}
                className="text-leaf shrink-0"
                aria-hidden="true"
              />
              الرياض: توصيل خلال ٢٤ ساعة (٤٨ كحد أقصى) واستلام عند الباب
              {shipping.fee > 0
                ? `، ومجاني فوق ${shipping.freeMin.toLocaleString("ar-SA")} ر.س.`
                : "، ومجاني لكل الطلبات."}
            </li>
          </ul>
        </div>
      </div>
      {C.length > 0 && (
        <div className="mt-16">
          <h2 className="text-[26px] font-extrabold m-0 mb-5">من نفس القسم</h2>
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
