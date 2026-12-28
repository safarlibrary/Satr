import { useEffect, useState } from "react";
import { api } from "../lib/api";
import { loc, translate as t } from "../lib/i18n";
import { Stars } from "./Stars";

const SOURCE = {
  site: "اشترى من الموقع",
  store: "اشترى من المحل",
  whatsapp: "وصلنا عبر واتساب",
  instagram: "وصلنا عبر انستقرام",
  snapchat: "وصلنا عبر سناب شات",
  tiktok: "وصلنا عبر تيك توك",
  x: "وصلنا عبر إكس",
  other: "وصلنا من العميل مباشرة",
};

// تقييمات المنتج: الاسم الأول والنجوم والتعليق، وتحت كل تقييم من وين وصلنا
export function ProductReviews({ productId }) {
  const [list, setList] = useState([]);
  const [all, setAll] = useState(false);
  useEffect(() => {
    let alive = true;
    setList([]);
    setAll(false);
    api(`/api/products/${encodeURIComponent(productId)}/reviews`)
      .then((r) => alive && Array.isArray(r) && setList(r))
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [productId]);
  if (!list.length) return null;
  const shown = all ? list : list.slice(0, 4);
  return (
    <section className="mt-14" aria-labelledby="reviews-title">
      <h2 id="reviews-title" className="text-[26px] font-extrabold m-0 mb-4">
        {t("آراء العملاء")}
      </h2>
      <ul className="list-none p-0 m-0 grid gap-3 sm:grid-cols-2">
        {shown.map((r, i) => (
          <li key={i} className="panel !rounded-[20px] p-4 grid gap-1.5 content-start">
            <div className="flex items-center justify-between gap-2">
              <b dir="auto">{r.name}</b>
              <Stars value={r.rating} />
            </div>
            {r.comment && (
              <p className="m-0 text-[15px] whitespace-pre-line break-words" dir="auto">
                {r.comment}
              </p>
            )}
            <p className="m-0 text-[13px] text-ink-soft">
              {t(SOURCE[r.source] ?? SOURCE.other)} · {new Date(r.createdAt).toLocaleDateString(loc(), { year: "numeric", month: "long" })}
            </p>
          </li>
        ))}
      </ul>
      {list.length > shown.length && (
        <button type="button" className="btn btn-paper btn-sm mt-4" onClick={() => setAll(true)}>
          {t("اعرض كل التقييمات ({n})", { n: list.length.toLocaleString(loc()) })}
        </button>
      )}
    </section>
  );
}
