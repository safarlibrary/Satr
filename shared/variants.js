// المنتج اللي له أكثر من خيار (حبة/كرتون، ٦٠/٨٠ ورقة، المقاس) يطلع ببطاقة وحدة في القوائم:
// أول خيار موجود في القائمة، والباقي يختاره العميل داخل صفحة المنتج.
export function oneCardPerGroup(list) {
  const ids = new Set(list.map((p) => p.id));
  return list.filter((p) => {
    const items = p.variants?.items;
    if (!items || items.length < 2) return true;
    const lead = items.find((i) => ids.has(i.id));
    return !lead || lead.id === p.id;
  });
}
