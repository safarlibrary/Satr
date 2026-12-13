import { getLang, translate as t } from "./i18n.jsx";

// أرقام صحيحة بدون كسور، والكسور دايمًا خانتين (١٣١٫١٠ مو ١٣١٫١)
export const formatPrice = (c) => {
  const en = getLang() === "en";
  const n = Number(c).toLocaleString(en ? "en-US" : "ar-SA", { minimumFractionDigits: Number.isInteger(Number(c)) ? 0 : 2, maximumFractionDigits: 2 });
  return en ? `${n} SAR` : `${n} ر.س`;
};

export const FREE_SHIPPING_MIN = 150;

export const SHIPPING_FEE = 25;

// طرق الدفع المفعّلة فعلًا (حسب التكاملات): الإلكتروني يظهر بس إذا ميسّر أو تابي شغّال
export function paymentMethods({ onlinePayment, tabby }) {
  return [
    ...(onlinePayment ? [t("مدى"), "Apple Pay", t("بطاقات")] : []),
    ...(tabby ? [t("تابي")] : []),
    t("الدفع عند الاستلام (الرياض)"),
  ];
}

