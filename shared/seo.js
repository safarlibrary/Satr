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

export const INFO_SEO = {
  "/returns": {
    title: "الاستبدال والاسترجاع | سفر",
    description: "سياسة الاستبدال والاسترجاع في سفر: ٧ أيام للمنتجات الجديدة، وكيف تتواصل معنا برقم الطلب ونرتّب الإرجاع.",
  },
  "/contact": {
    title: "تواصل معنا | سفر",
    description: "تواصل مع مكتبة سفر لأي سؤال عن منتج أو طلب أو خدمة النسخ والطباعة. نرد عليك بأسرع وقت.",
  },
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

// النسخة الإنجليزية (تستخدمها الواجهة عند اختيار English)
export const SEO_EN = {
  home: {
    title: "Safar | Online stationery and library: school bags, pens, notebooks and free PDF tools",
    description:
      "Safar is an online stationery and bookstore: backpacks and tote bags, gel pens and highlighters, notebooks, sticky notes and calendars, plus printing, copying and binding. Free student tools: compress and merge PDFs, convert Word to PDF, and turn images into SVG.",
  },
  print: {
    title: "Online printing, copying and binding with delivery in Riyadh | Safar",
    description:
      "Order printing, copying and binding for your files, papers and books from Safar: black and white or colour, A4, A3 and A5, single or double sided, spiral or thermal binding and lamination. Send the file on WhatsApp and we'll reply with the price. Delivery within Riyadh.",
  },
  shop: {
    title: "Shop stationery and school supplies online: bags, pens and notebooks | Safar",
    description: "All of Safar's products in one place: school backpacks, tote bags, gel pens and highlighters, notebooks, sticky notes, dividers and desk calendars.",
  },
  categories: {
    notebooks: { title: "School, university and note notebooks", lead: "Spiral, lined and grid notebooks and notepads for school and university" },
    pens: { title: "Gel pens, highlighters and coloured pens", lead: "Cute gel pens in many colours and shapes, 10-colour pens and pastel highlighters" },
    sticky: { title: "Sticky notes, memo pads and dividers", lead: "Sticky notes, pull-out pads, dividers and flags for studying and organising books" },
    bags: { title: "School backpacks for boys and girls", lead: "School backpacks in a range of colours and designs for primary, intermediate, secondary and university" },
    totes: { title: "Canvas and velvet tote bags for university and school", lead: "Canvas, velvet and fleece tote bags — light, with room for notebooks and a laptop" },
    office: { title: "Desk calendars and office supplies", lead: "Desk calendars and organising tools for the office and for studying" },
  },
};

const clip = (s, n) => {
  const t = String(s ?? "").replace(/\s+/g, " ").trim();
  return t.length <= n ? t : `${t.slice(0, n - 1).replace(/[\s،.]+\S*$/, "")}…`;
};

export const categoryPath = (id) => `/shop/${encodeURIComponent(id)}`;
export const productPath = (id) => `/product/${encodeURIComponent(id)}`;

export function categorySeo(category, products = [], lang = "ar") {
  if (lang === "en") {
    const e = SEO_EN.categories[category.id];
    const names = products.slice(0, 3).map((p) => p.name);
    const lead = e?.lead ?? `Shop ${category.name} from Safar`;
    return { title: `${e?.title ?? category.name} | Safar`, description: clip(`${lead}.${names.length ? ` Including: ${names.join(", ")}.` : ""} Delivered to your door.`, 160) };
  }
  const extra = CATEGORY_SEO[category.id];
  const names = products.slice(0, 3).map((p) => p.name);
  const lead = extra?.lead ?? `تسوّق ${category.name} من سفر`;
  return {
    title: `${extra?.title ?? category.name} | سفر`,
    description: clip(`${lead}.${names.length ? ` منها: ${names.join("، ")}.` : ""} توصيل لباب بيتك.`, 160),
  };
}

export function productSeo(product, category, storeName = "سفر", lang = "ar") {
  if (lang === "en") {
    const price = Number(product.price);
    const priceText = Number.isFinite(price) ? ` for ${price} SAR` : "";
    const parts = [product.description, ...(product.details ?? []).slice(0, 4)].filter(Boolean);
    const colors = product.colors?.length ? `Colours: ${product.colors.slice(0, 6).join(", ")}.` : "";
    return { title: `${product.name}${priceText} | ${category?.name ? `${category.name} | ` : ""}Safar`, description: clip(`${parts.join(", ")}. ${colors} Order online from Safar and get it delivered to your door.`, 160) };
  }
  const price = Number(product.price);
  const priceText = Number.isFinite(price) ? ` بسعر ${price} ر.س` : "";
  const parts = [product.description, ...(product.details ?? []).slice(0, 4)].filter(Boolean);
  const colors = product.colors?.length ? `ألوان: ${product.colors.slice(0, 6).join("، ")}.` : "";
  return {
    title: `${product.name}${priceText} | ${category?.name ? `${category.name} | ` : ""}${storeName}`,
    description: clip(`${parts.join("، ")}. ${colors} اطلبها أونلاين من ${storeName} وتوصل لباب بيتك.`, 160),
  };
}
