// نلقى كلمة (مثل «التوقيع» أو Signature) في نص ملف PDF عشان نحط التوقيع عندها.
// يرجّع مكانها كنسبة من الصفحة. ملف ممسوح (صور) ما فيه نص، فما نلقى شي.
// الكلمة ممكن تكون مقسومة على أكثر من قطعة نص (نصها عريض مثلًا)، فندمج القطع اللي على نفس السطر.
const IGNORE = /[\u064B-\u065F\u0670\u0640]/;

function normChars(s) {
  const out = [];
  for (let i = 0; i < s.length; i++) {
    if (IGNORE.test(s[i])) continue;
    out.push({ ch: s[i].replace(/[أإآ]/, "ا").toLowerCase(), i });
  }
  return out;
}

export async function findWordInPdf(doc, query, limit = 30) {
  const q = normChars(String(query ?? "").trim()).map((c) => c.ch).join("");
  if (!q || !doc) return [];
  const out = [];
  for (let n = 1; n <= doc.numPages && out.length < limit; n++) {
    const page = await doc.getPage(n);
    const vp = page.getViewport({ scale: 1 });
    const { items } = await page.getTextContent();
    // نص الصفحة كامل، وكل حرف يعرف قطعته ومكانه فيها
    let text = "";
    const map = [];
    let prevY = null;
    for (const it of items) {
      if (!it.str) continue;
      const y = it.transform[5];
      if (prevY !== null && Math.abs(y - prevY) > 2) {
        text += "\n";
        map.push(null);
      }
      prevY = y;
      const chars = normChars(it.str);
      for (const c of chars) {
        text += c.ch;
        map.push({ it, i: c.i });
      }
    }
    let at = text.indexOf(q);
    while (at >= 0 && out.length < limit) {
      // لكل قطعة داخلة في الكلمة: الجزء منها، ونجمع المستطيلات
      const parts = new Map();
      for (let k = at; k < at + q.length; k++) {
        const m = map[k];
        if (!m) continue;
        const p = parts.get(m.it) ?? { a: m.i, b: m.i + 1 };
        p.a = Math.min(p.a, m.i);
        p.b = Math.max(p.b, m.i + 1);
        parts.set(m.it, p);
      }
      let x0 = Infinity, x1 = -Infinity, top = Infinity, bottom = -Infinity, rtl = false;
      for (const [it, { a, b }] of parts) {
        const [, , , d, e, f] = it.transform;
        const h = it.height || Math.abs(d) || 10;
        const [xa, ya] = vp.convertToViewportPoint(e, f + h);
        const [xb, yb] = vp.convertToViewportPoint(e + it.width, f);
        const left = Math.min(xa, xb);
        const w = Math.abs(xb - xa);
        const len = Math.max(1, it.str.length);
        // الكلمة جزء من القطعة: نقدّر مكانها بنسبة الحروف (والعربي من اليمين)
        const r = it.dir === "rtl" || /[\u0600-\u06FF]/.test(it.str);
        rtl ||= r;
        const s0 = r ? left + w * (1 - b / len) : left + w * (a / len);
        const s1 = r ? left + w * (1 - a / len) : left + w * (b / len);
        x0 = Math.min(x0, s0);
        x1 = Math.max(x1, s1);
        top = Math.min(top, ya, yb);
        bottom = Math.max(bottom, ya, yb);
      }
      if (parts.size) out.push({ page: n, x0: x0 / vp.width, x1: x1 / vp.width, top: top / vp.height, bottom: bottom / vp.height, aspect: vp.width / vp.height, rtl });
      at = text.indexOf(q, at + q.length);
    }
    page.cleanup?.();
  }
  return out;
}
