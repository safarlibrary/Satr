// لغة العميل في رسائل السيرفر: الواجهة ترسل X-Lang، والطلب يحفظ لغته وقت الإنشاء.
export const reqLang = (req) => (String(req.get?.("x-lang") ?? req.query?.lang ?? "").toLowerCase() === "en" ? "en" : "ar");
export const orderLang = (order) => (order?.lang === "en" ? "en" : "ar");
// اختيار النص حسب اللغة
export const L = (lang, ar, en) => (lang === "en" ? en : ar);
export const itemName = (item, lang) => (lang === "en" && item.nameEn ? item.nameEn : item.name);
export const locale = (lang) => (lang === "en" ? "en-US" : "ar-SA");
