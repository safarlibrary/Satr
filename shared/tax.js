// ضريبة القيمة المضافة: تنضاف عند الدفع على (المنتجات + التوصيل). النسبة من لوحة التحكم ← الإعدادات (٠ = بدون ضريبة).
export const round2 = (n) => Math.round(Number(n) * 100) / 100;
export const vatAmount = (taxable, rate) => round2((Number(taxable) * (Number(rate) || 0)) / 100);
export const vatNote = (rate) => (Number(rate) > 0 ? `الأسعار غير شاملة ضريبة القيمة المضافة (${Number(rate).toLocaleString("ar-SA")}٪)، وتنضاف عند الدفع.` : "");
