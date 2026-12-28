// المنتج اللي ينباع بالحبة وبالكرتون (خيار «الكمية») يطلع ببطاقة وحدة في القوائم:
// أول خيار موجود في القائمة، والباقي يختاره العميل داخل صفحة المنتج.
// الدفاتر (عدد الأوراق، المقاس) تبقى كل واحد ببطاقته، بطلب المالك.
export function oneCardPerGroup(list) {
  const ids = new Set(list.map((p) => p.id));
  return list.filter((p) => {
    const items = p.variants?.items;
    if (!items || items.length < 2 || p.variants.label !== "الكمية") return true;
    const lead = items.find((i) => ids.has(i.id));
    return !lead || lead.id === p.id;
  });
}
