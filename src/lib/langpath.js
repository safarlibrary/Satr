// روابط النسخة الإنجليزية: الصفحات المفهرسة لها نسخة تحت /en (مثل /en/shop) عشان جوجل يفهرسها بلغتها.
// بقية المتجر (السلة، الدفع، الحساب...) يبقى على #/ واللغة تنحفظ في المتصفح.
export const STATIC_PREVIEW = import.meta.env.VITE_STATIC_PREVIEW === "1";

export const isToolsPath = (path) => path === "/tools" || path.startsWith("/tools/");
// صفحات المتجر اللي تحتاج رابط حقيقي عشان جوجل يفهرسها (المنتجات والأقسام)
export const isShopPath = (path) => path === "/print" || path === "/shop" || path.startsWith("/shop/") || path.startsWith("/product/");
export const isRealPath = (path) => isToolsPath(path) || isShopPath(path);

export const isEnPrefixed = (path) => path === "/en" || path.startsWith("/en/");
// يشيل بادئة /en من المسار: /en → / ، /en/shop → /shop
export const stripEn = (path) => (path === "/en" ? "/" : path.startsWith("/en/") ? path.slice(3) : path);
// يضيف بادئة /en
export const withEn = (path) => (path === "/" ? "/en" : `/en${path}`);
