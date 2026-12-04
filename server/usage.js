import { existsSync, readdirSync, statSync, statfsSync } from "node:fs";
import path from "node:path";
import { db, UPLOADS_DIR } from "./db.js";
import { ENV } from "./env.js";

// عدّاد استهلاك البيانات: نحسب البايتات اللي يرسلها ويستقبلها Node كل يوم (تنحفظ في قاعدة البيانات).
// ملاحظة: Caddy يضغط الردود (gzip/zstd) قبل ما تطلع من السيرفر، فالرقم هنا أعلى من اللي يحسبه مزوّد الاستضافة (غالبًا ٢-٤ أضعاف للنصوص).
db.exec(`CREATE TABLE IF NOT EXISTS traffic (
  day TEXT PRIMARY KEY,
  bytes_out INTEGER NOT NULL DEFAULT 0,
  bytes_in INTEGER NOT NULL DEFAULT 0,
  requests INTEGER NOT NULL DEFAULT 0
)`);

const pending = new Map(); // day -> {out, in, req}
const today = () => new Date().toISOString().slice(0, 10);

function flush() {
  if (!pending.size) return;
  const upsert = db.prepare(
    `INSERT INTO traffic (day, bytes_out, bytes_in, requests) VALUES (?, ?, ?, ?)
     ON CONFLICT(day) DO UPDATE SET bytes_out = bytes_out + excluded.bytes_out, bytes_in = bytes_in + excluded.bytes_in, requests = requests + excluded.requests`,
  );
  for (const [day, v] of pending) upsert.run(day, v.out, v.in, v.req);
  pending.clear();
}
setInterval(flush, 30_000).unref();
for (const sig of ["SIGTERM", "SIGINT"]) process.once(sig, () => (flush(), process.exit(0)));

export function trafficCounter(req, res, next) {
  let out = 0;
  const size = (c, enc) => (c == null ? 0 : Buffer.isBuffer(c) || c instanceof Uint8Array ? c.length : Buffer.byteLength(String(c), typeof enc === "string" ? enc : "utf8"));
  const write = res.write;
  const end = res.end;
  res.write = function (c, enc, cb) {
    out += size(c, enc);
    return write.call(this, c, enc, cb);
  };
  res.end = function (c, enc, cb) {
    if (typeof c !== "function") out += size(c, enc);
    return end.call(this, c, enc, cb);
  };
  res.on("close", () => {
    const day = today();
    const v = pending.get(day) ?? { out: 0, in: 0, req: 0 };
    v.out += out;
    v.in += Number(req.headers["content-length"]) || 0;
    v.req += 1;
    pending.set(day, v);
  });
  next();
}

function dirSize(dir) {
  let total = 0;
  if (!existsSync(dir)) return 0;
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    try {
      total += e.isDirectory() ? dirSize(p) : statSync(p).size;
    } catch {}
  }
  return total;
}

export function usageReport() {
  flush();
  const month = today().slice(0, 7);
  const rows = db.prepare("SELECT day, bytes_out, bytes_in, requests FROM traffic WHERE day >= ? ORDER BY day").all(`${new Date(Date.now() - 59 * 86400000).toISOString().slice(0, 10)}`);
  const cur = rows.filter((r) => r.day.startsWith(month));
  const sum = (list, k) => list.reduce((s, r) => s + r[k], 0);
  const dayOfMonth = Number(today().slice(8));
  const daysInMonth = new Date(Number(month.slice(0, 4)), Number(month.slice(5)), 0).getDate();
  const outMonth = sum(cur, "bytes_out");
  const inMonth = sum(cur, "bytes_in");
  let disk = null;
  try {
    const s = statfsSync(ENV.dataDir);
    disk = { total: s.blocks * s.bsize, free: s.bavail * s.bsize };
  } catch {}
  let dbBytes = 0;
  for (const f of ["satr.db", "satr.db-wal", "satr.db-shm"]) {
    try {
      dbBytes += statSync(path.join(ENV.dataDir, f)).size;
    } catch {}
  }
  return {
    month,
    monthOut: outMonth,
    monthIn: inMonth,
    monthRequests: sum(cur, "requests"),
    projectedOut: Math.round((outMonth / Math.max(1, dayOfMonth)) * daysInMonth),
    daysLeft: daysInMonth - dayOfMonth,
    daily: rows.map((r) => ({ day: r.day, out: r.bytes_out, in: r.bytes_in, requests: r.requests })),
    storage: { db: dbBytes, uploads: dirSize(UPLOADS_DIR), disk },
    since: db.prepare("SELECT MIN(day) AS d FROM traffic").get()?.d ?? null,
  };
}
