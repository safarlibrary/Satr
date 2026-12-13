import { randomBytes } from "node:crypto";
import { db } from "./db.js";

// روابط الدفع: تسوي لعميل برقم جواله مبلغ محدد (طباعة، تجليد، أي خدمة)، وهو يدفعها بميسّر أو يختار الدفع بعد الاستلام.
db.exec(`
  CREATE TABLE IF NOT EXISTS pay_requests (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    code TEXT NOT NULL UNIQUE,
    phone TEXT NOT NULL,
    name TEXT NOT NULL DEFAULT '',
    title TEXT NOT NULL,
    note TEXT NOT NULL DEFAULT '',
    amount REAL NOT NULL,
    allow_after INTEGER NOT NULL DEFAULT 1,
    mode TEXT,
    status TEXT NOT NULL DEFAULT 'open',
    payment_ref TEXT,
    paid_via TEXT,
    created_at TEXT NOT NULL,
    received_at TEXT,
    paid_at TEXT
  );
  CREATE INDEX IF NOT EXISTS pay_requests_phone ON pay_requests(phone);
`);

const cols = db.prepare("PRAGMA table_info(pay_requests)").all();
if (!cols.some((c) => c.name === "items")) db.exec("ALTER TABLE pay_requests ADD COLUMN items TEXT");
if (!cols.some((c) => c.name === "delivery")) db.exec("ALTER TABLE pay_requests ADD COLUMN delivery TEXT");
if (!cols.some((c) => c.name === "vat")) db.exec("ALTER TABLE pay_requests ADD COLUMN vat REAL NOT NULL DEFAULT 0");

const parseJson = (v) => {
  try {
    return v ? JSON.parse(v) : null;
  } catch {
    return null;
  }
};

const row = (r) =>
  r && {
    id: r.id, code: r.code, phone: r.phone, name: r.name, title: r.title, note: r.note, amount: r.amount, vat: r.vat ?? 0, total: Math.round((r.amount + (r.vat ?? 0)) * 100) / 100,
    allowAfter: Boolean(r.allow_after), mode: r.mode, status: r.status, paymentRef: r.payment_ref, paidVia: r.paid_via,
    createdAt: r.created_at, receivedAt: r.received_at, paidAt: r.paid_at,
    items: parseJson(r.items) ?? [], delivery: parseJson(r.delivery),
  };

const now = () => new Date().toISOString();

export function createPayRequest({ phone, name, title, note, amount, vat = 0, allowAfter, items = [] }) {
  const code = randomBytes(9).toString("base64url");
  db.prepare("INSERT INTO pay_requests (code, phone, name, title, note, amount, vat, allow_after, created_at, items) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)").run(
    code, phone, name, title, note, amount, vat, allowAfter ? 1 : 0, now(), items.length ? JSON.stringify(items) : null,
  );
  return getPayRequestByCode(code);
}
export const getPayRequestByCode = (code) => row(db.prepare("SELECT * FROM pay_requests WHERE code = ?").get(String(code)));
export const getPayRequestByRef = (ref) => row(db.prepare("SELECT * FROM pay_requests WHERE payment_ref = ?").get(String(ref)));
export const getPayRequest = (id) => row(db.prepare("SELECT * FROM pay_requests WHERE id = ?").get(Number(id)));
export const listPayRequests = () => db.prepare("SELECT * FROM pay_requests ORDER BY id DESC LIMIT 300").all().map(row);
export const deletePayRequest = (id) => db.prepare("DELETE FROM pay_requests WHERE id = ?").run(Number(id));

const COLUMNS = { mode: "mode", status: "status", paymentRef: "payment_ref", paidVia: "paid_via", receivedAt: "received_at", paidAt: "paid_at", name: "name", delivery: "delivery" };
export function updatePayRequest(id, patch) {
  const sets = Object.keys(patch).filter((k) => COLUMNS[k]);
  if (!sets.length) return getPayRequest(id);
  db.prepare(`UPDATE pay_requests SET ${sets.map((k) => `${COLUMNS[k]} = ?`).join(", ")} WHERE id = ?`).run(...sets.map((k) => patch[k]), Number(id));
  return getPayRequest(id);
}

export function markPayRequestPaid(request, via) {
  if (request.status === "paid") return request;
  return updatePayRequest(request.id, { status: "paid", paidVia: via, paidAt: now() });
}

// الشكل اللي يشوفه العميل
export const publicPayRequest = (r) => ({
  code: r.code, title: r.title, note: r.note, amount: r.amount, vat: r.vat, total: r.total, name: r.name, allowAfter: r.allowAfter, mode: r.mode,
  items: r.items, delivery: r.delivery, phone: r.phone, needsDetails: !r.delivery,
  status: r.status, paidVia: r.paidVia, createdAt: r.createdAt, receivedAt: r.receivedAt, paidAt: r.paidAt,
});

// الطلبات اللي دفعها أي شخص على هذا الرقم (تنربط بالحساب لما يسجل أو يدخل)
export const paidPayRequestsForPhone = (phone) =>
  db.prepare("SELECT * FROM pay_requests WHERE phone = ? AND status = 'paid' ORDER BY id DESC LIMIT 100").all(String(phone)).map(row);

// الفواتير المفتوحة (ما اندفعت) على هذا الرقم: تظهر في حساب العميل عشان يدفعها
export const openPayRequestsForPhone = (phone) =>
  db.prepare("SELECT * FROM pay_requests WHERE phone = ? AND status IN ('open', 'received') ORDER BY id DESC LIMIT 50").all(String(phone)).map(row);
