import { makeDecodable } from "../pdf/images";

// صورة ← SVG داخل المتصفح. نكبّر الصور الصغيرة قبل التتبّع (لين ١٦٠٠ بكسل) عشان المنحنيات تطلع ناعمة،
// والتتبّع نفسه في Worker.
const WORK_SIDE = 1600;
const MAX_UPSCALE = 4;

async function decode(file) {
  const blob = await makeDecodable(file);
  const url = URL.createObjectURL(blob);
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    return { img, blob };
  } finally {
    URL.revokeObjectURL(url);
  }
}

const canvasOf = (w, h) => {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  return c;
};
const dist2 = (d, i, c) => (d[i] - c[0]) ** 2 + (d[i + 1] - c[1]) ** 2 + (d[i + 2] - c[2]) ** 2;
const hex = (c) => "#" + c.map((v) => Math.round(v).toString(16).padStart(2, "0")).join("");

// نقرأ الصورة ونحلّلها: هل فيها شفافية؟ هل لها خلفية بلون واحد؟ هل تبدو صورة حقيقية؟ ولون الحبر لو كانت توقيع
export async function readForVector(file) {
  const { img, blob } = await decode(file);
  const W = img.naturalWidth;
  const H = img.naturalHeight;
  const s = Math.min(1, 400 / Math.max(W, H));
  const w = Math.max(1, Math.round(W * s));
  const h = Math.max(1, Math.round(H * s));
  const c = canvasOf(w, h);
  const ctx = c.getContext("2d", { willReadFrequently: true });
  ctx.drawImage(img, 0, 0, w, h);
  const d = ctx.getImageData(0, 0, w, h).data;
  c.width = c.height = 0;

  let transparent = 0;
  const bins = new Map();
  let inkSum = [0, 0, 0], inkN = 0, opaque = 0;
  for (let i = 0; i < d.length; i += 4) {
    if (d[i + 3] < 250) {
      transparent++;
      if (d[i + 3] < 128) continue;
    }
    opaque++;
    const k = ((d[i] >> 4) << 8) | ((d[i + 1] >> 4) << 4) | (d[i + 2] >> 4);
    bins.set(k, (bins.get(k) ?? 0) + 1);
    const lum = 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];
    if (lum < 110) {
      inkSum[0] += d[i];
      inkSum[1] += d[i + 1];
      inkSum[2] += d[i + 2];
      inkN++;
    }
  }
  // الشعارات والرسومات: أكثر ١٦ لون يغطون أغلب الصورة. الصور الحقيقية ألوانها متدرجة ومتفرقة
  const top = [...bins.values()].sort((a, b) => b - a);
  const coverage = top.slice(0, 16).reduce((sum, n) => sum + n, 0) / Math.max(1, opaque);

  // لون الخلفية: الأطراف كلها (أو أغلبها) لون واحد ومعتم
  let bg = null;
  if (transparent < w * h * 0.02) {
    const edge = [];
    for (let x = 0; x < w; x++) edge.push(x * 4, ((h - 1) * w + x) * 4);
    for (let y = 0; y < h; y++) edge.push(y * w * 4, (y * w + w - 1) * 4);
    const count = new Map();
    for (const i of edge) {
      const k = ((d[i] >> 4) << 8) | ((d[i + 1] >> 4) << 4) | (d[i + 2] >> 4);
      count.set(k, (count.get(k) ?? 0) + 1);
    }
    const [topKey] = [...count.entries()].sort((a, b) => b[1] - a[1])[0];
    const ref = edge.find((i) => (((d[i] >> 4) << 8) | ((d[i + 1] >> 4) << 4) | (d[i + 2] >> 4)) === topKey);
    const cRef = [d[ref], d[ref + 1], d[ref + 2]];
    const near = edge.filter((i) => dist2(d, i, cRef) < 40 * 40).length;
    if (near / edge.length >= 0.6) bg = cRef;
  }

  return {
    img,
    blob,
    name: file.name,
    width: W,
    height: H,
    hasAlpha: transparent > w * h * 0.02,
    bg,
    photoLike: coverage < 0.6,
    ink: inkN > 30 ? hex(inkSum.map((v) => v / inkN)) : "#111827",
  };
}

// نشيل الخلفية: نعبّي من الأطراف كل بكسل قريب من لون الخلفية ونخليه شفاف.
// بعدها نفك اختلاط الحافة: بكسل الحافة خليط من لون الشكل والخلفية، فناخذ لون أقرب بكسل صافي من الشكل
// ونحوّل نسبة الخلط لشفافية. كذا تصير الحافة مثل PNG شفاف أصلي، بدون هالة فاتحة ولا درج.
function removeBackground(data, w, h, bg, tol = 40) {
  const d = data.data;
  const t2 = tol * tol;
  const n = w * h;
  const state = new Uint8Array(n); // 1 = خلفية، 2 = حافة
  const stack = [];
  const push = (p) => {
    if (state[p]) return;
    if (d[p * 4 + 3] === 0 || dist2(d, p * 4, bg) <= t2) {
      state[p] = 1;
      stack.push(p);
    }
  };
  for (let x = 0; x < w; x++) push(x), push((h - 1) * w + x);
  for (let y = 0; y < h; y++) push(y * w), push(y * w + w - 1);
  while (stack.length) {
    const p = stack.pop();
    const x = p % w;
    if (x > 0) push(p - 1);
    if (x < w - 1) push(p + 1);
    if (p >= w) push(p - w);
    if (p < w * (h - 1)) push(p + w);
  }
  // الحافة: لين ٢ بكسل من الخلفية
  const R = 2;
  for (let p = 0; p < n; p++) {
    if (state[p] !== 1) continue;
    const x = p % w, y = (p / w) | 0;
    for (let dy = -R; dy <= R; dy++)
      for (let dx = -R; dx <= R; dx++) {
        const xx = x + dx, yy = y + dy;
        if (xx < 0 || yy < 0 || xx >= w || yy >= h) continue;
        const q = yy * w + xx;
        if (!state[q]) state[q] = 2;
      }
  }
  const S = R + 2;
  for (let p = 0; p < n; p++) {
    if (state[p] !== 2) continue;
    const x = p % w, y = (p / w) | 0;
    let best = -1, bestD = Infinity;
    for (let dy = -S; dy <= S; dy++)
      for (let dx = -S; dx <= S; dx++) {
        const xx = x + dx, yy = y + dy;
        if (xx < 0 || yy < 0 || xx >= w || yy >= h) continue;
        const q = yy * w + xx;
        if (state[q]) continue;
        const dd = dx * dx + dy * dy;
        if (dd < bestD) (bestD = dd), (best = q);
      }
    const i = p * 4;
    if (best < 0) continue; // ما فيه شكل صافي قريب (خط رفيع): نخليه مثل ما هو
    const j = best * 4;
    const sv = [d[j] - bg[0], d[j + 1] - bg[1], d[j + 2] - bg[2]];
    const len2 = sv[0] ** 2 + sv[1] ** 2 + sv[2] ** 2;
    if (len2 < 400) continue; // الشكل قريب من لون الخلفية، ما نقدر نفصلهم
    const a = Math.min(1, Math.max(0, ((d[i] - bg[0]) * sv[0] + (d[i + 1] - bg[1]) * sv[1] + (d[i + 2] - bg[2]) * sv[2]) / len2));
    d[i] = d[j];
    d[i + 1] = d[j + 1];
    d[i + 2] = d[j + 2];
    d[i + 3] = Math.round(a * d[i + 3]);
  }
  for (let p = 0; p < n; p++) if (state[p] === 1) d[p * 4 + 3] = 0;
}

let worker = null;
let seq = 0;
const waiting = new Map();
function getWorker() {
  if (!worker) {
    worker = new Worker(new URL("./vectorize.worker.js", import.meta.url), { type: "module" });
    worker.onmessage = ({ data }) => {
      const cb = waiting.get(data.id);
      waiting.delete(data.id);
      cb?.(data);
    };
    worker.onerror = () => {
      for (const cb of waiting.values()) cb({ ok: false, error: "worker" });
      waiting.clear();
      worker = null;
    };
  }
  return worker;
}

// opts: { mode: "color"|"mono", colors, detail: "smooth"|"normal"|"fine", transparentBg, ink }
export async function vectorize(src, opts) {
  const { img, width: W, height: H } = src;
  const base = Math.min(1, WORK_SIDE / Math.max(W, H));
  const bw = Math.max(1, Math.round(W * base));
  const bh = Math.max(1, Math.round(H * base));
  const small = canvasOf(bw, bh);
  const sctx = small.getContext("2d", { willReadFrequently: true });
  if (opts.mode === "mono") {
    // التوقيع يتحلّل على ورقة بيضاء، والشفاف يصير أبيض مو أسود
    sctx.fillStyle = "#fff";
    sctx.fillRect(0, 0, bw, bh);
  }
  sctx.imageSmoothingQuality = "high";
  sctx.drawImage(img, 0, 0, bw, bh);
  if (opts.mode === "color" && opts.transparentBg && src.bg) {
    const data = sctx.getImageData(0, 0, bw, bh);
    removeBackground(data, bw, bh, src.bg);
    sctx.putImageData(data, 0, 0);
  }

  const scale = Math.min(MAX_UPSCALE, Math.max(1, WORK_SIDE / Math.max(bw, bh)));
  const w = Math.round(bw * scale);
  const h = Math.round(bh * scale);
  const big = canvasOf(w, h);
  const bctx = big.getContext("2d", { willReadFrequently: true });
  bctx.imageSmoothingEnabled = true;
  bctx.imageSmoothingQuality = "high";
  bctx.drawImage(small, 0, 0, w, h);
  const rgba = bctx.getImageData(0, 0, w, h).data.buffer;
  small.width = small.height = big.width = big.height = 0;

  const id = ++seq;
  const res = await new Promise((resolve) => {
    waiting.set(id, resolve);
    getWorker().postMessage({ id, rgba, w, h, scale, outW: W, outH: H, mode: opts.mode, colors: opts.colors, detail: opts.detail, ink: opts.ink }, [rgba]);
  });
  if (!res.ok) throw new Error(res.error);
  return { svg: res.svg, paths: res.paths, fills: res.fills, blob: new Blob([res.svg], { type: "image/svg+xml" }) };
}
