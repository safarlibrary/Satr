// يشتغل في Worker عشان الصفحة ما تعلق: تنعيم الحواف ← VTracer ← SVG
import { init, vectorize_rgba } from "@visioncortex/vtracer/pkg/vtracer_wasm.js";
import wasmUrl from "@visioncortex/vtracer/pkg/vtracer_wasm_bg.wasm?url";

let ready = null;
const load = () => (ready ??= fetch(wasmUrl).then((r) => r.arrayBuffer()).then(init));

// تمويه صندوقي مفصول (أفقي ثم عمودي) على ألوان مضروبة في الشفافية، عشان الحواف الشفافة ما تسوّد
function boxBlur(d, w, h, r) {
  if (r < 1) return;
  const n = w * h;
  const a = new Float32Array(n * 4);
  for (let i = 0; i < n; i++) {
    const al = d[i * 4 + 3] / 255;
    a[i * 4] = d[i * 4] * al;
    a[i * 4 + 1] = d[i * 4 + 1] * al;
    a[i * 4 + 2] = d[i * 4 + 2] * al;
    a[i * 4 + 3] = d[i * 4 + 3];
  }
  const b = new Float32Array(n * 4);
  const pass = (src, dst, len, count, step, stride) => {
    const win = r * 2 + 1;
    for (let line = 0; line < count; line++) {
      const base = line * stride;
      for (let c = 0; c < 4; c++) {
        let sum = 0;
        for (let k = -r; k <= r; k++) sum += src[(base + Math.min(len - 1, Math.max(0, k)) * step) * 4 + c];
        for (let x = 0; x < len; x++) {
          dst[(base + x * step) * 4 + c] = sum / win;
          const out = Math.max(0, x - r);
          const inn = Math.min(len - 1, x + r + 1);
          sum += src[(base + inn * step) * 4 + c] - src[(base + out * step) * 4 + c];
        }
      }
    }
  };
  pass(a, b, w, h, 1, w); // صفوف
  pass(b, a, h, w, w, 1); // أعمدة
  for (let i = 0; i < n; i++) {
    const al = a[i * 4 + 3];
    const k = al > 0 ? 255 / al : 0;
    d[i * 4] = a[i * 4] * k;
    d[i * 4 + 1] = a[i * 4 + 1] * k;
    d[i * 4 + 2] = a[i * 4 + 2] * k;
    d[i * 4 + 3] = al;
  }
}


// ألوان ثابتة قبل التتبع: k-means على عيّنة، وندمج الألوان القليلة جدًا (بقايا تدرّج الحواف)
function kmeans(px, k) {
  const pts = [];
  const step = Math.max(1, Math.floor(px.length / 4 / 40000));
  for (let p = 0; p < px.length / 4; p += step) if (px[p * 4 + 3] >= 128) pts.push([px[p * 4], px[p * 4 + 1], px[p * 4 + 2]]);
  if (!pts.length) return [];
  const d2 = (a, b) => (a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2 + (a[2] - b[2]) ** 2;
  let cs = [pts[0]];
  while (cs.length < k) {
    let best = null;
    let bd = -1;
    for (const p of pts) {
      let d = Infinity;
      for (const c of cs) d = Math.min(d, d2(p, c));
      if (d > bd) {
        bd = d;
        best = p;
      }
    }
    if (bd < 12) break;
    cs.push(best);
  }
  for (let it = 0; it < 12; it++) {
    const sum = cs.map(() => [0, 0, 0, 0]);
    for (const p of pts) {
      let bi = 0;
      let bd = Infinity;
      cs.forEach((c, i) => {
        const d = d2(p, c);
        if (d < bd) {
          bd = d;
          bi = i;
        }
      });
      const t = sum[bi];
      t[0] += p[0];
      t[1] += p[1];
      t[2] += p[2];
      t[3]++;
    }
    cs = cs.map((c, i) => (sum[i][3] ? [sum[i][0] / sum[i][3], sum[i][1] / sum[i][3], sum[i][2] / sum[i][3]] : c));
  }
  return cs;
}

// يثبّت كل بكسل على أقرب لون من اللوحة بعد تكبيره ×S بسلاسة، ثم فلتر أغلبية يشيل الخيوط والبقع الرفيعة
function snapToPalette(px, w, h, S, colors) {
  let pal = kmeans(px, colors);
  if (!pal.length) return null;
  const W = w * S;
  const H = h * S;
  const lab = new Uint8Array(W * H);
  const alpha = new Uint8Array(W * H);
  const near = (r, g, b, list) => {
    let bi = 0;
    let bd = Infinity;
    for (let i = 0; i < list.length; i++) {
      const c = list[i];
      const d = (r - c[0]) ** 2 + (g - c[1]) ** 2 + (b - c[2]) ** 2;
      if (d < bd) {
        bd = d;
        bi = i;
      }
    }
    return bi;
  };
  const labelAll = (list) => {
    for (let y = 0; y < H; y++) {
      const fy = Math.max(0, Math.min(h - 1.001, (y + 0.5) / S - 0.5));
      const y0 = Math.floor(fy);
      const ty = fy - y0;
      for (let x = 0; x < W; x++) {
        const fx = Math.max(0, Math.min(w - 1.001, (x + 0.5) / S - 0.5));
        const x0 = Math.floor(fx);
        const tx = fx - x0;
        let r = 0;
        let g = 0;
        let b = 0;
        let a = 0;
        for (let q = 0; q < 4; q++) {
          const dx = q & 1;
          const dy = q >> 1;
          const wt = (dx ? tx : 1 - tx) * (dy ? ty : 1 - ty);
          const i = ((y0 + dy) * w + x0 + dx) * 4;
          r += px[i] * wt;
          g += px[i + 1] * wt;
          b += px[i + 2] * wt;
          a += px[i + 3] * wt;
        }
        alpha[y * W + x] = a >= 128 ? 255 : 0;
        lab[y * W + x] = near(r, g, b, list);
      }
    }
  };
  labelAll(pal);
  // ألوان تغطي أقل من ٠٫٦٪ تقريبًا هي غالبًا بقايا حواف: نشيلها ونعيد التوزيع
  const count = new Float64Array(pal.length);
  let total = 0;
  for (let i = 0; i < lab.length; i++)
    if (alpha[i]) {
      count[lab[i]]++;
      total++;
    }
  const keep = pal.filter((_, i) => count[i] >= total * 0.006);
  if (keep.length && keep.length < pal.length) {
    pal = keep;
    labelAll(pal);
  }
  const R = 2;
  const out = new Uint8Array(lab.length);
  const cnt = new Int32Array(pal.length);
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      cnt.fill(0);
      for (let dy = -R; dy <= R; dy++) {
        const yy = Math.min(H - 1, Math.max(0, y + dy));
        for (let dx = -R; dx <= R; dx++) cnt[lab[yy * W + Math.min(W - 1, Math.max(0, x + dx))]]++;
      }
      let bi = lab[y * W + x];
      let bc = cnt[bi];
      for (let i = 0; i < cnt.length; i++)
        if (cnt[i] > bc) {
          bc = cnt[i];
          bi = i;
        }
      out[y * W + x] = bi;
    }
  const rgba = new Uint8Array(W * H * 4);
  for (let i = 0; i < W * H; i++) {
    const c = pal[out[i]];
    rgba[i * 4] = c[0];
    rgba[i * 4 + 1] = c[1];
    rgba[i * 4 + 2] = c[2];
    rgba[i * 4 + 3] = alpha[i];
  }
  return { rgba, W, H };
}

const DETAIL = {
  smooth: { simplify: 2.5, speckle: 6 },
  normal: { simplify: 2, speckle: 4 },
  fine: { simplify: 1, speckle: 2 },
};

self.onmessage = async ({ data: job }) => {
  try {
    await load();
    const { w, h, scale, mode, colors, detail, ink, outW, outH } = job;
    const px = new Uint8ClampedArray(job.rgba);
    const d = DETAIL[detail] ?? DETAIL.normal;
    let svg;
    let tw = w;
    let th = h;
    if (mode === "mono") {
      boxBlur(px, w, h, Math.round(scale * 0.5));
      for (let i = 3; i < px.length; i += 4) px[i] = px[i] >= 128 ? 255 : 0;
      const speckle = Math.max(1, Math.round(d.speckle * scale * scale));
      svg = vectorize_rgba(new Uint8Array(px.buffer), w, h, { clustering: "bw", adaptive: true, mode: "spline", simplify: d.simplify, filterSpeckle: speckle, optimize: 2 });
    } else {
      // شعار أو رسمة: نثبّت الألوان بعد تكبير ×٢ (أو أقل للصور الكبيرة) عشان تطلع الحواف ناعمة بدون شرائح رمادية
      const S = Math.max(1, Math.min(2, 2400 / Math.max(w, h)));
      const snapped = snapToPalette(px, w, h, Math.round(S) || 1, colors);
      if (snapped) {
        tw = snapped.W;
        th = snapped.H;
        const k = tw / w;
        const speckle = Math.max(2, Math.round(d.speckle * 0.5 * k * k * scale * scale));
        svg = vectorize_rgba(snapped.rgba, tw, th, { preset: "poster", maxColors: colors, simplify: Math.min(d.simplify, 1), filterSpeckle: speckle, cornerThreshold: 60, spliceThreshold: 45, pathPrecision: 3, optimize: 2 });
      } else {
        svg = vectorize_rgba(new Uint8Array(px.buffer), w, h, { preset: "poster", maxColors: colors, simplify: d.simplify, filterSpeckle: d.speckle, optimize: 2 });
      }
    }
    // نرجّع الأبعاد الأصلية، والتفاصيل تبقى بدقة التكبير داخل viewBox
    svg = svg
      .replace(/<!--[\s\S]*?-->\s*/g, "")
      .replace(/<svg\b[^>]*>/, `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${tw} ${th}" width="${outW}" height="${outH}">`);
    if (mode === "mono" && ink) svg = svg.replace(/fill="#[0-9a-fA-F]{6}"/g, `fill="${ink}"`);
    const paths = (svg.match(/<path\b/g) || []).length;
    const fills = new Set(svg.match(/fill="#[0-9a-fA-F]{6}"/g) || []).size;
    self.postMessage({ id: job.id, ok: true, svg, paths, fills });
  } catch (e) {
    self.postMessage({ id: job.id, ok: false, error: String(e?.message || e) });
  }
};
