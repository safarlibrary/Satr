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
    boxBlur(px, w, h, Math.round(scale * 0.5));
    // الشفافية: يا شفاف تمامًا يا معتم، عشان ما تطلع بقع على الأطراف
    for (let i = 3; i < px.length; i += 4) px[i] = px[i] >= 128 ? 255 : 0;
    const d = DETAIL[detail] ?? DETAIL.normal;
    const speckle = Math.max(1, Math.round(d.speckle * scale * scale));
    const opts =
      mode === "mono"
        ? { clustering: "bw", adaptive: true, mode: "spline", simplify: d.simplify, filterSpeckle: speckle, optimize: 2 }
        : { preset: "poster", maxColors: colors, simplify: d.simplify, filterSpeckle: speckle, optimize: 2 };
    let svg = vectorize_rgba(new Uint8Array(px.buffer), w, h, opts);
    // نرجّع الأبعاد الأصلية، والتفاصيل تبقى بدقة التكبير داخل viewBox
    svg = svg
      .replace(/<!--[\s\S]*?-->\s*/g, "")
      .replace(/<svg\b[^>]*>/, `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" width="${outW}" height="${outH}">`);
    if (mode === "mono" && ink) svg = svg.replace(/fill="#[0-9a-fA-F]{6}"/g, `fill="${ink}"`);
    const paths = (svg.match(/<path\b/g) || []).length;
    const fills = new Set(svg.match(/fill="#[0-9a-fA-F]{6}"/g) || []).size;
    self.postMessage({ id: job.id, ok: true, svg, paths, fills });
  } catch (e) {
    self.postMessage({ id: job.id, ok: false, error: String(e?.message || e) });
  }
};
