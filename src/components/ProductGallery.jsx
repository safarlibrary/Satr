import { colorName } from "../lib/i18n";
import { useEffect, useRef, useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { Art } from "./Art";
import { resolveProductImage, resolveProductThumb, resolveProductVideo } from "../lib/product-images";
import { translate as t } from "../lib/i18n";

// كل صور المنتج بالترتيب: الأساسية، صورة كل لون، وبعدها الصور الإضافية (زوايا ثانية)
export function galleryOf(product) {
  const seen = new Set();
  const list = [];
  const add = (name, color) => {
    if (!name || seen.has(name)) return;
    seen.add(name);
    list.push({ name, color });
  };
  const firstColor = (product.colors ?? []).find((c) => product.colorImages?.[c] === product.image);
  add(product.image, firstColor);
  for (const c of product.colors ?? []) add(product.colorImages?.[c], c);
  for (const extra of product.images ?? []) add(extra);
  return list;
}

// صورة المنتج مع فيديو يلف فوقها (يبدأ لما تظهر على الشاشة، ويقف لو الجهاز مفعّل تقليل الحركة)
function VideoLayer({ file }) {
  const box = useRef(null);
  const vid = useRef(null);
  const [on, setOn] = useState(false);
  const [ready, setReady] = useState(false);
  const url = resolveProductVideo(file);
  useEffect(() => {
    if (!url || typeof IntersectionObserver === "undefined") return;
    try {
      if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    } catch {}
    const io = new IntersectionObserver(([e]) => setOn(e.isIntersecting), { rootMargin: "150px" });
    io.observe(box.current);
    return () => io.disconnect();
  }, [url]);
  useEffect(() => {
    const v = vid.current;
    if (!v) return;
    if (on) v.play?.().catch(() => {});
    else v.pause?.();
  }, [on]);
  if (!url) return null;
  return (
    <div ref={box} className="absolute inset-0" aria-hidden="true">
      {on && (
        <video
          ref={vid}
          src={url}
          muted
          loop
          playsInline
          autoPlay
          preload="auto"
          disablePictureInPicture
          onPlaying={() => setReady(true)}
          className={`absolute inset-0 w-full h-full object-cover transition-opacity duration-300 ${ready ? "opacity-100" : "opacity-0"}`}
        />
      )}
    </div>
  );
}

function Slide({ product, name, priority = false, small = false }) {
  const src = small ? resolveProductThumb(name) : resolveProductImage(name);
  if (!src) return <Art kind={product.art} className="absolute inset-[17%] w-[66%] h-[66%]" />;
  const cover = /-cover\./.test(name);
  if (product.video && name === product.image) {
    return (
      <div className="absolute inset-0">
        <img src={src} alt="" loading={priority ? "eager" : "lazy"} decoding="async" width={small ? 480 : 1000} height={small ? 480 : 1000} draggable={false} className="block w-full h-full object-cover" />
        <VideoLayer file={product.video} />
      </div>
    );
  }
  return (
    <img
      src={src}
      alt=""
      loading={priority ? "eager" : "lazy"}
      fetchPriority={priority ? "high" : undefined}
      decoding="async"
      width={small ? 480 : 1000}
      height={small ? 480 : 1000}
      draggable={false}
      className={cover ? "block w-full h-full object-cover" : "block w-full h-full object-contain p-[12%]"}
    />
  );
}

// صور المنتج تتقلّب بالسحب بالإصبع (أو الأسهم في الكمبيوتر). ما تفتح المنتج إلا بالضغط.
export function ProductGallery({ product, color, onColor, rounded = "", priority = false, small = false }) {
  const slides = galleryOf(product);
  const track = useRef(null);
  const [index, setIndex] = useState(0);
  const fromScroll = useRef(false);
  const mounted = useRef(false);
  const jumping = useRef(null); // الصورة اللي نقلب لها بحركة ناعمة: الصور اللي نمر عليها بالطريق ما تغيّر اللون

  // لما يختار العميل لون (صفحة المنتج) نقلب لصورته، ولو الصورة طالعة من الشاشة نرجّعها قدامه عشان يشوف التصميم
  useEffect(() => {
    const first = !mounted.current;
    mounted.current = true;
    if (!color || fromScroll.current) {
      fromScroll.current = false;
      return;
    }
    const i = slides.findIndex((s) => s.color === color);
    if (i < 0) return;
    go(i, !first);
    const el = track.current;
    if (first || !el) return;
    const r = el.getBoundingClientRect();
    const seen = Math.min(r.bottom, window.innerHeight) - Math.max(r.top, 0);
    if (seen < r.height * 0.6) {
      let reduce = false;
      try { reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches; } catch {}
      el.scrollIntoView({ block: "nearest", behavior: reduce ? "auto" : "smooth" });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [color]);

  const go = (i, smooth = true) => {
    const el = track.current;
    if (!el) return;
    const n = Math.max(0, Math.min(slides.length - 1, i));
    // الاتجاه من اليمين لليسار: نستخدم موقع العنصر نفسه
    // نحرّك الشريط نفسه أفقيًا فقط (scrollIntoView كان يرفع الصفحة كلها لفوق)
    const child = el.children[n];
    if (smooth) {
      jumping.current = n;
      clearTimeout(go.t);
      go.t = setTimeout(() => (jumping.current = null), 900);
    }
    if (child) el.scrollBy({ left: child.getBoundingClientRect().left - el.getBoundingClientRect().left, behavior: smooth ? "smooth" : "auto" });
  };

  const onScroll = () => {
    const el = track.current;
    if (!el) return;
    const i = Math.round(Math.abs(el.scrollLeft) / el.clientWidth);
    if (jumping.current !== null) {
      if (i !== jumping.current) {
        if (i !== index) setIndex(i);
        return;
      }
      jumping.current = null;
    }
    if (i !== index) {
      setIndex(i);
      const c = slides[i]?.color;
      if (c && onColor && c !== color) {
        fromScroll.current = true;
        onColor(c);
      }
    }
  };

  if (slides.length <= 1) {
    return (
      <div className={`relative w-full h-full overflow-hidden ${rounded}`}>
        <Slide product={product} name={slides[0]?.name} priority={priority} small={small} />
      </div>
    );
  }

  const arrow = (dir) => (e) => {
    e.preventDefault();
    e.stopPropagation();
    go(index + dir);
  };

  return (
    <div className={`group relative w-full h-full overflow-hidden ${rounded}`}>
      <div
        ref={track}
        onScroll={onScroll}
        className="flex w-full h-full overflow-x-auto snap-x snap-mandatory [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
        aria-roledescription={t("معرض صور")}
      >
        {slides.map((s, i) => (
          <div key={s.name} className="relative shrink-0 w-full h-full snap-start" aria-label={s.color ? t("اللون {color}", { color: colorName(s.color) }) : t("صورة {v0}", { v0: i + 1 })}>
            <Slide product={product} name={s.name} small={small} priority={priority && i === 0} />
          </div>
        ))}
      </div>
      <div className="pointer-events-none absolute bottom-[3px] inset-x-0 flex justify-center gap-1.5" aria-hidden="true">
        {slides.map((s, i) => (
          <span
            key={s.name}
            className={`h-2 rounded-full border border-ink/60 transition-all ${i === index ? "w-5 bg-ink" : "w-2 bg-card/80"}`}
          />
        ))}
      </div>
      <button
        type="button"
        aria-label={t("الصورة السابقة")}
        onClick={arrow(-1)}
        className="hidden md:grid absolute top-1/2 right-2 -translate-y-1/2 w-9 h-9 place-items-center rounded-full bg-card border-2 border-ink opacity-0 group-hover:opacity-100 focus-visible:opacity-100 transition-opacity disabled:invisible"
        disabled={index === 0}
      >
        <ChevronRight size={18} />
      </button>
      <button
        type="button"
        aria-label={t("الصورة التالية")}
        onClick={arrow(1)}
        className="hidden md:grid absolute top-1/2 left-2 -translate-y-1/2 w-9 h-9 place-items-center rounded-full bg-card border-2 border-ink opacity-0 group-hover:opacity-100 focus-visible:opacity-100 transition-opacity disabled:invisible"
        disabled={index === slides.length - 1}
      >
        <ChevronLeft size={18} />
      </button>
    </div>
  );
}
