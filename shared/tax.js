// ضريبة القيمة المضافة: الأسعار المخزّنة في قاعدة البيانات بدون ضريبة، والسعر المعروض للعميل = السعر × (١ + النسبة).
// يعني الضريبة شاملة في كل سعر ما تنضاف فوقه عند الدفع. النسبة من لوحة التحكم ← الإعدادات (٠ = بدون ضريبة، والأسعار تنعرض زي ما هي).
export const round2 = (n) => Math.round(Number(n) * 100) / 100;
const rateOf = (rate) => Number(rate) || 0;
// السعر المعروض (شامل الضريبة) من السعر المخزّن
export const grossPrice = (base, rate) => round2(Number(base) * (1 + rateOf(rate) / 100));
// جزء الضريبة داخل مبلغ شامل
export const includedVat = (gross, rate) => (rateOf(rate) > 0 ? round2(Number(gross) - Number(gross) / (1 + rateOf(rate) / 100)) : 0);
export const vatNote = (rate) => (rateOf(rate) > 0 ? `الأسعار شاملة ضريبة القيمة المضافة (${rateOf(rate).toLocaleString("ar-SA")}٪).` : "");
