import { makeDecodable } from "../pdf/images";

// إزالة خلفية التوقيع: صورة توقيع على ورق ← PNG شفاف.
// نقدّر لون الورق محليًا (أفتح بكسل في كل مربع، ثم نكبّره بنعومة) عشان الظل والإضاءة غير المتساوية ما تتحول بقع.
const MAX_SIDE = 2000;

async function loadBitmap(file) {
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

export async function readSignature(file) {
  const img = await loadBitmap(file);
  const s = Math.min(1, MAX_SIDE / Math.max(img.naturalWidth, img.naturalHeight));
  const w = Math.max(1, Math.round(img.naturalWidth * s));
  const h = Math.max(1, Math.round(img.naturalHeight * s));
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  const ctx = c.getContext("2d", { willReadFrequently: true });
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, w, h);
  ctx.drawImage(img, 0, 0, w, h);
  return { w, h, data: ctx.getImageData(0, 0, w, h) };
}

function paperLevel(src) {
  const { w, h, data } = src;
  const cell = Math.max(8, Math.round(Math.max(w, h) / 40));
  const gw = Math.ceil(w / cell);
  const gh = Math.ceil(h / cell);
  const small = document.createElement("canvas");
  small.width = gw;
  small.height = gh;
  const sctx = small.getContext("2d");
  const grid = sctx.createImageData(gw, gh);
  const d = data.data;
  for (let gy = 0; gy < gh; gy++) {
    for (let gx = 0; gx < gw; gx++) {
      // نأخذ ٩٠٪ من الأفتح بدل الأقصى عشان لمعة وحدة ما تخرب التقدير
      const vals = [];
      for (let y = gy * cell; y < Math.min(h, (gy + 1) * cell); y += 2) {
        for (let x = gx * cell; x < Math.min(w, (gx + 1) * cell); x += 2) {
          const i = (y * w + x) * 4;
          vals.push(0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2]);
        }
      }
      vals.sort((a, b) => a - b);
      const v = vals[Math.floor(vals.length * 0.9)] ?? 255;
      const o = (gy * gw + gx) * 4;
      grid.data[o] = grid.data[o + 1] = grid.data[o + 2] = v;
      grid.data[o + 3] = 255;
    }
  }
  sctx.putImageData(grid, 0, 0);
  const big = document.createElement("canvas");
  big.width = w;
  big.height = h;
  const bctx = big.getContext("2d", { willReadFrequently: true });
  bctx.imageSmoothingEnabled = true;
  bctx.imageSmoothingQuality = "high";
  bctx.filter = `blur(${cell}px)`;
  bctx.drawImage(small, 0, 0, w, h);
  return bctx.getImageData(0, 0, w, h).data;
}

const hex = (c) => [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16));

// strength من ١ (يشيل أقل) إلى ١٠٠ (يشيل أكثر). ink: "original" أو لون hex.
export function cleanSignature(src, { strength = 50, ink = "original", paper } = {}) {
  const { w, h, data } = src;
  const bg = paper ?? paperLevel(src);
  const d = data.data;
  const out = new ImageData(w, h);
  const o = out.data;
  const t0 = 6 + strength * 0.5; // الفرق اللي تحته نعتبره ورق
  const soft = 40;
  const rgb = ink === "original" ? null : hex(ink);
  let x0 = w, y0 = h, x1 = -1, y1 = -1;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4;
      const L = 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];
      const diff = bg[i] - L;
      const a = Math.max(0, Math.min(1, (diff - t0) / soft));
      if (a <= 0) continue;
      if (rgb) {
        o[i] = rgb[0];
        o[i + 1] = rgb[1];
        o[i + 2] = rgb[2];
      } else {
        // نغمّق اللون الأصلي شوي عشان يطلع حبر مو رمادي باهت
        o[i] = d[i] * 0.7;
        o[i + 1] = d[i + 1] * 0.7;
        o[i + 2] = d[i + 2] * 0.7;
      }
      o[i + 3] = Math.round(a * 255);
      if (a > 0.25) {
        if (x < x0) x0 = x;
        if (x > x1) x1 = x;
        if (y < y0) y0 = y;
        if (y > y1) y1 = y;
      }
    }
  }
  if (x1 < 0) return { canvas: null, paper: bg };
  const pad = Math.round(Math.max(w, h) * 0.02) + 4;
  x0 = Math.max(0, x0 - pad);
  y0 = Math.max(0, y0 - pad);
  x1 = Math.min(w - 1, x1 + pad);
  y1 = Math.min(h - 1, y1 + pad);
  const full = document.createElement("canvas");
  full.width = w;
  full.height = h;
  full.getContext("2d").putImageData(out, 0, 0);
  const canvas = document.createElement("canvas");
  canvas.width = x1 - x0 + 1;
  canvas.height = y1 - y0 + 1;
  canvas.getContext("2d").drawImage(full, x0, y0, canvas.width, canvas.height, 0, 0, canvas.width, canvas.height);
  return { canvas, paper: bg };
}

export const canvasToPng = (canvas) => new Promise((resolve, reject) => canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("toBlob"))), "image/png"));
