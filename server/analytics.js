import { db } from "./db.js";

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
