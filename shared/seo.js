// عناوين ووصف صفحات المتجر لجوجل (يستخدمها السيرفر قبل إرسال الصفحة، والواجهة عند التنقل).
// الكلمات المفتاحية تنكتب داخل العنوان والوصف لأن جوجل يتجاهل وسم keywords.

// الاسم اللي يظهر فوق نتيجة جوجل (من بيانات WebSite في الرئيسية)
export const SITE_NAME = "قرطاسية سفر";
export const SITE_ALT_NAMES = ["Safarlibrary", "Safar Library", "سفر", "مكتبة سفر"];

export const HOME_SEO = {
  title: "سفر | مكتبة وقرطاسية أونلاين: شنط مدرسية، أقلام، دفاتر وأدوات PDF مجانية",
  description:
    "سفر متجر قرطاسية ومكتبة أونلاين: شنط ظهر وشنط كتف، أقلام جل وهايلايتر، دفاتر، ملاحظات لاصقة وتقاويم، مع خدمة نسخ وطباعة وتجليد. وأدوات مجانية للطالب: ضغط ودمج PDF، تحويل Word إلى PDF، وتحويل الصور إلى SVG.",
};

export const PRINT_SEO = {
  title: "نسخ وطباعة وتجليد أونلاين مع التوصيل داخل الرياض | سفر",
  description:
    "اطلب طباعة ونسخ وتجليد ملفاتك وبحوثك وكتبك من سفر: أبيض وأسود أو ألوان، A4 وA3 وA5، وجه أو وجهين، تجليد سلك أو حراري وتغليف. أرسل الملف على الواتساب ونرد عليك بالسعر، والتوصيل داخل الرياض.",
};

export const SHOP_SEO = {
  title: "تسوّق القرطاسية والأدوات المدرسية أونلاين: شنط وأقلام ودفاتر | سفر",
  description: "كل منتجات سفر في مكان واحد: شنط ظهر مدرسية، شنط كتف، أقلام جل وهايلايتر، دفاتر، ملاحظات لاصقة وفواصل وتقاويم مكتب.",
};

// كلمات يبحث عنها الناس لكل قسم (تدخل في العنوان والوصف بشكل طبيعي)
const CATEGORY_SEO = {
  notebooks: {
    title: "دفاتر مدرسية وجامعية وملاحظات",
    lead: "دفاتر سلك وخطوط وشبكة ودفاتر ملاحظات للمدرسة والجامعة",
  },
  pens: {
    title: "أقلام جل وهايلايتر وأقلام ملونة",
    lead: "أقلام جل بألوان وأشكال لطيفة، أقلام ١٠ ألوان، وهايلايتر باستيل",
  },
  sticky: {
    title: "ورق لاصق وملاحظات وفواصل",
    lead: "ملاحظات لاصقة، علب سحب، فواصل وأعلام للمذاكرة وتنظيم الكتب",
  },
  bags: {
    title: "شنط ظهر مدرسية للطلاب والطالبات",
    lead: "شنط ظهر مدرسية بألوان وتصاميم متنوعة تناسب الابتدائي والمتوسط والثانوي والجامعة",
  },
  totes: {
    title: "شنط كتف قماش وقطيفة للجامعة والمدرسة",
    lead: "شنط كتف قماش وقطيفة وفليس، خفيفة وتتسع للدفاتر واللابتوب",
  },
  office: {
    title: "تقاويم مكتب ومستلزمات مكتبية",
    lead: "تقاويم مكتب وأدوات تنظيم للمكتب والمذاكرة",
  },
};

const clip = (s, n) => {
  const t = String(s ?? "").replace(/\s+/g, " ").trim();
  return t.length <= n ? t : `${t.slice(0, n - 1).replace(/[\s،.]+\S*$/, "")}…`;
};

export const categoryPath = (id) => `/shop/${encodeURIComponent(id)}`;
export const productPath = (id) => `/product/${encodeURIComponent(id)}`;

export function categorySeo(category, products = []) {
  const extra = CATEGORY_SEO[category.id];
  const names = products.slice(0, 3).map((p) => p.name);
  const lead = extra?.lead ?? `تسوّق ${category.name} من سفر`;
  return {
    title: `${extra?.title ?? category.name} | سفر`,
    description: clip(`${lead}.${names.length ? ` منها: ${names.join("، ")}.` : ""} توصيل لباب بيتك.`, 160),
  };
}

export function productSeo(product, category, storeName = "سفر") {
  const price = Number(product.price);
  const priceText = Number.isFinite(price) ? ` بسعر ${price} ر.س` : "";
  const parts = [product.description, ...(product.details ?? []).slice(0, 4)].filter(Boolean);
  const colors = product.colors?.length ? `ألوان: ${product.colors.slice(0, 6).join("، ")}.` : "";
  return {
    title: `${product.name}${priceText} | ${category?.name ? `${category.name} | ` : ""}${storeName}`,
    description: clip(`${parts.join("، ")}. ${colors} اطلبها أونلاين من ${storeName} وتوصل لباب بيتك.`, 160),
  };
}
