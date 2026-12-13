import { createContext, useContext, useEffect, useMemo, useState } from "react";
import { EN, SERVER_PATTERNS } from "../i18n/en";
import { CATEGORY_EN, COLOR_EN, PRODUCT_EN } from "../../shared/catalog-en.js";

// لغة الموقع للعميل: عربي (الافتراضي) أو إنجليزي. لوحة التحكم تبقى عربي دايمًا.
import { STATIC_PREVIEW, isEnPrefixed, isRealPath, stripEn, withEn } from "./langpath";

const KEY = "satr-lang";
let current = "ar";

// لغة الصفحات المفهرسة من الرابط: /en/... إنجليزي، و/shop أو /product/... عربي. غيرها من اللغة المحفوظة.
const pathLang = () => {
  if (STATIC_PREVIEW) return null;
  const p = window.location.pathname.replace(/\/+$/, "") || "/";
  if (isEnPrefixed(p)) return "en";
  return isRealPath(p) ? "ar" : null;
};
const read = () => {
  const fromPath = pathLang();
  try {
    if (fromPath) {
      localStorage.setItem(KEY, fromPath);
      return fromPath;
    }
    return localStorage.getItem(KEY) === "en" ? "en" : "ar";
  } catch {
    return fromPath ?? "ar";
  }
};

export const getLang = () => current;
export const loc = () => (current === "en" ? "en-US" : "ar-SA");

// ترجمة نص عربي: المفتاح هو النص العربي نفسه، و{x} تنبدل بالقيم
export function translate(ar, vars, lang = current) {
  let out = lang === "en" ? (EN[ar] ?? ar) : ar;
  // مفرد|جمع بالإنجليزي: "{n} page|{n} pages" حسب قيمة n
  if (lang === "en" && vars && vars.n !== undefined && out.includes("|")) {
    const [one, many] = out.split("|");
    out = Number(vars.n) === 1 ? one : many;
  }
  if (vars) for (const k of Object.keys(vars)) out = out.replaceAll(`{${k}}`, String(vars[k]));
  return out;
}

// رسائل السيرفر للعميل: نص ثابت من القاموس، أو نمط فيه أسماء وأرقام
export function translateServer(msg, lang = current) {
  if (lang !== "en") return msg;
  if (EN[msg]) return EN[msg];
  for (const [re, out] of SERVER_PATTERNS) {
    const m = String(msg).match(re);
    if (m) return out.replace(/\$(\d)/g, (_, i) => m[Number(i)] ?? "");
  }
  return msg;
}

const Ctx = createContext({ lang: "ar", setLang() {}, t: translate });

export function LangProvider({ children }) {
  const [pref, setPref] = useState(read);
  const [admin, setAdmin] = useState(() => /^#?\/?admin/.test(window.location.hash.replace(/^#/, "").replace(/^\//, "")) || window.location.pathname.startsWith("/admin"));
  useEffect(() => {
    const on = () => {
      const fromPath = pathLang();
      if (fromPath) setPref(fromPath);
      setAdmin(/^#?\/?admin/.test(window.location.hash.replace(/^#\/?/, "")) || window.location.pathname.startsWith("/admin"));
    };
    window.addEventListener("hashchange", on);
    window.addEventListener("popstate", on);
    return () => {
      window.removeEventListener("hashchange", on);
      window.removeEventListener("popstate", on);
    };
  }, []);
  const lang = admin ? "ar" : pref;
  current = lang;
  // الرئيسية وهو مفضّل الإنجليزي: ننقله لنسخة /en
  useEffect(() => {
    if (STATIC_PREVIEW || lang !== "en") return;
    const { pathname, search, hash } = window.location;
    const p = pathname.replace(/\/+$/, "") || "/";
    const homeOnly = p === "/" && (!hash || hash === "#" || hash === "#/");
    if (homeOnly) window.history.replaceState(null, "", withEn(p) + search);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => {
    document.documentElement.lang = lang;
    document.documentElement.dir = lang === "en" ? "ltr" : "rtl";
  }, [lang]);
  const value = useMemo(
    () => ({
      lang,
      setLang: (l) => {
        try {
          localStorage.setItem(KEY, l);
        } catch {}
        // الصفحات المفهرسة: نبدّل الرابط بين /xxx و /en/xxx بدون ما يتغير المحتوى
        if (!STATIC_PREVIEW) {
          const { pathname, search, hash } = window.location;
          const p = stripEn(pathname.replace(/\/+$/, "") || "/");
          const homeOnly = p === "/" && (!hash || hash === "#" || hash === "#/");
          if (isRealPath(p) || homeOnly || isEnPrefixed(pathname)) window.history.replaceState(null, "", (l === "en" ? withEn(p) : p) + search);
        }
        setPref(l);
      },
      t: (ar, vars) => translate(ar, vars, lang),
    }),
    [lang],
  );
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export const useLang = () => useContext(Ctx);

// أرقام: عربية بالعربي، لاتينية بالإنجليزي
export const fmtNum = (n, opts) => Number(n).toLocaleString(current === "en" ? "en-US" : "ar-SA", opts);

// اسم بند في طلب محفوظ: الطلبات تنحفظ بالعربي، والإنجليزي من nameEn أو من الترجمة الجاهزة
export function itemName(item, lang = current) {
  if (lang !== "en") return item.name;
  return item.nameEn || PRODUCT_EN[item.id]?.name || item.name;
}

// بيانات المنتج حسب اللغة: الإنجليزي من p.en (يتعدّل من لوحة التحكم)، وإذا ناقص من الترجمة الجاهزة، وإلا يبقى عربي
export function localProduct(p, lang = current) {
  if (!p || lang !== "en") return p;
  const e = { ...(PRODUCT_EN[p.id] ?? {}), ...Object.fromEntries(Object.entries(p.en ?? {}).filter(([, v]) => (Array.isArray(v) ? v.length : String(v ?? "").trim()))) };
  return {
    ...p,
    name: e.name || p.name,
    description: e.description || p.description,
    details: Array.isArray(e.details) && e.details.length ? e.details : (p.details ?? []).map((d) => EN[d] ?? d),
    badge: p.badge ? (EN[p.badge] ?? p.badge) : p.badge,
    badgeKey: p.badge,
  };
}
export const colorName = (c, lang = current) => (lang === "en" ? (COLOR_EN[c] ?? c) : c);
export const catName = (c, lang = current) => (lang === "en" ? (c?.en || CATEGORY_EN[c?.id] || c?.name) : c?.name);
