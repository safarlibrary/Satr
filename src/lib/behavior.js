// سلوك الزوار: وين يضغطون، ووش يضيفون للسلة. يروح لسيرفرنا بس (لوحة التحكم ← سلوك العملاء).
// ما نسجّل أي شي ينكتب في الحقول، ولا نصوص الصفحات الشخصية (حسابي، الطلب، الدفع).
import { readRoute } from "./router";

const PRIVATE = /^\/(account|order\/|pay|i\/)/;
const INTERACTIVE = "a,button,[role=button],summary,label,select,input[type=checkbox],input[type=radio],input[type=submit]";
let queue = [];
let timer = null;
let started = false;

function safe(fn, fallback = null) {
  try {
    return fn();
  } catch {
    return fallback;
  }
}

const off = () =>
  typeof window === "undefined" ||
  import.meta.env.VITE_STATIC_PREVIEW === "1" ||
  window.self !== window.top || // معاينة خريطة النقرات داخل لوحة التحكم
  safe(() => Boolean(localStorage.getItem("satr-admin-device")), false);

const path = () => readRoute().split("?")[0] || "/";

function flush() {
  timer = null;
  if (!queue.length) return;
  const vid = safe(() => localStorage.getItem("satr-vid"));
  const events = queue.splice(0, 40);
  if (!vid) return;
  fetch("/api/events", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ vid, events }), keepalive: true }).catch(() => {});
}

function push(e) {
  if (off()) return;
  queue.push(e);
  if (queue.length >= 20) flush();
  else if (!timer) timer = setTimeout(flush, 4000);
}

function labelOf(el) {
  const text = el.getAttribute("data-track") || el.getAttribute("aria-label") || el.innerText || el.getAttribute("title") || el.getAttribute("alt") || "";
  return text.replace(/\s+/g, " ").trim().slice(0, 50) || el.tagName.toLowerCase();
}

export function startBehavior() {
  if (started || off()) return;
  started = true;
  document.addEventListener(
    "click",
    (ev) => {
      const p = path();
      if (p.startsWith("/admin")) return;
      const el = ev.target instanceof Element ? ev.target.closest(INTERACTIVE) : null;
      const doc = document.documentElement;
      const x = ev.pageX / Math.max(1, doc.clientWidth);
      const y = ev.pageY / Math.max(1, doc.scrollHeight);
      // بدون اسم = نقرة على شي مو زر (تفيد نعرف وين الناس تظن فيه رابط)
      push({ kind: "click", path: p, x, y, label: el ? (PRIVATE.test(p) ? el.tagName.toLowerCase() : labelOf(el)) : null });
    },
    { capture: true, passive: true },
  );
  addEventListener("pagehide", flush);
  document.addEventListener("visibilitychange", () => document.visibilityState === "hidden" && flush());
}

export const logAddToCart = (product, color) => push({ kind: "add", path: path(), product, color: color || null });
