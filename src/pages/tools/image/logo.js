// تجهيز شعار للباركود داخل المتصفح: نشيل الخلفية لو كانت لون واحد، ونقص الفراغ، ونقدر نلوّنه بلون الباركود.
// الخلفية = لون حواف الصورة لو كانت لون واحد. تنشال من الأطراف لين حدود الشعار، وداخله ينشال بس اللون المطابق (الفتحات).
const MAX_SIDE = 600;
const TOL = 48; // فرق اللون المسموح عن الخلفية
const SOFT = 28; // نعومة الحافة بعد حد التشابه
const HOLE = 14; // داخل الشعار: نفس لون الخلفية تقريبًا

const dist = (d, i, c) => Math.hypot(d[i] - c[0], d[i + 1] - c[1], d[i + 2] - c[2]);

export async function prepareLogo(file) {
  const url = URL.createObjectURL(file);
  let img;
  try {
    img = new Image();
    img.src = url;
    await img.decode();
  } finally {
    URL.revokeObjectURL(url);
  }
  const s = Math.min(1, MAX_SIDE / Math.max(img.naturalWidth || 1, img.naturalHeight || 1));
  const w = Math.max(1, Math.round((img.naturalWidth || MAX_SIDE) * s));
  const h = Math.max(1, Math.round((img.naturalHeight || MAX_SIDE) * s));
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  const g = c.getContext("2d", { willReadFrequently: true });
  g.drawImage(img, 0, 0, w, h);
  const src = g.getImageData(0, 0, w, h);
  const d = src.data;

  // بكسلات الحافة
  const edge = [];
  for (let x = 0; x < w; x++) edge.push(x, (h - 1) * w + x);
  for (let y = 1; y < h - 1; y++) edge.push(y * w, y * w + w - 1);
  const opaque = edge.filter((p) => d[p * 4 + 3] > 200);

  let removed = false;
  let transparent = opaque.length < edge.length * 0.5; // الشعار أصلًا بخلفية شفافة
  if (!transparent) {
    // لون الخلفية = الوسيط لكل قناة، وتكون خلفية لو أغلب الحافة قريبة منه
    const med = [0, 1, 2].map((k) => {
      const v = opaque.map((p) => d[p * 4 + k]).sort((a, b) => a - b);
      return v[v.length >> 1];
    });
    const close = opaque.filter((p) => dist(d, p * 4, med) < TOL).length;
    if (close >= opaque.length * 0.85) {
      const alpha = (i, k, tol) => (d[i + 3] = k < tol ? 0 : Math.min(d[i + 3], Math.round(((k - tol) / SOFT) * 255)));
      // ١) تعبئة من الأطراف: الخلفية المتصلة بالحافة تنشال لين توصل حدود الشعار
      const seen = new Uint8Array(w * h);
      const stack = opaque.filter((p) => dist(d, p * 4, med) < TOL + SOFT);
      for (const p of stack) seen[p] = 1;
      while (stack.length) {
        const p = stack.pop();
        const k = dist(d, p * 4, med);
        alpha(p * 4, k, TOL);
        if (k >= TOL) continue;
        const x = p % w;
        const y = (p / w) | 0;
        for (const q of [x > 0 ? p - 1 : -1, x < w - 1 ? p + 1 : -1, y > 0 ? p - w : -1, y < h - 1 ? p + w : -1]) {
          if (q >= 0 && !seen[q] && dist(d, q * 4, med) < TOL + SOFT) {
            seen[q] = 1;
            stack.push(q);
          }
        }
      }
      // ٢) داخل الشعار: نشيل بس اللون المطابق للخلفية تقريبًا (فتحات مثل وسط حرف O)، والألوان القريبة تبقى
      for (let p = 0; p < w * h; p++) if (!seen[p]) {
        const k = dist(d, p * 4, med);
        if (k < HOLE + 10) alpha(p * 4, k, HOLE);
      }
      removed = true;
      transparent = true;
    }
  }
  g.putImageData(src, 0, 0);

  // نقص الفراغ الشفاف حول الشعار
  let x0 = w, y0 = h, x1 = -1, y1 = -1;
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++)
      if (d[(y * w + x) * 4 + 3] > 24) {
        if (x < x0) x0 = x;
        if (x > x1) x1 = x;
        if (y < y0) y0 = y;
        if (y > y1) y1 = y;
      }
  if (x1 < 0) throw new Error("EMPTY_LOGO");
  const cw = x1 - x0 + 1;
  const ch = y1 - y0 + 1;
  const out = document.createElement("canvas");
  out.width = cw;
  out.height = ch;
  out.getContext("2d").drawImage(c, x0, y0, cw, ch, 0, 0, cw, ch);
  // شعار فاتح كله (مثل أبيض) يختفي على المربع الأبيض بألوانه، فما يصلح إلا بلون الباركود
  let sum = 0, n = 0;
  for (let i = 0; i < d.length; i += 4) if (d[i + 3] > 128) (sum += (0.2126 * d[i] + 0.7152 * d[i + 1] + 0.0722 * d[i + 2]) / 255), n++;
  return { canvas: out, w: cw, h: ch, removed, transparent, light: n > 0 && sum / n > 0.75 };
}

// نسخة PNG من الشعار: بألوانه، أو بلون الباركود. بلون الباركود: الغامق يصير بلونه والفاتح يشف
// (تبقى التفاصيل)، إلا لو الشعار كله فاتح (مثل شعار أبيض كان على خلفية ملوّنة) فيصير كله بلون الباركود.
export function logoUrl(logo, color) {
  if (!color) return logo.canvas.toDataURL("image/png");
  const { w, h } = logo;
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  const g = c.getContext("2d", { willReadFrequently: true });
  g.drawImage(logo.canvas, 0, 0);
  const img = g.getImageData(0, 0, w, h);
  const d = img.data;
  const lum = (i) => (0.2126 * d[i] + 0.7152 * d[i + 1] + 0.0722 * d[i + 2]) / 255;
  let sum = 0;
  let n = 0;
  for (let i = 0; i < d.length; i += 4) if (d[i + 3] > 128) (sum += lum(i)), n++;
  const light = n && sum / n > 0.75;
  const [r, gg, b] = [1, 3, 5].map((k) => parseInt(color.slice(k, k + 2), 16));
  for (let i = 0; i < d.length; i += 4) {
    if (!light) d[i + 3] = Math.round(d[i + 3] * Math.min(1, Math.max(0, (1 - lum(i)) * 1.6)));
    d[i] = r;
    d[i + 1] = gg;
    d[i + 2] = b;
  }
  g.putImageData(img, 0, 0);
  return c.toDataURL("image/png");
}
