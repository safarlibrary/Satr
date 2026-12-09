import { makeDecodable } from "../pdf/images";

// تحويل/تصغير/ضغط صورة داخل المتصفح بالـ canvas
export const FORMATS = {
  jpg: { mime: "image/jpeg", ext: "jpg", name: "JPG" },
  png: { mime: "image/png", ext: "png", name: "PNG" },
  webp: { mime: "image/webp", ext: "webp", name: "WebP" },
};

const toBlob = (canvas, mime, q) => new Promise((resolve, reject) => canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("toBlob"))), mime, q));

async function decode(file) {
  const blob = await makeDecodable(file);
  const url = URL.createObjectURL(blob);
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    return img;
  } finally {
    URL.revokeObjectURL(url);
  }
}

// صيغة الملف الأصلي لو نقدر نطلعها، وإلا JPG
export function sameFormat(file) {
  if (/png/i.test(file.type) || /\.png$/i.test(file.name)) return "png";
  if (/webp/i.test(file.type) || /\.webp$/i.test(file.name)) return "webp";
  return "jpg";
}

// opts: { format, maxSide (0 = الأصلي), quality 0..1, targetKB (0 = بدون) }
export async function convertImage(file, { format, maxSide = 0, quality = 0.82, targetKB = 0 }) {
  const img = await decode(file);
  const W = img.naturalWidth;
  const H = img.naturalHeight;
  const fmt = FORMATS[format === "same" ? sameFormat(file) : format];
  let scale = maxSide ? Math.min(1, maxSide / Math.max(W, H)) : 1;

  const draw = (s) => {
    const c = document.createElement("canvas");
    c.width = Math.max(1, Math.round(W * s));
    c.height = Math.max(1, Math.round(H * s));
    const ctx = c.getContext("2d");
    if (fmt.mime === "image/jpeg") {
      // JPG ما فيه شفافية: نخلي الخلفية بيضاء بدل الأسود
      ctx.fillStyle = "#fff";
      ctx.fillRect(0, 0, c.width, c.height);
    }
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(img, 0, 0, c.width, c.height);
    return c;
  };

  let canvas = draw(scale);
  // المتصفح ممكن ما يدعم WebP (سفاري القديم يرجّع PNG)
  let blob = await toBlob(canvas, fmt.mime, fmt.mime === "image/png" ? undefined : quality);
  let actual = blob.type === fmt.mime ? fmt : FORMATS.png;

  if (targetKB > 0 && blob.size > targetKB * 1024) {
    const target = targetKB * 1024;
    if (actual.mime !== "image/png") {
      // بحث ثنائي على الجودة، وإذا حتى أقل جودة ما كفت نصغّر الأبعاد
      for (let round = 0; round < 6; round++) {
        let lo = 0.3, hi = quality, best = null;
        for (let i = 0; i < 7; i++) {
          const q = (lo + hi) / 2;
          const b = await toBlob(canvas, actual.mime, q);
          if (b.size <= target) {
            best = b;
            lo = q;
          } else hi = q;
        }
        if (best) {
          blob = best;
          break;
        }
        scale *= 0.8;
        canvas.width = canvas.height = 0;
        canvas = draw(scale);
        blob = await toBlob(canvas, actual.mime, 0.3);
        if (blob.size <= target) break;
      }
    } else {
      // PNG ما له جودة: نصغّر الأبعاد بس
      for (let i = 0; i < 8 && blob.size > target; i++) {
        scale *= 0.8;
        canvas.width = canvas.height = 0;
        canvas = draw(scale);
        blob = await toBlob(canvas, "image/png");
      }
    }
  }
  const out = { blob, ext: actual.ext, width: canvas.width, height: canvas.height, srcWidth: W, srcHeight: H };
  canvas.width = canvas.height = 0;
  return out;
}
