// أرقام صحيحة بدون كسور، والكسور دايمًا خانتين (١٣١٫١٠ مو ١٣١٫١)
export const formatPrice = (c) => `${Number(c).toLocaleString("ar-SA", { minimumFractionDigits: Number.isInteger(Number(c)) ? 0 : 2, maximumFractionDigits: 2 })} ر.س`;

export const FREE_SHIPPING_MIN = 150;

export const SHIPPING_FEE = 25;

// طرق الدفع المفعّلة فعلًا (حسب التكاملات): الإلكتروني يظهر بس إذا ميسّر أو تابي شغّال
export function paymentMethods({ onlinePayment, tabby }) {
  return [
    ...(onlinePayment ? ["مدى", "Apple Pay", "STC Pay"] : []),
    ...(tabby ? ["تابي"] : []),
    "الدفع عند الاستلام (الرياض)",
  ];
}

