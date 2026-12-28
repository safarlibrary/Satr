// سلوك الزوار: وين يضغطون، ووش يضيفون للسلة. يروح لسيرفرنا بس (لوحة التحكم ← سلوك العملاء).
// ما نسجّل أي شي ينكتب في الحقول، ولا نصوص الصفحات الشخصية (حسابي، الطلب، الدفع).
// ونرصد المشاكل عشان نصلحها: زر ضغطوه وما صار شي، ضغط متكرر من العصبية، خطأ في الصفحة، وطلب للسيرفر فشل.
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

// leaving = الصفحة تتسكّر أو تتحدّث: sendBeacon يوصل حتى بعد ما تروح الصفحة
function flush(leaving = false) {
  clearTimeout(timer);
  timer = null;
  const vid = safe(() => localStorage.getItem("satr-vid"));
  if (!queue.length || !vid) return;
  while (queue.length) {
    const body = JSON.stringify({ vid, events: queue.splice(0, 40) });
    const sent = leaving && safe(() => navigator.sendBeacon("/api/events", new Blob([body], { type: "application/json" })), false);
    if (!sent) fetch("/api/events", { method: "POST", headers: { "Content-Type": "application/json" }, body, keepalive: true }).catch(() => {});
  }
}

function push(e) {
  if (off()) return;
  queue.push(e);
  if (queue.length >= 20) flush();
  else if (!timer) timer = setTimeout(() => flush(), 4000);
}

function labelOf(el) {
  const text = el.getAttribute("data-track") || el.getAttribute("aria-label") || el.innerText || el.getAttribute("title") || el.getAttribute("alt") || "";
  return text.replace(/\s+/g, " ").trim().slice(0, 50) || el.tagName.toLowerCase();
}

// ── المشاكل ──
// زر أو رابط داخلي ضغطوه وما تغيّر شي في الصفحة خلال ثانية ونص. نستثني اللي طبيعي ما يغيّر الصفحة
// (رابط خارجي، تنزيل، اتصال، نموذج ناقص تنبّه عليه المتصفح).
const RESPONSIVE = "button,[role=button],a[href]";
function expectsChange(el) {
  if (!el.matches(RESPONSIVE) || el.closest("[data-nostuck]")) return false;
  if (el.matches("a[download],a[target=_blank]")) return false;
  if (el.tagName === "A") {
    const href = el.getAttribute("href") || "";
    if (/^(tel:|mailto:|sms:|javascript:)/i.test(href)) return false;
    if (safe(() => new URL(href, location.href).origin !== location.origin, true)) return false;
    // رابط للصفحة نفسها: طبيعي ما يتغير شي
    if (safe(() => new URL(href, location.href).href.split("#")[0] === location.href.split("#")[0] && !href.startsWith("#"), false)) return false;
  }
  const form = el.form ?? el.closest("form");
  if (form && el.matches("button:not([type=button]),[type=submit]") && !safe(() => form.checkValidity(), true)) return false;
  return true;
}

let clicks = []; // آخر النقرات (للضغط المتكرر)
// الصفحة قاعدة تنتقل لصفحة ثانية (تحميل كامل): الصفحة الحالية تبقى ظاهرة لين يرد السيرفر، وهذا مو خلل
let leaving = false;
// ضغطتين أو ثلاث على نص = تحديد للنسخ، مو عصبية
const selecting = () => safe(() => String(getSelection()?.toString() ?? "").trim().length > 0, false);
const reported = new Map(); // ما نكرر نفس البلاغ خلال ٥ ثواني
function report(e) {
  const key = `${e.kind}|${e.path}|${e.label}`;
  const now = Date.now();
  if (now - (reported.get(key) ?? 0) < 5000) return;
  reported.set(key, now);
  push(e);
  // المشاكل قليلة ومهمة: نرسلها بعد لحظة بدل ما ننتظر الدفعة
  if (queue.length) {
    clearTimeout(timer);
    timer = setTimeout(() => flush(), 300);
  }
}

function watchResponse(el, p, label, ev) {
  const href = location.href;
  const sy = scrollY;
  let changed = false;
  const mo = new MutationObserver(() => {
    changed = true;
    mo.disconnect();
  });
  mo.observe(document.body, { subtree: true, childList: true, attributes: true, characterData: true });
  setTimeout(() => {
    mo.disconnect();
    // رابط ما اعترضه موقعنا = المتصفح يحمّل الصفحة الجديدة كاملة، والقديمة تبقى لين يرد السيرفر
    const fullLoad = el.tagName === "A" && !ev.defaultPrevented;
    if (changed || leaving || fullLoad || selecting() || location.href !== href || Math.abs(scrollY - sy) > 4 || document.visibilityState !== "visible") return;
    report({ kind: rageAt(ev) ? "rage" : "stuck", path: p, label });
  }, 1500);
}

// ٣ نقرات أو أكثر في نفس المكان خلال ثانية
function rageAt(ev) {
  const now = ev.timeStamp;
  return clicks.filter((c) => now - c.t < 1200 && Math.hypot(c.x - ev.clientX, c.y - ev.clientY) < 40).length >= 3;
}

const seenErrors = new Set();
function logError(message) {
  const msg = String(message ?? "").replace(/\s+/g, " ").trim().slice(0, 80);
  // أخطاء ما نقدر نسوي فيها شي (إضافات المتصفح، سكربتات خارجية)
  if (!msg || /ResizeObserver loop|^Script error\.?$|extension:\/\//i.test(msg) || seenErrors.has(msg)) return;
  seenErrors.add(msg);
  const p = path();
  if (!p.startsWith("/admin")) report({ kind: "error", path: p, label: msg });
}

// يُستدعى من api.js: السيرفر ما رد أو رد بخطأ من عنده (مو خطأ من العميل مثل رقم سري غلط)
export function logRequestFailure(apiPath, status) {
  const p = path();
  if (p.startsWith("/admin") || String(apiPath).startsWith("/api/admin")) return;
  report({ kind: "fail", path: p, label: `${status || "بدون اتصال"} ${String(apiPath).split("?")[0].replace(/\d{4,}/g, "…")}`.slice(0, 80) });
}

// ── سجل الأخطاء (لوحة التحكم ← الأخطاء) ──
// أي رسالة خطأ تظهر للعميل (عنصر role=alert) في أي صفحة غير لوحة التحكم، ومعها الخطأ التقني ونوع الملف وحجمه.
// ونتيجة كل تشغيل ناجح للأداة: الحجم قبل وبعد والوقت. ما نرسل اسم الملف ولا محتواه.
let diagQueue = [];
let diagTimer = null;
let lastFile = null; // آخر ملف اختاره في الأداة: النوع والحجم وعدد الملفات ووقت الاختيار
let lastTech = null; // آخر خطأ تقني { code, at }
const shownAlerts = new Map();

function flushDiag(leaving = false) {
  clearTimeout(diagTimer);
  diagTimer = null;
  if (!diagQueue.length) return;
  const vid = safe(() => localStorage.getItem("satr-vid"));
  const body = JSON.stringify({ vid, items: diagQueue.splice(0, 20) });
  const sent = leaving && safe(() => navigator.sendBeacon("/api/diag", new Blob([body], { type: "application/json" })), false);
  if (!sent) fetch("/api/diag", { method: "POST", headers: { "Content-Type": "application/json" }, body, keepalive: true }).catch(() => {});
}

function pushDiag(item) {
  if (off()) return;
  diagQueue.push(item);
  if (!diagTimer) diagTimer = setTimeout(() => flushDiag(), 800);
}

function fileFields() {
  return lastFile ? { fileType: lastFile.type, fileSize: lastFile.size, files: lastFile.files, pages: lastFile.pages ?? null } : {};
}

export function reportShownError(message) {
  const p = path();
  const msg = String(message ?? "").replace(/\s+/g, " ").trim().slice(0, 200);
  if (!msg || p.startsWith("/admin")) return;
  const key = `${p}|${msg}`;
  const now = Date.now();
  if (now - (shownAlerts.get(key) ?? 0) < 4000) return;
  shownAlerts.set(key, now);
  const tech = lastTech && now - lastTech.at < 8000 ? lastTech.code : null;
  const code = tech && tech !== msg ? tech : null;
  pushDiag({ type: "error", path: p, message: msg, code, ...fileFields() });
}

function watchAlerts() {
  const check = (el) => {
    if (!(el instanceof Element)) return;
    const alerts = el.matches("[role=alert]") ? [el] : el.querySelectorAll("[role=alert]");
    for (const a of alerts) if (!a.closest("[data-noreport]")) reportShownError(a.textContent);
  };
  new MutationObserver((records) => {
    for (const r of records) {
      if (r.type === "childList") r.addedNodes.forEach(check);
      const host = (r.target instanceof Element ? r.target : r.target.parentElement)?.closest?.("[role=alert]");
      if (host && r.type !== "attributes") reportShownError(host.textContent);
      else if (r.type === "attributes" && r.target instanceof Element && r.attributeName === "role") check(r.target);
    }
  }).observe(document.body, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ["role"] });
}

function noteFile(files) {
  const list = [...(files ?? [])];
  if (!list.length) return;
  lastFile = { type: list[0].type || (list[0].name?.split(".").pop() ?? "").slice(0, 10), size: list.reduce((s, f) => s + (f.size || 0), 0), files: list.length, at: Date.now(), path: path() };
}

function toolDone(info) {
  const p = path();
  if (!isToolPage(p)) return;
  const sameTool = lastFile && lastFile.path === p;
  pushDiag({
    type: "ok",
    path: p,
    inSize: sameTool ? lastFile.size : null,
    outSize: info?.outSize ?? null,
    ms: sameTool ? Date.now() - lastFile.at : null,
    fileType: sameTool ? lastFile.type : null,
  });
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
      const label = el ? (PRIVATE.test(p) ? el.tagName.toLowerCase() : labelOf(el)) : null;
      // بدون اسم = نقرة على شي مو زر (تفيد نعرف وين الناس تظن فيه رابط)
      push({ kind: "click", path: p, x, y, label });
      clicks = clicks.filter((c) => ev.timeStamp - c.t < 1200);
      clicks.push({ t: ev.timeStamp, x: ev.clientX, y: ev.clientY });
      // Ctrl/Cmd/Shift أو زر الماوس الأوسط = فتح في تبويب جديد، فطبيعي الصفحة ما تتغير
      const newTab = ev.ctrlKey || ev.metaKey || ev.shiftKey || ev.button !== 0;
      if (el && !newTab && expectsChange(el)) watchResponse(el, p, label, ev);
      else if (!el && rageAt(ev)) {
        // ننتظر لحظة: لو طلع النص محدد فهو تحديد للنسخ مو عصبية
        setTimeout(() => !selecting() && !leaving && report({ kind: "rage", path: p, label: null }), 50);
      }
    },
    { capture: true, passive: true },
  );
  // بداية استخدام أداة: اختيار ملف، سحب ملف، أو كتابة في حقل
  const onToolInput = (ev) => {
    const el = ev.target;
    if (el instanceof HTMLInputElement && el.type === "file") noteFile(el.files);
    if (ev.type === "drop") noteFile(ev.dataTransfer?.files);
    if (ev.type === "drop" || (el instanceof HTMLInputElement && el.type === "file") || (ev.type === "input" && el instanceof Element && el.matches("input,textarea,[contenteditable]"))) trackTool("start");
  };
  document.addEventListener("change", onToolInput, { capture: true, passive: true });
  document.addEventListener("input", onToolInput, { capture: true, passive: true });
  document.addEventListener("drop", onToolInput, { capture: true, passive: true });
  addEventListener("satr-tool", (e) => {
    const d = e.detail;
    const stage = typeof d === "string" ? d : d?.stage;
    trackTool(stage);
    // ملف جاي من «ارمِ أي ملف» في /tools: نربطه بالأداة اللي انفتحت
    if (stage === "start" && lastFile?.path === "/tools" && Date.now() - lastFile.at < 60_000) lastFile.path = path();
    if (stage === "done") toolDone(typeof d === "object" ? d : null);
  });
  addEventListener("satr-tool-error", (e) => (lastTech = { code: String(e.detail ?? "").slice(0, 300), at: Date.now() }));
  addEventListener("satr-tool-info", (e) => lastFile && e.detail?.pages && (lastFile.pages = e.detail.pages));
  addEventListener("satr-tool-shown", (e) => reportShownError(e.detail));
  watchAlerts();
  addEventListener("error", (e) => logError(e.message || e.error?.message));
  addEventListener("unhandledrejection", (e) => logError(e.reason?.message ?? e.reason));
  addEventListener("pagehide", () => {
    leaving = true;
    flush(true);
    flushDiag(true);
  });
  addEventListener("pageshow", () => (leaving = false));
  document.addEventListener("visibilitychange", () => document.visibilityState === "hidden" && (flush(true), flushDiag(true)));
}

// ── أدوات الطالب: مين بدأ يستخدم الأداة ومين كمّل لين نزّل الناتج ──
// «بدأ» = اختار ملف أو سحبه أو كتب في الأداة. «كمّل» = نزّل الناتج (أو فتح الطباعة في السيرة).
// ما نرسل اسم الملف ولا أي شي انكتب، بس المرحلة.
const toolMarks = new Map();
const isToolPage = (p) => /^\/tools\/./.test(p) && p !== "/tools/pdf";
export function trackTool(stage) {
  const p = path();
  if (!isToolPage(p) || (stage !== "start" && stage !== "done")) return;
  const key = `${p}|${stage}`;
  const now = Date.now();
  // «بدأ» مرة وحدة لكل صفحة، و«كمّل» نسمح بتكراره بعد ٥ ثواني (كل تنزيل)
  if (toolMarks.has(key) && (stage === "start" || now - toolMarks.get(key) < 5000)) return;
  toolMarks.set(key, now);
  push({ kind: "tool", path: p, label: stage });
  if (stage === "done") {
    clearTimeout(timer);
    timer = setTimeout(() => flush(), 300);
  }
}

export const logAddToCart = (product, color) => push({ kind: "add", path: path(), product, color: color || null });
