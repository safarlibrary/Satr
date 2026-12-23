import { useCallback, useEffect, useImperativeHandle, useRef, useState } from "react";
import { EMU_PER_PX } from "./docxSign";
import { translate as t } from "../../../lib/i18n";

export const PX_PER_CM = 96 / 2.54;
const IGNORE = /[\u064B-\u065F\u0670\u0640\s]/g;
const SKIP = /[\u064B-\u065F\u0670\u0640\s]/;
const norm = (s) => String(s ?? "").replace(IGNORE, "").replace(/[أإآ]/g, "ا").toLowerCase();

// معاينة ملف Word داخل المتصفح (docx-preview) والتوقيع فوقها يتسحب لأي مكان.
// pos = مكان التوقيع (أعلى يسار) بالبكسل داخل المعاينة بحجمها الطبيعي (قبل التصغير لعرض الجوال).
export function WordPreview({ opened, sig, widthCm, pos, onPos, apiRef }) {
  const outer = useRef(null);
  const inner = useRef(null);
  const [scale, setScale] = useState(1);
  const [height, setHeight] = useState(0);
  const [state, setState] = useState("loading");
  const drag = useRef(null);
  const sigW = widthCm * PX_PER_CM;
  const sigH = sigW * (sig?.ratio ?? 0.35);

  const fit = useCallback(() => {
    const o = outer.current;
    const i = inner.current;
    if (!o || !i) return;
    const w = Math.max(1, i.scrollWidth);
    const s = Math.min(1, o.clientWidth / w);
    setScale(s);
    setHeight(i.scrollHeight * s);
  }, []);

  useEffect(() => {
    let stop = false;
    setState("loading");
    (async () => {
      try {
        const { renderAsync } = await import("docx-preview");
        if (stop) return;
        inner.current.innerHTML = "";
        await renderAsync(opened.bytes, inner.current, inner.current, {
          inWrapper: false,
          breakPages: true,
          ignoreLastRenderedPageBreak: true,
          renderHeaders: true,
          renderFooters: true,
          renderChanges: false,
          useBase64URL: true,
        });
        if (stop) return;
        // ما نخلي المعاينة تنضغط أو تنحدد (السحب فوقها)
        for (const a of inner.current.querySelectorAll("a")) a.removeAttribute("href");
        setState("ready");
        requestAnimationFrame(fit);
      } catch {
        if (!stop) setState("error");
      }
    })();
    return () => {
      stop = true;
    };
  }, [opened, fit]);

  useEffect(() => {
    const ro = new ResizeObserver(fit);
    if (outer.current) ro.observe(outer.current);
    return () => ro.disconnect();
  }, [fit]);

  // من شاشة لإحداثيات المعاينة الطبيعية
  const toInner = (clientX, clientY) => {
    const r = inner.current.getBoundingClientRect();
    return { x: (clientX - r.left) / scale, y: (clientY - r.top) / scale };
  };
  const rectIn = (el) => {
    const base = inner.current.getBoundingClientRect();
    const r = el.getBoundingClientRect();
    return { left: (r.left - base.left) / scale, top: (r.top - base.top) / scale, right: (r.right - base.left) / scale, bottom: (r.bottom - base.top) / scale };
  };
  const pages = () => [...inner.current.querySelectorAll("section")].filter((s) => s.querySelector("article"));
  const clampPos = (p) => {
    const W = inner.current?.scrollWidth ?? 800;
    const H = inner.current?.scrollHeight ?? 1000;
    return { x: Math.min(W - sigW, Math.max(0, p.x)), y: Math.min(H - sigH, Math.max(0, p.y)) };
  };

  useImperativeHandle(apiRef, () => ({
    // كل مكان فيه الكلمة: مستطيلها داخل المعاينة
    find(query) {
      const q = norm(query);
      if (!q || state !== "ready") return [];
      const hits = [];
      for (const p of inner.current.querySelectorAll("article p")) {
        const nodes = [];
        const walker = document.createTreeWalker(p, NodeFilter.SHOW_TEXT);
        let text = "";
        const map = [];
        for (let n = walker.nextNode(); n; n = walker.nextNode()) {
          nodes.push(n);
          for (let i = 0; i < n.data.length; i++) {
            if (SKIP.test(n.data[i])) continue;
            text += n.data[i].replace(/[أإآ]/, "ا").toLowerCase();
            map.push([n, i]);
          }
        }
        let at = text.indexOf(q);
        while (at >= 0 && hits.length < 30) {
          const range = document.createRange();
          const [n0, i0] = map[at];
          const [n1, i1] = map[at + q.length - 1];
          range.setStart(n0, i0);
          range.setEnd(n1, i1 + 1);
          const rs = [...range.getClientRects()];
          if (rs.length) {
            const base = inner.current.getBoundingClientRect();
            const left = Math.min(...rs.map((r) => r.left));
            const right = Math.max(...rs.map((r) => r.right));
            const top = Math.min(...rs.map((r) => r.top));
            const bottom = Math.max(...rs.map((r) => r.bottom));
            hits.push({ left: (left - base.left) / scale, right: (right - base.left) / scale, top: (top - base.top) / scale, bottom: (bottom - base.top) / scale, rtl: getComputedStyle(p).direction === "rtl" });
          }
          at = text.indexOf(q, at + q.length);
        }
      }
      return hits;
    },
    placeAt(hit, where) {
      const p = where === "beside"
        ? { x: hit.rtl ? hit.left - 6 - sigW : hit.right + 6, y: (hit.top + hit.bottom) / 2 - sigH / 2 }
        : { x: (hit.left + hit.right) / 2 - sigW / 2, y: hit.bottom + 2 };
      onPos(clampPos(p));
    },
    defaultPos() {
      const ps = pages();
      const last = ps.at(-1);
      if (!last) return { x: 40, y: 40 };
      const r = rectIn(last);
      return clampPos({ x: (r.left + r.right) / 2 - sigW / 2, y: r.top + (r.bottom - r.top) * 0.75 });
    },
    // نحوّل مكان التوقيع لربطه بأقرب فقرة في الملف
    anchor() {
      const ps = pages();
      if (!ps.length) return null;
      const cy = pos.y + sigH / 2;
      const page = ps.find((s) => {
        const r = rectIn(s);
        return cy >= r.top && cy <= r.bottom;
      }) ?? ps.reduce((best, s) => {
        const r = rectIn(s);
        const d = Math.min(Math.abs(cy - r.top), Math.abs(cy - r.bottom));
        return !best || d < best.d ? { s, d } : best;
      }, null)?.s ?? ps[0];
      const pr = rectIn(page);
      // الفقرات المباشرة في الصفحات المعروضة، ونطابقها بترتيبها مع فقرات الملف
      const texts = opened.paras.map(norm);
      const firstTop = new Map();
      const owner = new Map();
      let j = 0;
      for (const s of ps) {
        for (const el of s.querySelectorAll(":scope > article > p")) {
          const r = norm(el.textContent);
          let k = -1;
          for (let m = j; m < Math.min(texts.length, j + 8); m++) {
            if (r ? texts[m].includes(r) : texts[m] === "") {
              k = m;
              break;
            }
          }
          if (k < 0) continue;
          owner.set(el, k);
          if (!firstTop.has(k)) firstTop.set(k, rectIn(el).top);
          j = texts[k] === r || !r ? k + 1 : k;
        }
      }
      const inPage = [...page.querySelectorAll(":scope > article > p")].filter((el) => owner.has(el));
      if (!inPage.length) return null;
      let chosen = null;
      for (const el of inPage) if (rectIn(el).top <= pos.y + 1) chosen = el;
      chosen ??= inPage[0];
      const k = owner.get(chosen);
      return {
        pi: k,
        x: (pos.x - pr.left) * EMU_PER_PX,
        y: (pos.y - firstTop.get(k)) * EMU_PER_PX,
        cx: sigW * EMU_PER_PX,
        cy: sigH * EMU_PER_PX,
      };
    },
  }));

  // السحب يبدأ من التوقيع نفسه، والضغطة على الصفحة تنقله لها. كذا التمرير بالإصبع يبقى شغال فوق الصفحة.
  const onSigDown = (e) => {
    e.stopPropagation();
    e.currentTarget.setPointerCapture(e.pointerId);
    const p = toInner(e.clientX, e.clientY);
    drag.current = { dx: p.x - pos.x, dy: p.y - pos.y };
  };
  const onMove = (e) => {
    if (!drag.current) return;
    const p = toInner(e.clientX, e.clientY);
    onPos(clampPos({ x: p.x - drag.current.dx, y: p.y - drag.current.dy }));
  };
  const onPageClick = (e) => {
    if (state !== "ready" || !sig) return;
    const p = toInner(e.clientX, e.clientY);
    onPos(clampPos({ x: p.x - sigW / 2, y: p.y - sigH / 2 }));
  };
  const end = () => (drag.current = null);

  return (
    <div className="grid gap-2">
      <div
        ref={outer}
        data-nostuck
        className="relative w-full overflow-hidden rounded-[12px] border-2 border-ink bg-[#e9e4d8] select-none"
        style={{ height: state === "ready" ? height : 260 }}
        onClick={onPageClick}
      >
        <div ref={inner} className="satr-docx absolute top-0 left-0 origin-top-left" dir="ltr" style={{ transform: `scale(${scale})`, visibility: state === "ready" ? "visible" : "hidden" }} />
        {state === "ready" && sig && (
          <img
            src={sig.url}
            alt={t("توقيعك")}
            title={t("اسحبه لمكانه")}
            draggable={false}
            className="absolute cursor-move"
            style={{ left: pos.x * scale, top: pos.y * scale, width: sigW * scale, outline: "2px dashed var(--color-leaf)", outlineOffset: 2, touchAction: "none" }}
            onPointerDown={onSigDown}
            onPointerMove={onMove}
            onPointerUp={end}
            onPointerCancel={end}
            onClick={(e) => e.stopPropagation()}
          />
        )}
        {state === "loading" && <p className="absolute inset-0 grid place-items-center m-0 text-ink-soft">{t("جاري عرض الملف…")}</p>}
        {state === "error" && <p className="absolute inset-0 grid place-items-center m-0 p-4 text-center text-[#b0354f]">{t("ما قدرنا نعرض هذا الملف. جرّب خيار PDF.")}</p>}
      </div>
    </div>
  );
}
