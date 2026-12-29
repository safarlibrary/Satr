import { db } from "./db.js";

// مراقب الأمان: يسجّل المحاولات المشبوهة (تخمين التوكن، فحص المسارات، ضغط الطلبات) وينبّه المالك عند التكرار.
// ما يحظر أحدًا تلقائيًا: كثير من الجوالات في السعودية تشترك بنفس الـIP، والحظر الآلي قد يمنع عملاء حقيقيين.
db.exec(`
  CREATE TABLE IF NOT EXISTS security_events (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    at INTEGER NOT NULL,
    kind TEXT NOT NULL,
    ip TEXT NOT NULL,
    detail TEXT NOT NULL DEFAULT ''
  );
  CREATE INDEX IF NOT EXISTS security_events_at ON security_events (at);
  CREATE TABLE IF NOT EXISTS security_alerts (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    at INTEGER NOT NULL,
    kind TEXT NOT NULL,
    title TEXT NOT NULL,
    body TEXT NOT NULL DEFAULT '',
    ip TEXT NOT NULL DEFAULT '',
    device_id INTEGER
  );
  CREATE TABLE IF NOT EXISTS security_alert_seen (
    alert_id INTEGER NOT NULL,
    device_id INTEGER NOT NULL,
    PRIMARY KEY (alert_id, device_id)
  );
`);

export const KINDS = {
  admin_login_fail: "محاولة دخول فاشلة للوحة",
  admin_login_ok: "دخول ناجح للوحة",
  admin_bad_token: "مفتاح إدارة غير صالح",
  scan: "فحص مسارات مشبوهة",
  rate_limited: "تجاوز حد الطلبات",
  track_fail: "تخمين رقم طلب",
};

// عند تكرار النوع من نفس الـIP خلال المدة نرسل تنبيه (مرة كل ساعة لنفس النوع والـIP)
const RULES = {
  admin_login_fail: { count: 5, windowMs: 15 * 60_000, text: "محاولات كثيرة فاشلة لدخول لوحة التحكم", advice: "اللي حصل: أحد يخمّن التوكن أو حساب Google. الدخول محدود بـ١٠ محاولات كل ١٥ دقيقة لنفس الـIP، فما يقدر يكمل بسرعة.\nوش تسوي: تأكد أن ADMIN_TOKEN طويل وعشوائي (٣٢ حرف وأكثر). إذا تشك أنه تسرّب: غيّره في .env وأعد تشغيل السيرفر." },
  admin_bad_token: { count: 10, windowMs: 15 * 60_000, text: "طلبات للوحة بمفتاح غير صالح", advice: "اللي حصل: أحد يرسل طلبات لمسارات الإدارة بمفتاح جهاز غلط أو ملغي. السيرفر يرفضها كلها.\nوش تسوي: ما يلزم شي إلا إذا تكررت. راجع الأجهزة في الإعدادات ← الأجهزة." },
  scan: { count: 8, windowMs: 10 * 60_000, text: "فحص مسارات مشبوهة (ملفات سرية، ووردبريس...)", advice: "اللي حصل: روبوت يدوّر على ثغرات معروفة (ملفات .env أو ووردبريس أو phpmyadmin). موقعنا ما فيها، والسيرفر يرد ٤٠٤ ولا يعطيه شي.\nوش تسوي: ما يلزم شي، هذا شائع على أي موقع. تأكد فقط أن ملف .env غير منشور." },
  rate_limited: { count: 30, windowMs: 10 * 60_000, text: "ضغط طلبات كبير", advice: "اللي حصل: نفس العنوان تجاوز حد الطلبات مرات كثيرة (ممكن روبوت، أو عملاء كثير على نفس الشبكة).\nوش تسوي: السيرفر يرفض الزايد تلقائيًا. إذا استمر وأثّر على الموقع، تقدر تحظر الـIP من Caddy أو الاستضافة." },
  track_fail: { count: 15, windowMs: 30 * 60_000, text: "تخمين أرقام طلبات", advice: "اللي حصل: أحد يجرّب أرقام طلبات وجوالات في صفحة التتبع. ما يطلع له شي إلا إذا تطابق الرقم والجوال، والتتبع محدود الطلبات.\nوش تسوي: ما يلزم شي إلا إذا تكرر كثير." },
};
// اللي يطلع نافذة تنبيه في لوحة التحكم (أي صفحة فيها). فحص المسارات وضغط الطلبات روبوتات شائعة،
// تبقى في تبويب الأمان والتيليجرام بس عشان النافذة ما تصير إزعاج.
const POPUP = new Set(["admin_login_fail", "admin_bad_token", "track_fail"]);
const COOLDOWN = 60 * 60_000;
const alerted = new Map();
let notifier = null;
export const setSecurityNotifier = (fn) => {
  notifier = fn;
};

const insert = db.prepare("INSERT INTO security_events (at, kind, ip, detail) VALUES (?, ?, ?, ?)");
const recentRows = db.prepare("SELECT at, detail FROM security_events WHERE kind = ? AND ip = ? AND at > ? ORDER BY id DESC LIMIT 5");
const countRecent = db.prepare("SELECT COUNT(*) AS n FROM security_events WHERE kind = ? AND ip = ? AND at > ?");

const insertAlert = db.prepare("INSERT INTO security_alerts (at, kind, title, body, ip, device_id) VALUES (?, ?, ?, ?, ?, ?)");
function raiseAlert(kind, title, body, ip, deviceId = null) {
  insertAlert.run(Date.now(), kind, title, body, ip, deviceId);
}

// deviceId: للدخول الناجح، رقم الجهاز اللي دخل (ما ننبّه الجهاز نفسه عن دخوله)
export function securityEvent(kind, ip, detail = "", { deviceId = null } = {}) {
  try {
    const now = Date.now();
    const where = String(ip || "unknown").slice(0, 64);
    insert.run(now, kind, where, String(detail).replace(/[\r\n]+/g, " ").slice(0, 200));
    if (kind === "admin_login_ok") {
      raiseAlert(kind, "دخول جديد للوحة التحكم", `الجهاز: ${detail}\nالعنوان (IP): ${where}\n\nإذا هذا أنت: ما يلزم شي.\nإذا ما كنت أنت: الإعدادات ← الأجهزة ← ألغِ الجهاز، وغيّر ADMIN_TOKEN.`, where, deviceId);
      return notifier?.(`🔐 دخول جديد للوحة التحكم\nالجهاز: ${detail}\nالعنوان (IP): ${where}\nالوقت: ${new Date(now).toLocaleString("ar-SA", { timeZone: "Asia/Riyadh" })}\n\nإذا هذا أنت: ما يلزم شي.\nإذا ما كنت أنت: لوحة التحكم ← الإعدادات ← الأجهزة ← ألغِ الجهاز، وغيّر ADMIN_TOKEN في .env وأعد تشغيل السيرفر.`, `🔐 دخول جديد للوحة التحكم — ${detail}`);
    }
    const rule = RULES[kind];
    if (!rule) return;
    const { n } = countRecent.get(kind, where, now - rule.windowMs);
    const key = `${kind}:${where}`;
    if (n >= rule.count && (alerted.get(key) ?? 0) < now - COOLDOWN) {
      alerted.set(key, now);
      const rows = recentRows.all(kind, where, now - rule.windowMs);
      const lines = rows.map((r) => `• ${new Date(r.at).toLocaleTimeString("ar-SA", { timeZone: "Asia/Riyadh" })}${r.detail ? ` — ${r.detail}` : ""}`);
      const text = [
        `🚨 ${rule.text}`,
        `العدد: ${n} مرة خلال ${Math.round(rule.windowMs / 60000)} دقيقة`,
        `العنوان (IP): ${where}`,
        "",
        `آخر ${rows.length} محاولات:`,
        ...lines,
        "",
        rule.advice,
        "",
        "كل التفاصيل: لوحة التحكم ← الأمان",
      ].join("\n");
      if (POPUP.has(kind)) raiseAlert(kind, rule.text, [`العدد: ${n} مرة خلال ${Math.round(rule.windowMs / 60000)} دقيقة`, `العنوان (IP): ${where}`, "", rule.advice].join("\n"), where);
      notifier?.(text, `🚨 تنبيه أمني: ${rule.text} — ${where}`);
    }
  } catch (error) {
    console.error(`[security] ${error.message}`);
  }
}

// مسارات يفحصها الروبوتات عادة. موقعنا ما فيها شي منها، فأي طلب لها مشبوه.
const SCAN = /(^|\/)(\.env|\.git|\.svn|\.ds_store|wp-(admin|login|content|includes)|wordpress|xmlrpc\.php|phpmyadmin|pma|adminer|cgi-bin|vendor\/phpunit|actuator|config\.(php|json|yml)|backup\.(sql|zip)|id_rsa)|\.\.\/|%2e%2e|\bunion\b.+\bselect\b|<script|etc\/passwd/i;
export function securityScan(req, res, next) {
  let target = req.originalUrl;
  try {
    target = decodeURIComponent(target);
  } catch {}
  if (SCAN.test(target) && !target.startsWith("/.well-known/")) {
    securityEvent("scan", req.ip, `${req.method} ${req.originalUrl.slice(0, 120)}`);
    return res.status(404).type("text/plain").send("Not found");
  }
  next();
}

export function securityReport(days = 7) {
  const since = Date.now() - Math.min(30, Math.max(1, Number(days) || 7)) * 86_400_000;
  const byKind = db.prepare("SELECT kind, COUNT(*) AS n, COUNT(DISTINCT ip) AS ips FROM security_events WHERE at > ? GROUP BY kind").all(since);
  const topIps = db.prepare("SELECT ip, COUNT(*) AS n, GROUP_CONCAT(DISTINCT kind) AS kinds, MAX(at) AS last FROM security_events WHERE at > ? AND kind != 'admin_login_ok' GROUP BY ip ORDER BY n DESC LIMIT 10").all(since);
  const recent = db.prepare("SELECT at, kind, ip, detail FROM security_events WHERE at > ? ORDER BY id DESC LIMIT 100").all(since);
  return { days: Math.round((Date.now() - since) / 86_400_000), kinds: KINDS, byKind, topIps, recent };
}

// تنبيهات النافذة لجهاز معيّن: آخر ٧ أيام (ومن وقت تسجيل الجهاز)، اللي ما شافها هذا الجهاز، وبدون تنبيه دخوله هو.
// كل جهاز يقفل تنبيهاته لحاله، عشان لو أحد دخل ما يقدر يخفي التنبيه عن جهازك.
export function alertsFor(deviceId, deviceCreatedAt) {
  const id = Number(deviceId) || 0;
  const since = Math.max(Date.now() - 7 * 86_400_000, Date.parse(deviceCreatedAt ?? "") || 0);
  return db
    .prepare(
      `SELECT id, at, kind, title, body, ip FROM security_alerts
       WHERE at > ? AND (device_id IS NULL OR device_id != ?)
       AND id NOT IN (SELECT alert_id FROM security_alert_seen WHERE device_id = ?)
       ORDER BY id DESC LIMIT 20`,
    )
    .all(since, id, id);
}
export function markAlertsSeen(deviceId, ids) {
  const id = Number(deviceId) || 0;
  const stmt = db.prepare("INSERT OR IGNORE INTO security_alert_seen (alert_id, device_id) VALUES (?, ?)");
  for (const a of ids.slice(0, 50)) if (Number.isInteger(a) && a > 0) stmt.run(a, id);
}

// نحذف السجلات الأقدم من ٣٠ يوم
const prune = () => {
  const old = Date.now() - 30 * 86_400_000;
  db.prepare("DELETE FROM security_events WHERE at < ?").run(old);
  db.prepare("DELETE FROM security_alert_seen WHERE alert_id IN (SELECT id FROM security_alerts WHERE at < ?)").run(old);
  db.prepare("DELETE FROM security_alerts WHERE at < ?").run(old);
};
prune();
setInterval(prune, 6 * 3_600_000).unref();
