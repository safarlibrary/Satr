import { colorName } from "../lib/i18n";
import { loc } from "../lib/i18n";
import { useRef, useState } from "react";
import { Check, Plus } from "lucide-react";
import { ProductGallery } from "./ProductGallery";
import { Stars } from "./Stars";
import { KnitFrame } from "./KnitFrame";
import { formatPrice } from "../lib/format";
import { linkTo } from "../lib/router";
import { useStore } from "../lib/store";
import { flyToCart } from "../lib/fly";
import { translate as t } from "../lib/i18n";

const BADGE_COLORS = {
  جديد: "var(--color-butter)",
  خصم: "var(--color-pink)",
  "الأكثر طلبًا": "var(--color-mint)",
};

export function ProductCard({ product: c, priority = false }) {
  const { add: r, ratings, vatRate } = useStore();
  const rating = ratings[c.id];
  const [o, f] = useState(false);
  const g = c.stock <= 0;
  const btn = useRef(null);
  const [pick, setPick] = useState(false);
  const colors = (c.colors ?? []).filter((x) => c.colorStock?.[x] === undefined || c.colorStock[x] > 0);
  const addNow = (color) => {
    r(c.id, 1, color);
    flyToCart(btn.current);
    setPick(false);
    f(true);
    window.setTimeout(() => f(false), 900);
  };
  // بدون ألوان: يضيف مباشرة (كل ضغطة تزيد واحد). مع ألوان: يطلع اختيار اللون فوق الزر ثم يضيف مباشرة
  const m = () => {
    if (g) return;
    if (c.colors?.length) return setPick((v) => !v);
    addNow();
  };
  return (
    <KnitFrame className="flex-1">
      <article className="!border-0 !shadow-none !bg-card !rounded-[13px] flex flex-col flex-1 min-h-0 overflow-hidden">
        <a
          href={linkTo(`/product/${c.id}`)}
          className="relative block aspect-square"
          style={{
            background: c.tint,
          }}
          aria-label={c.name}
          tabIndex={-1}
        >
          <ProductGallery product={c} priority={priority} small />
          {c.badge && (
            <span
              className="tag absolute top-3 right-3 max-w-[60%] !text-[13px] !whitespace-normal leading-snug text-center -rotate-3"
              style={{
                background: BADGE_COLORS[c.badgeKey ?? c.badge],
              }}
            >
              {c.badge}
            </span>
          )}
        </a>
        <div className="flex flex-col gap-1 p-3 pt-2.5 flex-1 min-w-0">
          <h2 className="m-0 text-[16px] font-bold leading-snug break-words">
            <a href={linkTo(`/product/${c.id}`)} className="text-ink no-underline">
              {c.name}
            </a>
          </h2>
          {rating && (
            <p className="m-0 flex items-center gap-1.5 text-[13px] text-ink-soft">
              <Stars value={rating.avg} size={13} />
              {`(${rating.count.toLocaleString(loc())})`}
            </p>
          )}
          {pick && (
            <div className="flex flex-wrap gap-1.5" role="group" aria-label={t("اختر اللون")}>
              {colors.map((x) => (
                <button key={x} type="button" className="chip !min-h-9 !px-3 !text-[14px]" onClick={() => addNow(x)}>
                  {colorName(x)}
                </button>
              ))}
            </div>
          )}
          <div className="mt-auto flex flex-wrap items-end justify-between gap-x-2 gap-y-1 pt-1">
            <p className="m-0 leading-tight">
              <span className="font-extrabold text-[17px] whitespace-nowrap">
                {formatPrice(c.price)}
              </span>
              {(c.perPiece || c.multiColor || (c.colorQty && c.category === "pens")) && <span className="text-[13px] text-ink-soft ms-1">{t("للحبة")}</span>}
              {vatRate > 0 && <span className="block text-[12px] text-ink-soft">{t("شامل الضريبة")}</span>}
              {c.oldPrice && (
                <s className="block text-[13px] text-ink-soft">
                  {formatPrice(c.oldPrice)}
                </s>
              )}
            </p>
            <button
              className={`icon-btn shrink-0 ${o ? "!bg-mint" : g ? "!bg-card opacity-60" : "!bg-butter"}`}
              aria-label={
                g
                  ? t("{name} خلص", { name: c.name })
                  : o
                    ? t("أُضيف {name} للسلة", { name: c.name })
                    : t("أضف {name} للسلة", { name: c.name })
              }
              disabled={g}
              ref={btn}
              onClick={m}
            >
              {o ? (
                <Check size={20} strokeWidth={2.8} />
              ) : (
                <Plus size={20} strokeWidth={2.8} />
              )}
            </button>
          </div>
        </div>
      </article>
    </KnitFrame>
  );
}
