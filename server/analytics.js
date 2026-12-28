import { db } from "./db.js";
import { ALL_TOOL_PAGES } from "../shared/tools.js";

// إحصائيات الزوار الداخلية (بدون خدمات خارجية): ما نخزّن IP ولا بيانات شخصية، بس رقم عشوائي للمتصفح.
const BOT = /bot|crawl|spider|slurp|facebookexternalhit|preview|headless|lighthouse|pingdom|uptime|monitor|curl|wget|python|axios|node-fetch/i;

export const isBot = (ua = "") => !ua || BOT.test(ua);
export const deviceOf = (ua = "") => (/iPad|Tablet/i.test(ua) ? "tablet" : /Mobi|iPhone|Android/i.test(ua) ? "mobile" : "desktop");

// توقيت السعودية (+٣) عشان «اليوم» يطابق يومك
const day = (d = new Date()) => new Date(d.getTime() + 3 * 3600_000).toISOString().slice(0, 10);

const SOURCES = [
  [/(^|\.)instagram\.com$|^l\.instagram\.com$/, "إنستقرام"],
  [/(^|\.)tiktok\.com$/, "تيك توك"],
  [/(^|\.)snapchat\.com$|^t\.snapchat\.com$/, "سناب شات"],
  [/(^|\.)(x\.com|twitter\.com|t\.co)$/, "إكس (تويتر)"],
  [/(^|\.)facebook\.com$|^l\.facebook\.com$|^fb\.me$|(^|\.)fb\.com$/, "فيسبوك"],
  [/(^|\.)youtube\.com$|^youtu\.be$/, "يوتيوب"],
  [/(^|\.)(google)\.[a-z.]+$/, "جوجل"],
  [/(^|\.)bing\.com$/, "بنق"],
  [/(^|\.)(wa\.me|whatsapp\.com)$/, "واتساب"],
  [/(^|\.)(t\.me|telegram\.org)$/, "تيليجرام"],
  [/(^|\.)linkedin\.com$|^lnkd\.in$/, "لينكدإن"],
];
const UTM = { instagram: "إنستقرام", ig: "إنستقرام", tiktok: "تيك توك", snapchat: "سناب شات", snap: "سناب شات", google: "جوجل", x: "إكس (تويتر)", twitter: "إكس (تويتر)", facebook: "فيسبوك", fb: "فيسبوك", youtube: "يوتيوب", whatsapp: "واتساب", telegram: "تيليجرام", email: "بريد", sms: "رسائل SMS" };

function classify({ ref, utmSource, selfHost }) {
  const utm = String(utmSource ?? "").trim().toLowerCase().slice(0, 40);
  let host = "";
  try {
    host = ref ? new URL(ref).hostname.toLowerCase() : "";
  } catch {}
  if (host && host === selfHost) host = "";
  if (utm) return { source: UTM[utm] ?? utm, host };
  if (!host) return { source: "مباشر", host: "" };
  for (const [re, name] of SOURCES) if (re.test(host)) return { source: name, host };
  return { source: "مواقع أخرى", host };
}

export function recordVisit({ vid, path, entry, isNew, ref, utmSource, utmCampaign, ua, selfHost }) {
  const visitor = String(vid ?? "").replace(/[^a-zA-Z0-9_-]/g, "").slice(0, 40);
  if (visitor.length < 8) return false;
  const cleanPath = String(path ?? "/").split("?")[0].slice(0, 120) || "/";
  if (cleanPath.startsWith("/admin")) return false;
  const s = entry ? classify({ ref, utmSource, selfHost }) : { source: null, host: null };
  db.prepare("INSERT INTO visits (at, day, visitor, path, entry, is_new, source, ref_host, campaign, device) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)").run(
    new Date().toISOString(), day(), visitor, cleanPath, entry ? 1 : 0, isNew ? 1 : 0, s.source, s.host || null, entry ? String(utmCampaign ?? "").trim().slice(0, 60) || null : null, deviceOf(ua),
  );
  // نحذف اللي أقدم من ١٨ شهر
  if (Math.random() < 0.01) db.prepare("DELETE FROM visits WHERE day < ?").run(day(new Date(Date.now() - 540 * 86400_000)));
  return true;
}

export function visitorStats(days = 30) {
  const n = Math.min(Math.max(Number(days) || 30, 1), 365);
  const from = day(new Date(Date.now() - (n - 1) * 86400_000));
  const one = (sql, ...a) => db.prepare(sql).get(...a);
  const all = (sql, ...a) => db.prepare(sql).all(...a);
  const sum = one(
    `SELECT COUNT(DISTINCT visitor) visitors, COUNT(*) views, COUNT(DISTINCT CASE WHEN is_new=1 THEN visitor END) newVisitors, SUM(entry) sessions FROM visits WHERE day >= ?`,
    from,
  );
  const today = day();
  const yesterday = day(new Date(Date.now() - 86400_000));
  const dayVisitors = (d) => one("SELECT COUNT(DISTINCT visitor) c FROM visits WHERE day = ?", d).c;
  const dailyRows = all("SELECT day, COUNT(DISTINCT visitor) visitors, COUNT(*) views FROM visits WHERE day >= ? GROUP BY day", from);
  const byDay = new Map(dailyRows.map((r) => [r.day, r]));
  const daily = [];
  for (let i = n - 1; i >= 0; i--) {
    const d = day(new Date(Date.now() - i * 86400_000));
    daily.push({ day: d, visitors: byDay.get(d)?.visitors ?? 0, views: byDay.get(d)?.views ?? 0 });
  }
  return {
    days: n,
    now: one("SELECT COUNT(DISTINCT visitor) c FROM visits WHERE at >= ?", new Date(Date.now() - 5 * 60_000).toISOString()).c,
    today: dayVisitors(today),
    yesterday: dayVisitors(yesterday),
    summary: { visitors: sum.visitors ?? 0, views: sum.views ?? 0, newVisitors: sum.newVisitors ?? 0, sessions: sum.sessions ?? 0 },
    daily,
    sources: all(`SELECT source, COUNT(*) sessions, COUNT(DISTINCT visitor) visitors FROM visits WHERE day >= ? AND entry = 1 GROUP BY source ORDER BY sessions DESC LIMIT 12`, from),
    referrers: all(`SELECT ref_host host, COUNT(*) sessions FROM visits WHERE day >= ? AND entry = 1 AND ref_host IS NOT NULL AND source = 'مواقع أخرى' GROUP BY ref_host ORDER BY sessions DESC LIMIT 8`, from),
    campaigns: all(`SELECT campaign, source, COUNT(*) sessions FROM visits WHERE day >= ? AND entry = 1 AND campaign IS NOT NULL GROUP BY campaign, source ORDER BY sessions DESC LIMIT 8`, from),
    pages: all(`SELECT path, COUNT(*) views, COUNT(DISTINCT visitor) visitors FROM visits WHERE day >= ? GROUP BY path ORDER BY views DESC LIMIT 12`, from),
    devices: all(`SELECT device, COUNT(DISTINCT visitor) visitors FROM visits WHERE day >= ? GROUP BY device ORDER BY visitors DESC`, from),
  };
}

// ── سلوك العملاء: النقرات والإضافة للسلة (بدون بيانات شخصية: رقم المتصفح العشوائي فقط) ──
const clean = (v, max) => {
  const s = String(v ?? "").replace(/\s+/g, " ").trim().slice(0, max);
  return s || null;
};
const frac = (v) => {
  const n = Number(v);
  return Number.isFinite(n) && n >= 0 && n <= 1 ? Math.round(n * 10000) / 10000 : null;
};

const PROBLEMS = ["stuck", "rage", "error", "fail"];
const KINDS = new Set(["click", "add", "tool", ...PROBLEMS]);
const alerted = new Map(); // اليوم ← المشاكل اللي نبّهنا عليها (ما نكرر التنبيه)
export const PROBLEM_ALERT_VISITORS = 3;

// يرجّع المشاكل اللي وصلت اليوم لـ ٣ زوار مختلفين (عشان ننبّه صاحب المتجر مرة وحدة)
export function recordEvents({ vid, events, ua }) {
  const visitor = String(vid ?? "").replace(/[^a-zA-Z0-9_-]/g, "").slice(0, 40);
  if (visitor.length < 8 || !Array.isArray(events)) return [];
  const device = deviceOf(ua) === "desktop" ? "desktop" : "mobile";
  const at = new Date().toISOString();
  const today = day();
  const insert = db.prepare("INSERT INTO events (at, day, visitor, kind, path, label, product_id, color, x, y, device) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)");
  const problems = new Map();
  for (const e of events.slice(0, 40)) {
    const kind = KINDS.has(e?.kind) ? e.kind : null;
    const path = clean(String(e?.path ?? "").split("?")[0], 120);
    if (!kind || !path || path.startsWith("/admin")) continue;
    // أدوات الطالب: المرحلة بس (بدأ أو كمّل) وفي صفحات الأدوات فقط
    if (kind === "tool" && (!/^\/tools\/./.test(path) || (e.label !== "start" && e.label !== "done"))) continue;
    // نشيل أي رقم طويل (جوال، رقم طلب) لو وصل بالغلط
    const label = kind === "add" ? null : clean(String(e.label ?? "").replace(/\d{4,}/g, "…"), kind === "error" || kind === "fail" ? 80 : 50);
    const click = kind === "click";
    insert.run(at, today, visitor, kind, path, label, kind === "add" ? clean(e.product, 60) : null, kind === "add" ? clean(e.color, 30) : null, click ? frac(e.x) : null, click ? frac(e.y) : null, device);
    if (PROBLEMS.includes(kind)) problems.set(`${kind}|${path}|${label ?? ""}`, { kind, path, label });
  }
  if (Math.random() < 0.01) db.prepare("DELETE FROM events WHERE day < ?").run(day(new Date(Date.now() - 180 * 86400_000)));
  if (!problems.size) return [];
  if (!alerted.has(today)) {
    alerted.clear();
    alerted.set(today, new Set());
  }
  const done = alerted.get(today);
  const count = db.prepare("SELECT COUNT(DISTINCT visitor) n FROM events WHERE day = ? AND kind = ? AND path = ? AND label IS ?");
  const out = [];
  for (const [key, p] of problems) {
    if (done.has(key)) continue;
    const n = count.get(today, p.kind, p.path, p.label).n;
    if (n >= PROBLEM_ALERT_VISITORS) {
      done.add(key);
      out.push({ ...p, visitors: n });
    }
  }
  return out;
}

// المشاكل اللي واجهها العملاء، مرتبة بعدد الناس اللي واجهوها
// اللي انحل ما يظهر، إلا لو رجع بعد ما علّمناه (ونحسب بس المرات الجديدة)
const problemKey = (kind, path, label) => `${kind}|${path}|${label ?? ""}`;
function problemStats(from) {
  return db
    .prepare(
      `SELECT e.kind, e.path, e.label, COUNT(*) n, COUNT(DISTINCT e.visitor) visitors, SUM(e.device = 'mobile') mobile, MAX(e.at) last
       FROM events e LEFT JOIN problems_solved s ON s.key = e.kind || '|' || e.path || '|' || IFNULL(e.label, '')
       WHERE e.day >= ? AND e.kind IN (${PROBLEMS.map(() => "?").join(",")}) AND (s.at IS NULL OR e.at > s.at)
       GROUP BY e.kind, e.path, e.label ORDER BY visitors DESC, n DESC LIMIT 40`,
    )
    .all(from, ...PROBLEMS);
}

export const siteProblems = (days = 30) => problemStats(fromDay(days));

export function solveProblem({ kind, path, label }) {
  if (!PROBLEMS.includes(kind) || typeof path !== "string" || !path) return false;
  db.prepare("INSERT INTO problems_solved (key, at) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET at = excluded.at").run(problemKey(kind, path.slice(0, 120), label ? String(label).slice(0, 80) : null), new Date().toISOString());
  return true;
}

// أدوات الطالب: لكل أداة كم واحد فتحها، كم بدأ (اختار ملف أو كتب)، وكم كمّل لين نزّل الناتج.
// اللي نزّل محسوب إنه بدأ حتى لو ما وصلنا حدث البداية.
function toolStats(from) {
  const names = new Map(ALL_TOOL_PAGES.filter((t) => t.path.startsWith("/tools/") && t.path !== "/tools/pdf").map((t) => [t.path, t.name]));
  const visits = new Map(db.prepare("SELECT path, COUNT(DISTINCT visitor) n, COUNT(DISTINCT CASE WHEN device = 'desktop' THEN visitor END) desktop FROM visits WHERE day >= ? AND path LIKE '/tools/%' GROUP BY path").all(from).map((r) => [r.path, r]));
  const ev = db
    .prepare(
      `SELECT path, COUNT(DISTINCT visitor) started, COUNT(DISTINCT CASE WHEN label = 'done' THEN visitor END) done,
         SUM(label = 'done') downloads, COUNT(DISTINCT CASE WHEN label = 'done' AND device = 'desktop' THEN visitor END) doneDesktop
       FROM events WHERE day >= ? AND kind = 'tool' GROUP BY path`,
    )
    .all(from);
  const byPath = new Map(ev.map((r) => [r.path, r]));
  return [...names]
    .map(([path, name]) => {
      const v = visits.get(path);
      const e = byPath.get(path);
      return { path, name, visitors: v?.n ?? 0, desktop: v?.desktop ?? 0, started: e?.started ?? 0, done: e?.done ?? 0, downloads: e?.downloads ?? 0, doneDesktop: e?.doneDesktop ?? 0 };
    })
    .filter((r) => r.visitors || r.started)
    .sort((a, b) => b.done - a.done || b.visitors - a.visitors);
}

const fromDay = (days) => day(new Date(Date.now() - (Math.min(Math.max(Number(days) || 30, 1), 365) - 1) * 86400_000));

// وش اختار العميل: لكل منتج كم واحد شافه، كم أضافه للسلة، وكم انباع، وأي الألوان
export function behaviorStats(days = 30, products = [], orders = []) {
  const from = fromDay(days);
  const all = (sql, ...a) => db.prepare(sql).all(...a);
  const views = new Map(all("SELECT substr(path, 10) id, COUNT(DISTINCT visitor) n FROM visits WHERE day >= ? AND path LIKE '/product/%' GROUP BY id", from).map((r) => [decodeURIComponent(r.id), r.n]));
  const adds = new Map(all("SELECT product_id id, COUNT(DISTINCT visitor) n FROM events WHERE day >= ? AND kind = 'add' GROUP BY product_id", from).map((r) => [r.id, r.n]));
  const addColors = all("SELECT product_id id, color, COUNT(*) n FROM events WHERE day >= ? AND kind = 'add' AND color IS NOT NULL GROUP BY product_id, color", from);
  const sold = new Map();
  const soldColors = new Map();
  const since = new Date(from + "T00:00:00+03:00").getTime();
  for (const o of orders) {
    if (o.status === "cancelled" || new Date(o.createdAt).getTime() < since) continue;
    for (const it of o.items ?? []) {
      sold.set(it.id, (sold.get(it.id) ?? 0) + it.qty);
      if (it.color) soldColors.set(`${it.id}|${it.color}`, (soldColors.get(`${it.id}|${it.color}`) ?? 0) + it.qty);
    }
  }
  const rows = products
    .map((p) => {
      const colors = new Map();
      for (const c of addColors) if (c.id === p.id) colors.set(c.color, { color: c.color, added: c.n, sold: 0 });
      for (const [k, q] of soldColors) {
        const [id, color] = k.split("|");
        if (id !== p.id) continue;
        colors.set(color, { color, added: colors.get(color)?.added ?? 0, sold: q });
      }
      return { id: p.id, name: p.name, views: views.get(p.id) ?? 0, adds: adds.get(p.id) ?? 0, sold: sold.get(p.id) ?? 0, colors: [...colors.values()].sort((a, b) => b.sold + b.added - (a.sold + a.added)) };
    })
    .filter((r) => r.views || r.adds || r.sold)
    .sort((a, b) => b.sold - a.sold || b.adds - a.adds || b.views - a.views);
  const clicks = all("SELECT label, path, COUNT(*) n FROM events WHERE day >= ? AND kind = 'click' AND label IS NOT NULL GROUP BY label, path ORDER BY n DESC LIMIT 15", from);
  const dead = all("SELECT path, COUNT(*) n FROM events WHERE day >= ? AND kind = 'click' AND label IS NULL GROUP BY path ORDER BY n DESC LIMIT 8", from);
  const pages = all("SELECT path, COUNT(*) n, SUM(device = 'mobile') mobile FROM events WHERE day >= ? AND kind = 'click' GROUP BY path ORDER BY n DESC LIMIT 20", from);
  return { days: Number(days) || 30, problems: problemStats(from), tools: toolStats(from), products: rows, clicks, dead, pages, names: Object.fromEntries(products.map((p) => [p.id, p.name])) };
}

// نقاط خريطة النقرات لصفحة وحدة
export function heatmapPoints(days, path, device) {
  const from = fromDay(days);
  return db
    .prepare("SELECT x, y, label IS NOT NULL hit FROM events WHERE day >= ? AND kind = 'click' AND path = ? AND device = ? AND x IS NOT NULL AND y IS NOT NULL ORDER BY id DESC LIMIT 5000")
    .all(from, String(path ?? "/").slice(0, 120), device === "desktop" ? "desktop" : "mobile");
}
