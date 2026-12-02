// إعدادات المتجر الافتراضية (تتغيّر من لوحة التحكم ← الإعدادات)
export const DEFAULT_SETTINGS = {
  storeName: "سطر",
  storeUrl: "",
  shippingFee: 25,
  freeShippingMin: 150,
  lowStock: 5,
  supportWhatsapp: "",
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
export const PUBLIC_SETTING_KEYS = ["storeName", "supportWhatsapp", "whatsappMessage", "officialEmail", "freelanceNumber", "businessCenterNumber", "instagram", "tiktok", "snapchat", "x", "linkedin"];
