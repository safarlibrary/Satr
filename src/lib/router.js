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
    window.location.hash = `#${path}`;
    return;
  }
  window.history.pushState(null, "", real ? localized(path) : `/#${path}`);
  window.dispatchEvent(new Event(ROUTE_EVENT));
}

export function useRoute() {
  const [route, setRoute] = useState(readRoute);
  useEffect(() => {
    const update = () => {
      setRoute(readRoute());
      window.scrollTo({ top: 0 });
    };
    window.addEventListener("hashchange", update);
    window.addEventListener("popstate", update);
    window.addEventListener(ROUTE_EVENT, update);
    // الضغط على أي رابط داخلي من صفحة أدوات إلى المتجر (أو العكس) ما يعيد تحميل الصفحة
    const onClick = (e) => {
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
    };
  }, []);
  return route;
}
