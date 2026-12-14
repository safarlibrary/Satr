// صور المنتجات المضمّنة في الموقع (src/assets/products). المنتج يشير لها باسم الملف فقط، مثل "pen-bic.webp".
// الصور اللي ترفعها من لوحة التحكم تنحفظ على السيرفر ويكون رابطها يبدأ بـ /uploads/.
const PRODUCT_IMAGES = import.meta.glob("../assets/products/*.{webp,png,jpg,jpeg}", {
  eager: true,
  import: "default",
});

// نسخ مصغّرة (٤٨٠ بكسل) لبطاقات المتجر عشان ما تنحمّل صور ١٠٠٠×١٠٠٠ لمربع عرضه ٢٠٠
const PRODUCT_THUMBS = import.meta.glob("../assets/products-sm/*.webp", {
  eager: true,
  import: "default",
});

// فيديوهات المنتجات (تقويم الدائري والعجلة): ملفات قصيرة بدون صوت، تتحمّل بس لما تظهر على الشاشة
const PRODUCT_VIDEOS = import.meta.glob("../assets/product-videos/*.mp4", { eager: true, import: "default", query: "?url" });
export function resolveProductVideo(c) {
  if (!c) return undefined;
  if (c.startsWith("/")) return c;
  return Object.entries(PRODUCT_VIDEOS).find(([o]) => o.endsWith(`/${c}`))?.[1];
}

export function resolveProductThumb(c) {
  if (c && !c.startsWith("/") && !c.startsWith("data:")) {
    const hit = Object.entries(PRODUCT_THUMBS).find(([o]) => o.endsWith(`/${c}`))?.[1];
    if (hit) return hit;
  }
  return resolveProductImage(c);
}

export function resolveProductImage(c) {
  if (c) {
    if (c.startsWith("/") || c.startsWith("data:")) {
      return c;
    } else {
      return Object.entries(PRODUCT_IMAGES).find(([o]) =>
        o.endsWith(`/${c}`),
      )?.[1];
    }
  } else {
    return undefined;
  }
}
