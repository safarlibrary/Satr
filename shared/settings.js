// إعدادات المتجر الافتراضية (تتغيّر من لوحة التحكم ← الإعدادات)
export const DEFAULT_SETTINGS = {
  storeName: "سفر",
  storeUrl: "",
  shippingFee: 25,
  freeShippingMin: 150,
  lowStock: 5,
  // نسبة ضريبة القيمة المضافة (٪) تنضاف على المنتجات والتوصيل عند الدفع. ٠ = بدون ضريبة.
  vatRate: 15,
  // وضع الدفع التجريبي: يفعّل خيار «مدى / Apple Pay» بصفحة دفع وهمية (ما يُنشأ طلب ولا يُخصم مبلغ). يشتغل فقط إذا ميسّر غير مفعّل.
  demoPayments: false,
  supportWhatsapp: "",
  // خدمات النسخ والطباعة (سطر لكل خدمة: الاسم | السعر | وصف). السعر اختياري.
  printServices: [
    "طباعة أبيض وأسود | | A4 أو A3، وجه أو وجهين",
    "طباعة ألوان | | مستندات وعروض وبوسترات",
    "تصوير ونسخ | | من ملف أو من كتاب ورقي",
    "تجليد سلك | | غلاف شفاف وظهر مقوى",
    "تجليد حراري | | للبحوث ومشاريع التخرج",
    "تغليف بلاستيك (لامينيشن) | | للبطاقات والشهادات والأوراق المهمة",
  ].join("\n"),
  // أسعار الطباعة (ر.س). فاضي = ما يظهر تقدير السعر للعميل. سعر الصفحة لـA4، والتجليد للنسخة الواحدة.
  printBwSingle: "",
  printBwDouble: "",
  printColorSingle: "",
  printColorDouble: "",
  printBindWire: "",
  printBindThermal: "",
  printBindStaple: "",
  // سطر ضمان يظهر في صفحة الطباعة (مثلًا: لو الطباعة غلط نعيدها مجانًا). فاضي = ما يظهر.
  printGuarantee: "",
  // الرسالة اللي تنكتب جاهزة لما العميل يفتح واتساب من الموقع
  whatsappMessage: "هلا! أتواصل معكم من مكتبة سفر 👋 أبغى أسأل عن:",
  // الهوية والتواصل — تظهر في الفوتر إذا عبّيتها
  officialEmail: "",
  senderName: "",
  freelanceNumber: "",
  businessCenterNumber: "",
  instagram: "",
  tiktok: "",
  snapchat: "",
  x: "",
  linkedin: "",
};

// اللي ينعرض للزوار في الموقع
export const PUBLIC_SETTING_KEYS = ["storeName", "vatRate", "supportWhatsapp", "whatsappMessage", "printServices", "printBwSingle", "printBwDouble", "printColorSingle", "printColorDouble", "printBindWire", "printBindThermal", "printBindStaple", "printGuarantee", "officialEmail", "freelanceNumber", "businessCenterNumber", "instagram", "tiktok", "snapchat", "x", "linkedin"];
