// سجل الأخطاء (لوحة التحكم ← الأخطاء): أي خطأ يطلع للطالب في الأدوات، وأخطاء السيرفر، ونتيجة كل تشغيل ناجح
// (الحجم قبل وبعد والوقت) عشان نعرف وين الأدوات تفشل أو ما تسوي فرق.
// ما نحفظ الملفات ولا أسماءها ولا اللي ينكتب: نوع الملف وحجمه وعدد صفحاته والرسالة والكود التقني بس.
import { db } from "./db.js";
import { deviceOf } from "./analytics.js";
import { ALL_TOOL_PAGES } from "../shared/tools.js";

db.exec(`
  CREATE TABLE IF NOT EXISTS error_log (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    at TEXT NOT NULL,
    day TEXT NOT NULL,
    source TEXT NOT NULL,          -- tool | server
    path TEXT NOT NULL,
    message TEXT NOT NULL,
    code TEXT,
    file_type TEXT,
    file_size INTEGER,
    pages INTEGER,
    files INTEGER,
    device TEXT,
    browser TEXT,
    visitor TEXT
  );
  CREATE INDEX IF NOT EXISTS error_log_day ON error_log(day, source);
  CREATE TABLE IF NOT EXISTS tool_results (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    at TEXT NOT NULL,
    day TEXT NOT NULL,
    path TEXT NOT NULL,
    in_size INTEGER,
    out_size INTEGER,
    ms INTEGER,
    file_type TEXT,
    device TEXT,
    visitor TEXT
  );
  CREATE INDEX IF NOT EXISTS tool_results_day ON tool_results(day, path);
`);

const day = (d = new Date()) => new Date(d.getTime() + 3 * 3600_000).toISOString().slice(0, 10);
const text = (v, max) => {
  const s = String(v ?? "").replace(/[\u0000-\u001f\u007f]+/g, " ").replace(/\s+/g, " ").trim();
  return s ? s.slice(0, max) : null;
};
// نشيل أي اسم ملف أو رقم طويل لو وصل بالغلط
const scrub = (v, max) => text(String(v ?? "").replace(/«[^»]*»/g, "«…»").replace(/\d{6,}/g, "…").replace(/[\w.-]+@[\w.-]+/g, "…"), max);
const int = (v, max) => {
  if (v == null || v === "") return null;
  const n = Math.round(Number(v));
  return Number.isFinite(n) && n >= 0 && n <= max ? n : null;
};
const mime = (v) => (/^[\w.+-]+\/[\w.+-]+$/.test(String(v ?? "")) ? String(v).slice(0, 80) : text(v, 20));

export function browserOf(ua = "") {
  const os = /iPhone|iPad|iPod/i.test(ua) ? "iOS" : /Android/i.test(ua) ? "Android" : /Windows/i.test(ua) ? "Windows" : /Mac OS X/i.test(ua) ? "Mac" : /Linux/i.test(ua) ? "Linux" : "";
  const br = /SamsungBrowser/i.test(ua) ? "Samsung" : /EdgA?\//i.test(ua) ? "Edge" : /CriOS|Chrome\//i.test(ua) ? "Chrome" : /FxiOS|Firefox\//i.test(ua) ? "Firefox" : /Safari\//i.test(ua) ? "Safari" : "";
  const inApp = /Instagram|FBAN|FBAV|Snapchat|TikTok|Line\//i.test(ua) ? " (داخل تطبيق)" : "";
  return [os, br].filter(Boolean).join(" · ") + inApp || "غير معروف";
}

const alerted = new Map(); // اليوم ← الأخطاء اللي نبّهنا عليها
export const ERROR_ALERT_VISITORS = 3;

// من المتصفح: أخطاء الأدوات ونتائجها. يرجّع الأخطاء اللي وصلت اليوم لـ٣ زوار (للتنبيه مرة وحدة)
export function recordClientDiag({ vid, items, ua }) {
  const visitor = String(vid ?? "").replace(/[^a-zA-Z0-9_-]/g, "").slice(0, 40) || null;
  if (!Array.isArray(items)) return [];
  const at = new Date().toISOString();
  const today = day();
  const device = deviceOf(ua);
  const browser = browserOf(ua);
  const insErr = db.prepare("INSERT INTO error_log (at, day, source, path, message, code, file_type, file_size, pages, files, device, browser, visitor) VALUES (?, ?, 'tool', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)");
  const insOk = db.prepare("INSERT INTO tool_results (at, day, path, in_size, out_size, ms, file_type, device, visitor) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)");
  const fresh = new Map();
  for (const it of items.slice(0, 20)) {
    const path = text(String(it?.path ?? "").split("?")[0], 120);
    if (!path || !path.startsWith("/") || path.startsWith("/admin")) continue;
    if (it.type === "ok") {
      if (!/^\/tools\/./.test(path)) continue;
      insOk.run(at, today, path, int(it.inSize, 2e9), int(it.outSize, 2e9), int(it.ms, 36e5), mime(it.fileType), device, visitor);
      continue;
    }
    if (it.type !== "error") continue;
    const message = scrub(it.message, 200);
    if (!message) continue;
    insErr.run(at, today, path, message, scrub(it.code, 300), mime(it.fileType), int(it.fileSize, 2e9), int(it.pages, 1e5), int(it.files, 1e3), device, browser, visitor);
    fresh.set(`${path}|${message}`, { path, message });
  }
  if (Math.random() < 0.01) {
    const old = day(new Date(Date.now() - 180 * 86400_000));
    db.prepare("DELETE FROM error_log WHERE day < ?").run(old);
    db.prepare("DELETE FROM tool_results WHERE day < ?").run(old);
  }
  if (!fresh.size) return [];
  if (!alerted.has(today)) {
    alerted.clear();
    alerted.set(today, new Set());
  }
  const done = alerted.get(today);
  const count = db.prepare("SELECT COUNT(DISTINCT visitor) n FROM error_log WHERE day = ? AND source = 'tool' AND path = ? AND message = ?");
  const out = [];
  for (const [key, e] of fresh) {
    if (done.has(key)) continue;
    const n = count.get(today, e.path, e.message).n;
    if (n >= ERROR_ALERT_VISITORS) {
      done.add(key);
      out.push({ ...e, visitors: n });
    }
  }
  return out;
}

// من السيرفر: أي رد ٥xx، وفشل تحويل الملفات (مع رسالة LibreOffice)
export function logServerError({ path, status, message, code, ua }) {
  try {
    db.prepare("INSERT INTO error_log (at, day, source, path, message, code, device, browser) VALUES (?, ?, 'server', ?, ?, ?, ?, ?)").run(
      new Date().toISOString(),
      day(),
      text(String(path ?? "").split("?")[0].replace(/\d{4,}/g, "…"), 120) ?? "/",
      scrub(message, 200) ?? "خطأ",
      text([status, code].filter(Boolean).join(" "), 300),
      ua ? deviceOf(ua) : null,
      ua ? browserOf(ua) : null,
    );
  } catch {
    /* السجل ما يطيّح السيرفر */
  }
}

const errKey = (source, path, message) => `err|${source}|${path}|${message}`;

export function solveError({ source, path, message }) {
  if (!["tool", "server"].includes(source) || typeof path !== "string" || typeof message !== "string") return false;
  db.prepare("INSERT INTO problems_solved (key, at) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET at = excluded.at").run(errKey(source, path.slice(0, 120), message.slice(0, 200)), new Date().toISOString());
  return true;
}

const fromDay = (days) => day(new Date(Date.now() - (Math.min(Math.max(Number(days) || 30, 1), 365) - 1) * 86400_000));

export function errorStats(days = 30) {
  const from = fromDay(days);
  const groups = db
    .prepare(
      `SELECT e.source, e.path, e.message, COUNT(*) n, COUNT(DISTINCT IFNULL(e.visitor, e.id)) visitors,
         SUM(e.device = 'mobile') mobile, MAX(e.at) last, MIN(e.at) first
       FROM error_log e LEFT JOIN problems_solved s ON s.key = 'err|' || e.source || '|' || e.path || '|' || e.message
       WHERE e.day >= ? AND (s.at IS NULL OR e.at > s.at)
       GROUP BY e.source, e.path, e.message ORDER BY visitors DESC, last DESC LIMIT 80`,
    )
    .all(from);
  const samples = db.prepare(
    `SELECT at, code, file_type fileType, file_size fileSize, pages, files, device, browser FROM error_log
     WHERE day >= ? AND source = ? AND path = ? AND message = ? ORDER BY id DESC LIMIT 8`,
  );
  const names = new Map(ALL_TOOL_PAGES.map((t) => [t.path, t.name]));
  const errors = groups.map((g) => ({ ...g, name: names.get(g.path) ?? null, samples: samples.all(from, g.source, g.path, g.message) }));

  // لكل أداة: كم بدأ وكم كمّل (من سلوك العملاء) وكم فشل، والوقت والحجم
  const started = new Map(
    db
      .prepare("SELECT path, COUNT(DISTINCT visitor) started, COUNT(DISTINCT CASE WHEN label = 'done' THEN visitor END) done FROM events WHERE day >= ? AND kind = 'tool' GROUP BY path")
      .all(from)
      .map((r) => [r.path, r]),
  );
  const failed = new Map(db.prepare("SELECT path, COUNT(DISTINCT IFNULL(visitor, id)) n, COUNT(*) times FROM error_log WHERE day >= ? AND source = 'tool' GROUP BY path").all(from).map((r) => [r.path, r]));
  const results = new Map(
    db
      .prepare(
        `SELECT path, COUNT(*) runs, CAST(AVG(ms) AS INTEGER) avgMs, MAX(ms) maxMs,
           SUM(in_size) inTotal, SUM(out_size) outTotal,
           SUM(CASE WHEN in_size > 0 AND out_size >= in_size * 0.95 THEN 1 ELSE 0 END) noGain,
           SUM(CASE WHEN in_size > 0 AND out_size IS NOT NULL THEN 1 ELSE 0 END) sized
         FROM tool_results WHERE day >= ? GROUP BY path`,
      )
      .all(from)
      .map((r) => [r.path, r]),
  );
  const paths = new Set([...started.keys(), ...failed.keys(), ...results.keys()]);
  const tools = [...paths]
    .filter((p) => /^\/tools\/./.test(p))
    .map((path) => {
      const s = started.get(path);
      const f = failed.get(path);
      const r = results.get(path);
      const st = Math.max(s?.started ?? 0, (s?.done ?? 0) + (f?.n ?? 0));
      return {
        path,
        name: names.get(path) ?? path,
        started: st,
        done: s?.done ?? 0,
        failed: f?.n ?? 0,
        failTimes: f?.times ?? 0,
        left: Math.max(0, st - (s?.done ?? 0) - (f?.n ?? 0)),
        runs: r?.runs ?? 0,
        avgMs: r?.avgMs ?? null,
        maxMs: r?.maxMs ?? null,
        inTotal: r?.inTotal ?? 0,
        outTotal: r?.outTotal ?? 0,
        noGain: r?.noGain ?? 0,
        sized: r?.sized ?? 0,
      };
    })
    .sort((a, b) => b.failed - a.failed || b.started - a.started);
  return { days: Number(days) || 30, errors, tools };
}
