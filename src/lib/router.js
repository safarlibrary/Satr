import { useEffect, useState } from "react";
import { getLang } from "./i18n.jsx";
import { STATIC_PREVIEW, isEnPrefixed, isRealPath, isShopPath, isToolsPath, stripEn, withEn } from "./langpath";

// التوجيه: صفحات المتجر على #/ مثل ما كانت، وأدوات الطالب والمنتجات لها روابط حقيقية عشان جوجل يفهرسها.
// النسخة الإنجليزية للصفحات المفهرسة تحت /en. في المعاينة بدون سيرفر كل شي يشتغل على #/.
const ROUTE_EVENT = "satr-route";

export { isToolsPath, isShopPath, isRealPath };

// المسار مع بادئة /en إذا اللغة إنجليزي
const localized = (path) => (!STATIC_PREVIEW && getLang() === "en" ? withEn(path) : path);

export function readRoute() {
  const { pathname, search, hash } = window.location;
  if (!STATIC_PREVIEW) {
    const raw = pathname.replace(/\/+$/, "") || "/";
    const p = stripEn(raw);
    if (isRealPath(p) || isEnPrefixed(raw)) return p + search;
    // صفحات المعلومات لها رابط حقيقي بالعربي (السيرفر يحقن عنوانها، وموجودة في خريطة الموقع)
    if (raw === "/returns" || raw === "/contact") return raw + search;
    // رابط قديم بصيغة #/product/... أو #/shop: نحوّله للرابط الحقيقي
    if (hash.startsWith("#/") && isShopPath(hash.slice(1).split("?")[0])) {
      window.history.replaceState(null, "", localized(hash.slice(1)));
      return hash.slice(1);
    }
  }
  return hash.startsWith("#/") ? hash.slice(1) : "/";
}

// رابط صفحة: روابط حقيقية للصفحات المفهرسة، و#/ لباقي المتجر
export function linkTo(path) {
  if (STATIC_PREVIEW) return `#${path}`;
  const bare = path.split("?")[0];
  if (isRealPath(bare)) return localized(path);
  if (bare === "/" && getLang() === "en") return "/en";
  return `#${path}`;
}

// انتقال برمجي (بدل window.location.hash)
export function navigate(path) {
  const bare = path.split("?")[0];
  const real = isRealPath(bare);
  if (STATIC_PREVIEW || (!real && window.location.pathname === "/")) {
    forward = true;
    window.location.hash = `#${path}`;
    return;
  }
  forward = true;
  window.history.pushState(null, "", real ? localized(path) : `/#${path}`);
  window.dispatchEvent(new Event(ROUTE_EVENT));
}

// مكان التمرير لكل صفحة: لما ترجع بسهم المتصفح ترجع لنفس المكان بدل ما تفتح من فوق
const SCROLL_KEY = "satr-scroll";
const here = () => window.location.pathname + window.location.search + window.location.hash;
let positions = {};
try {
  positions = JSON.parse(sessionStorage.getItem(SCROLL_KEY) || "{}") || {};
} catch {}
let saveTimer = 0;
function rememberScroll() {
  positions[here()] = Math.round(window.scrollY);
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => {
    try {
      const keys = Object.keys(positions);
      if (keys.length > 60) for (const k of keys.slice(0, keys.length - 60)) delete positions[k];
      sessionStorage.setItem(SCROLL_KEY, JSON.stringify(positions));
    } catch {}
  }, 250);
}
function restoreScroll(y) {
  let tries = 0;
  const step = () => {
    window.scrollTo({ top: y });
    // الصفحة ممكن ما اكتمل طولها (صور وبيانات تتحمّل)، نعيد المحاولة شوي
    if (Math.abs(window.scrollY - y) > 4 && tries++ < 30) setTimeout(step, 50);
  };
  step();
}
// forward: انتقال جديد (رابط أو navigate) فنفتح من فوق. غيره (سهم المتصفح) نرجّع المكان المحفوظ. keep: تبديل داخل نفس الصفحة بدون تحريك.
let forward = false;
let keep = false;

export function useRoute() {
  const [route, setRoute] = useState(readRoute);
  useEffect(() => {
    try {
      window.history.scrollRestoration = "manual";
    } catch {}
    const update = () => {
      setRoute(readRoute());
      if (keep) keep = false;
      else if (forward) window.scrollTo({ top: 0 });
      else if (positions[here()] > 0) restoreScroll(positions[here()]);
      else window.scrollTo({ top: 0 });
      forward = false;
    };
    let ticking = false;
    const onScroll = () => {
      if (ticking) return;
      ticking = true;
      requestAnimationFrame(() => {
        ticking = false;
        rememberScroll();
      });
    };
    window.addEventListener("scroll", onScroll, { passive: true });
    // أي ضغطة على رابط تعني انتقال جديد (مو رجوع)
    const markForward = (e) => {
      if (e.button === 0 && e.target.closest?.("a[href]")) forward = true;
    };
    document.addEventListener("click", markForward, true);
    window.addEventListener("hashchange", update);
    window.addEventListener("popstate", update);
    window.addEventListener(ROUTE_EVENT, update);
    // الضغط على أي رابط داخلي من صفحة أدوات إلى المتجر (أو العكس) ما يعيد تحميل الصفحة
    const onClick = (e) => {
      // تبديل خيار داخل نفس المنتج (٦٠/٨٠ ورقة): يبدّل الصفحة بدون ما يضيف خطوة في سجل الرجوع
      const rep = e.target.closest?.("a[data-replace]");
      if (rep && !e.defaultPrevented && e.button === 0 && !(e.metaKey || e.ctrlKey || e.shiftKey || e.altKey)) {
        e.preventDefault();
        forward = false;
        keep = true;
        const href = rep.getAttribute("href") ?? "";
        if (STATIC_PREVIEW) window.location.replace(href);
        else {
          window.history.replaceState(null, "", href);
          window.dispatchEvent(new Event(ROUTE_EVENT));
        }
        return;
      }
      if (STATIC_PREVIEW || e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      const a = e.target.closest?.("a[href]");
      if (!a || a.target === "_blank" || a.hasAttribute("download")) return;
      const href = a.getAttribute("href") ?? "";
      const en = getLang() === "en";
      let to = null;
      if (href.startsWith("#/")) {
        const target = href.slice(1);
        const bare = target.split("?")[0];
        if (isRealPath(bare)) to = localized(target);
        else if (bare === "/" && en) to = "/en";
        else if (window.location.pathname === "/") return;
        else to = `/${href}`;
      } else if (isEnPrefixed(href.split("?")[0]) || isRealPath(href.split("?")[0])) {
        // روابط حقيقية مكتوبة مباشرة: نضبط البادئة على لغة الواجهة
        to = isEnPrefixed(href) ? (en ? href : stripEn(href.split("?")[0]) + (href.includes("?") ? "?" + href.split("?")[1] : "")) : localized(href);
      } else return;
      e.preventDefault();
      window.history.pushState(null, "", to);
      window.dispatchEvent(new Event(ROUTE_EVENT));
    };
    document.addEventListener("click", onClick);
    return () => {
      window.removeEventListener("hashchange", update);
      window.removeEventListener("popstate", update);
      window.removeEventListener(ROUTE_EVENT, update);
      document.removeEventListener("click", onClick);
      document.removeEventListener("click", markForward, true);
      window.removeEventListener("scroll", onScroll);
    };
  }, []);
  return route;
}
