import { mkdirSync, rmSync } from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { CATEGORIES, SEED_PRODUCTS } from "../shared/catalog.js";
import { PRODUCT_EN } from "../shared/catalog-en.js";
import { ENV } from "./env.js";
import { SEED_COSTS } from "./seed-costs.js";
import { DEFAULT_SETTINGS, PUBLIC_SETTING_KEYS } from "../shared/settings.js";
import { grossPrice } from "../shared/tax.js";

mkdirSync(ENV.dataDir, { recursive: true });
export const UPLOADS_DIR = path.join(ENV.dataDir, "uploads");
mkdirSync(path.join(UPLOADS_DIR, "products"), { recursive: true });
mkdirSync(path.join(UPLOADS_DIR, "school-lists"), { recursive: true });
mkdirSync(path.join(UPLOADS_DIR, "invoices"), { recursive: true });

// قاعدة بيانات SQLite — ملف واحد satr.db داخل DATA_DIR. انسخه احتياطيًا وتكون محتفظ بكل شي.
export const db = new DatabaseSync(path.join(ENV.dataDir, "satr.db"));
db.exec("PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON;");

db.exec(`
  CREATE TABLE IF NOT EXISTS products (
    id TEXT PRIMARY KEY,
    position INTEGER NOT NULL DEFAULT 0,
    data TEXT NOT NULL,
    stock INTEGER NOT NULL DEFAULT 0,
    active INTEGER NOT NULL DEFAULT 1,
    image TEXT
  );
  CREATE TABLE IF NOT EXISTS orders (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    number TEXT NOT NULL UNIQUE,
    status TEXT NOT NULL DEFAULT 'new',
    payment_method TEXT NOT NULL,
    payment_status TEXT NOT NULL,
    payment_provider TEXT,
    payment_ref TEXT,
    customer TEXT NOT NULL,
    items TEXT NOT NULL,
    subtotal INTEGER NOT NULL,
    shipping INTEGER NOT NULL,
    total INTEGER NOT NULL,
    carrier TEXT,
    tracking_number TEXT,
    stock_released INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS school_lists (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    phone TEXT NOT NULL,
    stage TEXT NOT NULL,
    text TEXT NOT NULL DEFAULT '',
    file TEXT,
    file_type TEXT,
    created_at TEXT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS settings (
    key TEXT PRIMARY KEY,
    value TEXT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS integrations (
    key TEXT PRIMARY KEY,
    enabled INTEGER NOT NULL DEFAULT 0,
    config TEXT NOT NULL DEFAULT '{}'
  );
  CREATE TABLE IF NOT EXISTS admin_devices (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    token_hash TEXT NOT NULL UNIQUE,
    label TEXT NOT NULL,
    created_at TEXT NOT NULL,
    last_seen_at TEXT NOT NULL,
    revoked_at TEXT
  );
  CREATE TABLE IF NOT EXISTS integration_logs (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    at TEXT NOT NULL,
    integration TEXT NOT NULL,
    event TEXT NOT NULL,
    ok INTEGER NOT NULL,
    message TEXT NOT NULL
  );
`);

export const now = () => new Date().toISOString();

// أعمدة انضافت بعد أول إصدار (تنضاف تلقائيًا لقواعد البيانات القديمة)
function addColumn(table, column, type) {
  const exists = db.prepare(`PRAGMA table_info(${table})`).all().some((c) => c.name === column);
  if (!exists) db.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${type}`);
}
addColumn("orders", "note", "TEXT");
addColumn("orders", "customer_id", "INTEGER");
addColumn("orders", "location", "TEXT");
// لغة العميل وقت الطلب (ar أو en): رسائل SMS والفاتورة تطلع بلغته
addColumn("orders", "lang", "TEXT");
// بصمة رمز المطالبة: الطلب كضيف يرجع لحساب العميل لو سجّل دخوله من نفس المتصفح اللي طلب منه
addColumn("orders", "claim_hash", "TEXT");
// رجع العميل من صفحة البوابة (طويق باي ترجّعه بعد الدفع الناجح فقط). ما يعني إن الدفع تأكد.
addColumn("orders", "payment_returned_at", "TEXT");
// رابط عام للفاتورة (يرسله المسؤول للعميل بالواتساب): رمز عشوائي طويل ما ينخمّن
addColumn("orders", "invoice_token", "TEXT");
addColumn("orders", "vat", "REAL NOT NULL DEFAULT 0");

db.exec(`
  CREATE TABLE IF NOT EXISTS customers (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    phone TEXT NOT NULL UNIQUE,
    name TEXT NOT NULL DEFAULT '',
    email TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL,
    last_login_at TEXT
  );
  CREATE TABLE IF NOT EXISTS otp_codes (
    phone TEXT PRIMARY KEY,
    code_hash TEXT NOT NULL,
    expires_at INTEGER NOT NULL,
    attempts INTEGER NOT NULL DEFAULT 0,
    sent_at INTEGER NOT NULL
  );
  CREATE TABLE IF NOT EXISTS customer_sessions (
    token_hash TEXT PRIMARY KEY,
    customer_id INTEGER NOT NULL,
    created_at TEXT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS carts (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL DEFAULT '',
    phone TEXT NOT NULL DEFAULT '',
    items TEXT NOT NULL,
    total INTEGER NOT NULL DEFAULT 0,
    updated_at TEXT NOT NULL,
    order_number TEXT,
    reminded_at TEXT
  );
  CREATE TABLE IF NOT EXISTS stock_alerts (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    product_id TEXT NOT NULL,
    color TEXT NOT NULL DEFAULT '',
    phone TEXT NOT NULL,
    created_at TEXT NOT NULL,
    notified_at TEXT,
    UNIQUE(product_id, color, phone)
  );
  CREATE TABLE IF NOT EXISTS reviews (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    product_id TEXT NOT NULL,
    order_number TEXT NOT NULL,
    phone TEXT NOT NULL,
    name TEXT NOT NULL,
    rating INTEGER NOT NULL,
    comment TEXT NOT NULL DEFAULT '',
    hidden INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL,
    UNIQUE(product_id, order_number)
  );
  CREATE TABLE IF NOT EXISTS visits (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    at TEXT NOT NULL,
    day TEXT NOT NULL,
    visitor TEXT NOT NULL,
    path TEXT NOT NULL,
    entry INTEGER NOT NULL DEFAULT 0,
    is_new INTEGER NOT NULL DEFAULT 0,
    source TEXT,
    ref_host TEXT,
    campaign TEXT,
    device TEXT NOT NULL DEFAULT 'desktop'
  );
  CREATE INDEX IF NOT EXISTS visits_day ON visits(day);
  CREATE TABLE IF NOT EXISTS events (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    at TEXT NOT NULL,
    day TEXT NOT NULL,
    visitor TEXT NOT NULL,
    kind TEXT NOT NULL,
    path TEXT NOT NULL,
    label TEXT,
    product_id TEXT,
    color TEXT,
    x REAL,
    y REAL,
    device TEXT NOT NULL DEFAULT 'mobile'
  );
  CREATE INDEX IF NOT EXISTS events_day ON events(day, kind);
  -- مشاكل سلوك العملاء اللي علّمها المدير «تم الحل»: ما تظهر إلا لو صارت من جديد بعد هالوقت
  CREATE TABLE IF NOT EXISTS problems_solved (
    key TEXT PRIMARY KEY,
    at TEXT NOT NULL
  );
  CREATE INDEX IF NOT EXISTS visits_at ON visits(at);
  CREATE TABLE IF NOT EXISTS message_templates (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    subject TEXT NOT NULL,
    body TEXT NOT NULL
  );
`);
// مرحلة السلة: ١ في السلة، ٢ فتح صفحة الدفع، ٣ عبّأ بياناته، ٤ وصل للدفع الإلكتروني ولم يكمل
addColumn("carts", "stage", "INTEGER NOT NULL DEFAULT 1");
// تقييمات أضافها المدير من برا الموقع (واتساب، المحل…): المصدر يظهر تحت التقييم، والإثبات صورة للمدير بس
addColumn("reviews", "source", "TEXT");
addColumn("reviews", "proof", "TEXT");
addColumn("carts", "order_ref", "TEXT");

// ───────── الأقسام ─────────
// الأقسام ثابتة في shared/catalog.js (لأن لكل قسم رسمة ولون). عدّلها من هناك.
export const categories = CATEGORIES;

// ───────── المنتجات ─────────
function rowToProduct(row) {
  if (!row) return null;
  return { ...JSON.parse(row.data), id: row.id, stock: row.stock, active: row.active === 1, image: row.image ?? undefined };
}

export const listProducts = ({ includeHidden = false } = {}) =>
  db
    .prepare(`SELECT * FROM products ${includeHidden ? "" : "WHERE active = 1"} ORDER BY position, rowid`)
    .all()
    .map(rowToProduct);

export const getProduct = (id) => rowToProduct(db.prepare("SELECT * FROM products WHERE id = ?").get(id));

// التكلفة للإدارة بس، ما تطلع للزوار
// الأسعار في القاعدة بدون ضريبة. السعر اللي يشوفه العميل ويدفعه شامل الضريبة (لو النسبة أكبر من ٠)
export const vatRateNow = () => Number(getSettings().vatRate) || 0;
export const sellPrice = (base, rate = vatRateNow()) => grossPrice(base, rate);

export function publicProduct(p) {
  if (!p) return p;
  const rest = { ...p };
  delete rest.cost;
  const rate = vatRateNow();
  if (rate > 0) {
    rest.price = grossPrice(rest.price, rate);
    if (rest.oldPrice != null) rest.oldPrice = grossPrice(rest.oldPrice, rate);
  }
  return rest;
}

const PRODUCT_FIELDS = ["name", "category", "price", "oldPrice", "art", "tint", "badge", "description", "details", "brand", "madeIn", "colors", "colorImages", "colorStock", "images", "cost", "perPiece", "multiColor", "colorQty", "colorSet", "variants", "video", "en"];
const productData = (product) => JSON.stringify(Object.fromEntries(PRODUCT_FIELDS.filter((k) => product[k] !== undefined).map((k) => [k, product[k]])));

export function insertProduct(product) {
  const position = (db.prepare("SELECT COALESCE(MAX(position), 0) + 1 AS next FROM products").get().next) ?? 0;
  db.prepare("INSERT INTO products (id, position, data, stock, active, image) VALUES (?, ?, ?, ?, ?, ?)").run(
    product.id, position, productData(product), product.stock, product.active === false ? 0 : 1, product.image ?? null,
  );
  return getProduct(product.id);
}

export function updateProduct(id, product) {
  db.prepare("UPDATE products SET data = ?, stock = ? WHERE id = ?").run(productData(product), product.stock, id);
  return getProduct(id);
}

// نقل منتج في الترتيب: to = up | down | top | bottom. لو حُدّد قسم، النقل يكون بين منتجات القسم بس
// (باقي المنتجات تبقى في أماكنها). نعيد ترقيم الكل بعد النقل عشان ما يتكرر رقم الترتيب.
export function moveProduct(id, to, category = null) {
  const all = db.prepare("SELECT id, data FROM products ORDER BY position, rowid").all();
  const ids = all.map((r) => r.id);
  const scope = category ? all.filter((r) => JSON.parse(r.data).category === category).map((r) => r.id) : ids.slice();
  const from = scope.indexOf(id);
  if (from < 0) return false;
  const target = { up: from - 1, down: from + 1, top: 0, bottom: scope.length - 1 }[to];
  if (target === undefined || target < 0 || target >= scope.length || target === from) return true;
  const reordered = scope.slice();
  reordered.splice(from, 1);
  reordered.splice(target, 0, id);
  const inScope = new Set(scope);
  const next = ids.slice();
  let n = 0;
  ids.forEach((x, k) => {
    if (inScope.has(x)) next[k] = reordered[n++];
  });
  const update = db.prepare("UPDATE products SET position = ? WHERE id = ?");
  db.exec("BEGIN");
  try {
    next.forEach((pid, k) => update.run(k + 1, pid));
    db.exec("COMMIT");
  } catch (error) {
    db.exec("ROLLBACK");
    throw error;
  }
  return true;
}
export const setProductActive = (id, active) => db.prepare("UPDATE products SET active = ? WHERE id = ?").run(active ? 1 : 0, id);
export const setProductImage = (id, image) => db.prepare("UPDATE products SET image = ? WHERE id = ?").run(image, id);
// يغيّر المخزون الكلي، ومخزون اللون نفسه إذا المنتج له كمية لكل لون
export function changeStock(id, delta, color) {
  db.prepare("UPDATE products SET stock = MAX(stock + ?, 0) WHERE id = ?").run(delta, id);
  if (!color) return;
  const row = db.prepare("SELECT data FROM products WHERE id = ?").get(id);
  const data = row && JSON.parse(row.data);
  if (!data?.colorStock || data.colorStock[color] === undefined) return;
  data.colorStock[color] = Math.max(0, data.colorStock[color] + delta);
  db.prepare("UPDATE products SET data = ? WHERE id = ?").run(JSON.stringify(data), id);
}

// أول تشغيل: نعبّي المنتجات التجريبية
if (db.prepare("SELECT COUNT(*) AS n FROM products").get().n === 0) {
  for (const product of SEED_PRODUCTS) insertProduct({ ...product, cost: SEED_COSTS[product.id], stock: product.stock ?? 25, active: true });
}

// تصحيح نص قديم في قاعدة موجودة: شلنا عبارة «تصلح هدية» من وصف القلم
for (const row of db.prepare("SELECT id, data FROM products").all()) {
  if (row.data.includes("تصلح هدية")) {
    const data = JSON.parse(row.data);
    data.description = String(data.description ?? "").replace(/،? ?تصلح هدية/g, "");
    db.prepare("UPDATE products SET data = ? WHERE id = ?").run(JSON.stringify(data), row.id);
  }
}

// منتجات أضيفت بعد التشغيل الأول: نضيف الناقص منها لقاعدة موجودة (ما نلمس اللي موجود).
for (const id of ["notebook-spiral-a5-60","notebook-hardcover-a4-60","notebook-hardcover-a4-80","notebook-divider-b5","notebook-divider-a4","notebook-clear-a6","pen-uniball-eye-micro","pen-prima-ball","pen-prima-6set","pen-topball-857","pen-zoro-fineliner-10","pen-betterfine-6","pen-zoro-fineliner-12","pen-sarasa-clip-10","pen-correction","pencil-zoro-nonsharpening-12","marker-maxiflo-4","marker-roco-4","marker-maxpoint-6","math-set-roco","calc-casio-ds1jt","calc-prima-scientific","sticky-cube","sticky-popup-dispenser","scissors-zoro","lunchbox-be-wise","lunchbox-hello-friends","pencil-case-wxyz","sticky-cats-bookmark","sticky-strips-zoro","clips-bookmark","crystal-stickers-zoro","punch-prima","staples-prima","staples-prima-box","notebook-fashion-mini","id-holder-prima","id-holder-prima-6","eraser-roco","eraser-roco-20"]) {
  const product = SEED_PRODUCTS.find((p) => p.id === id);
  if (product && !db.prepare("SELECT 1 FROM products WHERE id = ?").get(id)) insertProduct({ ...product, cost: SEED_COSTS[id], stock: product.stock ?? 10, active: true });
}

// كمية لكل لون بعد الجرد (ديسمبر ٢٠٢٦): fashion Notes ٣ لكل تصميم، والجل اللامع حسب العد. مرة وحدة لو المنتج ما له كمية لكل لون.
for (const id of ["notebook-fashion-mini", "gel-pen-glitter"]) {
  const row = db.prepare("SELECT data FROM products WHERE id = ?").get(id);
  const seed = SEED_PRODUCTS.find((p) => p.id === id);
  const data = row && JSON.parse(row.data);
  if (data && seed?.colorStock && !data.colorStock) {
    Object.assign(data, { colors: seed.colors, colorStock: { ...seed.colorStock }, details: seed.details });
    const total = Object.values(seed.colorStock).reduce((a, b) => a + b, 0);
    db.prepare("UPDATE products SET data = ?, stock = ? WHERE id = ?").run(JSON.stringify(data), total, id);
  }
}

// تصاميم جديدة تنضاف لمنتج له كمية لكل لون: نضيف الناقص منها بكميته وصورته (ما نلمس كميات الموجود).
for (const id of ["notebook-fashion-mini"]) {
  const row = db.prepare("SELECT data FROM products WHERE id = ?").get(id);
  const seed = SEED_PRODUCTS.find((p) => p.id === id);
  const data = row && JSON.parse(row.data);
  if (!data?.colorStock || !seed?.colorStock) continue;
  const missing = seed.colors.filter((c) => !data.colors?.includes(c));
  if (!missing.length) continue;
  data.colors = [...(data.colors ?? []), ...missing];
  data.colorImages = { ...(data.colorImages ?? {}) };
  let added = 0;
  for (const c of missing) {
    data.colorStock[c] = seed.colorStock[c] ?? 0;
    if (seed.colorImages?.[c]) data.colorImages[c] = seed.colorImages[c];
    added += data.colorStock[c];
  }
  data.details = seed.details;
  db.prepare("UPDATE products SET data = ?, stock = stock + ? WHERE id = ?").run(JSON.stringify(data), added, id);
}

// الجل اللامع: «بترولي» انضم لـ«كحلي» (أقرب اسم دارج)، مرة وحدة في قاعدة موجودة.
{
  const row = db.prepare("SELECT data FROM products WHERE id = 'gel-pen-glitter'").get();
  const data = row && JSON.parse(row.data);
  if (data?.colorStock && data.colorStock["بترولي"] !== undefined) {
    data.colorStock["كحلي"] = (data.colorStock["كحلي"] ?? 0) + data.colorStock["بترولي"];
    delete data.colorStock["بترولي"];
    data.colors = (data.colors ?? []).filter((c) => c !== "بترولي");
    if (!data.colors.includes("كحلي")) data.colors.push("كحلي");
    data.details = ["حبر لامع", `${data.colors.length.toLocaleString("ar-SA")} لون`];
    db.prepare("UPDATE products SET data = ? WHERE id = 'gel-pen-glitter'").run(JSON.stringify(data));
  }
}

// دفتر السلك القديم صار بألوان وكمية لكل لون: نحدّثه مرة وحدة لو ما زال بدون ألوان.
{
  const row = db.prepare("SELECT data FROM products WHERE id = 'notebook-spiral-blue'").get();
  const seed = SEED_PRODUCTS.find((p) => p.id === "notebook-spiral-blue");
  const data = row && JSON.parse(row.data);
  if (data && seed && !data.colors?.length) {
    Object.assign(data, { name: seed.name, colors: seed.colors, colorImages: seed.colorImages, colorQty: true, variants: seed.variants, description: seed.description, details: seed.details });
    db.prepare("UPDATE products SET data = ?, image = ? WHERE id = 'notebook-spiral-blue'").run(JSON.stringify(data), seed.image);
  }
}

// الفاصل « · » بجنب الأرقام العربية كان يبان كصفر زيادة (٦٠ تبان ٦٠٠): نبدّله بفاصلة في أسماء الدفاتر، لو الاسم ما زال القديم.
for (const id of ["notebook-spiral-blue", "notebook-spiral-a5-60", "notebook-hardcover-a4-60", "notebook-hardcover-a4-80"]) {
  const row = db.prepare("SELECT data FROM products WHERE id = ?").get(id);
  const seed = SEED_PRODUCTS.find((p) => p.id === id);
  const data = row && JSON.parse(row.data);
  if (data && seed && data.name.includes(" · ")) {
    data.name = seed.name;
    db.prepare("UPDATE products SET data = ? WHERE id = ?").run(JSON.stringify(data), id);
  }
}

// الدفتر المجلّد: مو A4، ويُباع بالدرزن، وصورته الوحدة بدون المقاس. نصلحه في قاعدة موجودة لو ما زال القديم.
for (const id of ["notebook-hardcover-a4-60", "notebook-hardcover-a4-80"]) {
  const row = db.prepare("SELECT data FROM products WHERE id = ?").get(id);
  const seed = SEED_PRODUCTS.find((p) => p.id === id);
  const data = row && JSON.parse(row.data);
  if (data && seed && (data.name.includes("A4") || data.images?.length)) {
    Object.assign(data, { name: seed.name, description: seed.description, details: seed.details });
    delete data.images;
    db.prepare("UPDATE products SET data = ?, image = ? WHERE id = ?").run(JSON.stringify(data), seed.image, id);
  }
}

// الفواصل وكوليدج: صور جديدة (٤ فواصل، ١٠٠ ورقة). نحدّث الوصف والمميزات في قاعدة موجودة لو ما زالت القديمة.
for (const id of ["notebook-divider-b5", "notebook-divider-a4"]) {
  const row = db.prepare("SELECT data FROM products WHERE id = ?").get(id);
  const seed = SEED_PRODUCTS.find((p) => p.id === id);
  const data = row && JSON.parse(row.data);
  if (data && seed && (data.description?.includes("خمس فواصل") || data.description?.includes("بطاقة بيانات"))) {
    Object.assign(data, { description: seed.description, details: seed.details });
    delete data.en;
    db.prepare("UPDATE products SET data = ? WHERE id = ?").run(JSON.stringify(data), id);
  }
}

// «دفترين كوليدج» انحذف من المتجر (صورته صارت صورة دفتر A6 بـ٩): نشيله من قاعدة موجودة.
db.prepare("DELETE FROM products WHERE id = 'notebook-college-a6'").run();
// دفتر A6 صورته الجديدة (أخضر وأصفر): نحدّث وصفه لو ما زال القديم.
{
  const row = db.prepare("SELECT data FROM products WHERE id = 'notebook-clear-a6'").get();
  const seed = SEED_PRODUCTS.find((p) => p.id === "notebook-clear-a6");
  const data = row && JSON.parse(row.data);
  if (data && seed && data.details?.includes("٨٠ ورقة")) {
    Object.assign(data, { description: seed.description, details: seed.details });
    delete data.en;
    db.prepare("UPDATE products SET data = ? WHERE id = 'notebook-clear-a6'").run(JSON.stringify(data));
  }
}
// فيديو التقويمات الدائرية وعجلة الحظ: نضيف اسم الفيديو لقاعدة موجودة لو ما له فيديو.
for (const id of ["calendar-wood-hourglass", "calendar-wood-semicircle", "calendar-wood-moon", "wheel-lucky"]) {
  const row = db.prepare("SELECT data FROM products WHERE id = ?").get(id);
  const seed = SEED_PRODUCTS.find((p) => p.id === id);
  const data = row && JSON.parse(row.data);
  if (data && seed?.video && !data.video) {
    data.video = seed.video;
    db.prepare("UPDATE products SET data = ? WHERE id = ?").run(JSON.stringify(data), id);
  }
}

for (const id of ["calendar-wood-hourglass", "calendar-wood-semicircle", "calendar-wood-moon", "wheel-lucky", "highlighter-pastel-set"]) {
  const product = SEED_PRODUCTS.find((p) => p.id === id);
  if (product && !db.prepare("SELECT 1 FROM products WHERE id = ?").get(id)) insertProduct({ ...product, cost: SEED_COSTS[id], stock: product.stock ?? 10, active: true });
}

// «شنطة ظهر بجيب شفاف» ما لها أصل عند المتجر (صورتها كانت تصميمًا): نخفيها مرة وحدة من قاعدة موجودة.
// العلامة تنحفظ عشان لو رجّعه المالك من لوحة التحكم ما نخفيه ثاني.
if (!db.prepare("SELECT 1 FROM settings WHERE key = 'migrated_hide_clear_pocket'").get()) {
  db.prepare("UPDATE products SET active = 0 WHERE id = 'backpack-clear-pocket'").run();
  db.prepare("INSERT INTO settings (key, value) VALUES ('migrated_hide_clear_pocket', '1')").run();
}

// أسعار الشنط (ديسمبر ٢٠٢٦): الأصغر مقاسًا ٤٥، والأكبر ٥٥. نغيّر السعر فقط لو ما زال القديم، عشان ما نمسح تعديل من لوحة التحكم.
{
  const PRICES = {
    "tote-japanese": [59, 55],
    "tote-quilted": [49, 55],
    "tote-fleece": [49, 55],
    "tote-casual": [49, 55],
    "backpack-new-trend": [89, 45],
    "backpack-school": [59, 45],
    "backpack-front-zips": [79, 55],
    "backpack-classic-12": [69, 55],
    "backpack-classic-16": [69, 55],
    "backpack-plain": [79, 55],
  };
  const read = db.prepare("SELECT data FROM products WHERE id = ?");
  for (const [id, [from, to]] of Object.entries(PRICES)) {
    const row = read.get(id);
    if (!row) continue;
    const data = JSON.parse(row.data);
    if (data.price !== from) continue;
    data.price = to;
    db.prepare("UPDATE products SET data = ? WHERE id = ?").run(JSON.stringify(data), id);
  }
}

// تسعير الأقلام والتقاويم (ديسمبر ٢٠٢٦). السعر ما يتغيّر إلا لو ما زال القديم، عشان ما نمسح تعديل من لوحة التحكم.
{
  const PRICES = {
    "pen-10color-characters": [9, 10],
    "pen-10color-box": [10, 10],
    "pen-10color-bunny": [7, 10],
    "highlighter-pastel": [4, 5],
    "calendar-2027": [25, 30],
    "calendar-2026": [15, 30],
  };
  const FLAGS = { "pen-10color-characters": "perPiece", "pen-10color-box": "perPiece", "pen-10color-bunny": "perPiece", "highlighter-pastel": "perPiece", "gel-pen-glitter": "multiColor" };
  const read = db.prepare("SELECT data FROM products WHERE id = ?");
  const write = db.prepare("UPDATE products SET data = ? WHERE id = ?");
  for (const [id, [from, to]] of Object.entries(PRICES)) {
    const row = read.get(id);
    if (!row) continue;
    const data = JSON.parse(row.data);
    if (data.price === from) { data.price = to; write.run(JSON.stringify(data), id); }
  }
  for (const [id, flag] of Object.entries(FLAGS)) {
    const row = read.get(id);
    if (!row) continue;
    const data = JSON.parse(row.data);
    if (data[flag] !== undefined) continue;
    data[flag] = true;
    if (id === "gel-pen-glitter" && !(data.colors?.length)) {
      const seed = SEED_PRODUCTS.find((p) => p.id === id);
      data.colors = seed?.colors ?? [];
      if (data.price === 3) data.price = 3;
    }
    write.run(JSON.stringify(data), id);
  }
}

// التقويم القديم (٢٠٢٦) صار ٢٠٢٧: نصحّح قاعدة موجودة مرة وحدة، ونشيل خصم «السنة قربت تخلص». الرقم المعرّف يبقى عشان الطلبات القديمة.
{
  const row = db.prepare("SELECT data FROM products WHERE id = 'calendar-2026'").get();
  if (row?.data.includes("٢٠٢٦")) {
    const data = JSON.parse(row.data);
    data.name = "تقويم مكتبي زهور ٢٠٢٧ (تصميم ثاني)";
    data.description = "تقويم مكتبي لسنة ٢٠٢٧ بتصميم زهور.";
    data.details = (data.details ?? []).map((d) => String(d).replace("٢٠٢٦", "٢٠٢٧"));
    if (data.badge === "خصم") delete data.badge;
    delete data.oldPrice;
    db.prepare("UPDATE products SET data = ? WHERE id = 'calendar-2026'").run(JSON.stringify(data));
  }
}

// صور المنتجات الحقيقية (ديسمبر ٢٠٢٦): أسماء ملفات جديدة، وألوان لثلاث شنط ظهر وورق السحب، وتصحيح أوصاف.
// يتطبّق على قاعدة موجودة، وكل تعديل يتأكد إن القيمة ما زالت القديمة عشان ما نمسح شي غيّرته من لوحة التحكم.
{
  const RENAMED = {
    "tote-japanese-pink.webp": "tote-japanese-pink-cover.webp",
    "tote-japanese-black.webp": "tote-japanese-black-cover.webp",
    "tote-japanese-green.webp": "tote-japanese-green-cover.webp",
    "tote-japanese-khaki.webp": "tote-japanese-khaki-cover.webp",
    "tote-japanese-offwhite.webp": "tote-japanese-offwhite-cover.webp",
    "pen-10color-bunny.webp": "pen-10color-bunny-cover.webp",
    "sticky-pullout-cover.webp": "sticky-pullout-blue-cover.webp",
    "backpack-new-trend-cover.webp": "backpack-new-trend-beige-cover.webp",
    "backpack-school-cover.webp": "backpack-school-purple-cover.webp",
    "backpack-front-zips-cover.webp": "backpack-front-zips-green-cover.webp",
  };
  const OLD_TEXT = {
    "tote-japanese": {
      name: "شنطة كتف قماش بيدّين",
      description: "شنطة قماش واسعة بيدّين قصيرة وحزام كتف، تشيل دفاترك وجهازك وأغراض اليوم كله.",
      details: ["يد قصيرة وحزام كتف", "جيب أمامي", "٥ ألوان"],
    },
    "backpack-new-trend": { details: ["جيب أمامي", "أحزمة مبطّنة", "٤ ألوان — نأكد اللون معك قبل الشحن"] },
    "backpack-school": { details: ["خفيفة", "٥ ألوان — نأكد اللون معك قبل الشحن"] },
    "backpack-front-zips": { details: ["جيوب أمامية بسحّاب", "٥ ألوان — نأكد اللون معك قبل الشحن"] },
    "sticky-pullout": { details: ["علبة سحب", "ورق لاصق"] },
    "pen-10color-bunny": { description: "قلم ١٠ ألوان بشخصية أرنب أو قطو فوقه.", details: ["١٠ ألوان في قلم واحد", "شخصيات متنوعة"] },
    "gel-pen-animals": { description: "قلم جل بغطاء على شكل وجه حيوان: فأر، خنزير، دب، أو باندا.", details: ["حبر جل", "تصاميم متنوعة"] },
    "highlighter-pastel": { details: ["ألوان باستيل", "رأس مشطوف"] },
    "gel-pen-glitter": { details: ["حبر لامع", "ألوان متنوعة"] },
    "sticky-cat-paw": { details: ["شكل كف قطو", "ورق لاصق"] },
  };
  const seed = Object.fromEntries(SEED_PRODUCTS.map((p) => [p.id, p]));
  const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  for (const row of db.prepare("SELECT id, data, image FROM products").all()) {
    const data = JSON.parse(row.data);
    const before = row.data;
    const fix = (n) => RENAMED[n] ?? n;
    if (data.colorImages) data.colorImages = Object.fromEntries(Object.entries(data.colorImages).map(([c, n]) => [c, fix(n)]));
    if (data.images) data.images = data.images.map(fix);
    const s = seed[row.id];
    if (s && OLD_TEXT[row.id]) {
      for (const [k, old] of Object.entries(OLD_TEXT[row.id])) if (same(data[k], old)) data[k] = s[k];
    }
    // ألوان جديدة (المنتج كان بدون اختيار لون)
    if (s?.colors && !data.colors?.length && ["backpack-new-trend", "backpack-school", "backpack-front-zips", "sticky-pullout"].includes(row.id)) {
      data.colors = s.colors;
      data.colorImages = s.colorImages;
    }
    if (row.id === "tote-fleece" && data.images === undefined) {
      data.images = ["tote-fleece-green-back-cover.webp"];
    }
    // الترجمة الإنجليزية الجاهزة: تنحط مرة وحدة وتتعدّل بعدها من لوحة التحكم
    if (!data.en && PRODUCT_EN[row.id]) data.en = PRODUCT_EN[row.id];
    const image = row.image ? fix(row.image) : row.image;
    if (JSON.stringify(data) !== before || image !== row.image) {
      db.prepare("UPDATE products SET data = ?, image = ? WHERE id = ?").run(JSON.stringify(data), image, row.id);
    }
  }
}

// ───────── الطلبات ─────────
function rowToOrder(row) {
  if (!row) return null;
  return {
    id: row.id,
    number: row.number,
    status: row.status,
    paymentMethod: row.payment_method,
    paymentStatus: row.payment_status,
    paymentProvider: row.payment_provider ?? undefined,
    paymentRef: row.payment_ref ?? undefined,
    customer: JSON.parse(row.customer),
    items: JSON.parse(row.items),
    subtotal: row.subtotal,
    shipping: row.shipping,
    vat: row.vat ?? 0,
    total: row.total,
    carrier: row.carrier ?? undefined,
    trackingNumber: row.tracking_number ?? undefined,
    stockReleased: row.stock_released === 1,
    note: row.note ?? "",
    customerId: row.customer_id ?? null,
    lang: row.lang === "en" ? "en" : "ar",
    paymentReturned: Boolean(row.payment_returned_at),
    location: row.location ? JSON.parse(row.location) : null,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export const listOrders = () => db.prepare("SELECT * FROM orders ORDER BY id DESC").all().map(rowToOrder);
export const getOrder = (id) => rowToOrder(db.prepare("SELECT * FROM orders WHERE id = ?").get(id));
export const getOrderByNumber = (number) => rowToOrder(db.prepare("SELECT * FROM orders WHERE number = ?").get(number));
// حذف نهائي لطلبات (تجريبية مثلًا): يرجّع كمياتها للمخزون إذا كانت محجوزة، ويمسح تقييماتها وسلّتها وصورة فاتورتها
export function deleteOrdersPermanently(orders) {
  db.exec("BEGIN");
  try {
    for (const order of orders) {
      if (!order.stockReleased) for (const item of order.items) changeStock(item.id, item.qty, item.color);
      const token = db.prepare("SELECT invoice_token FROM orders WHERE id = ?").get(order.id)?.invoice_token;
      db.prepare("DELETE FROM reviews WHERE order_number = ?").run(order.number);
      db.prepare("DELETE FROM carts WHERE order_number = ?").run(order.number);
      db.prepare("DELETE FROM orders WHERE id = ?").run(order.id);
      if (token) rmSync(path.join(UPLOADS_DIR, "invoices", `${token}.jpg`), { force: true });
    }
    db.exec("COMMIT");
  } catch (error) {
    db.exec("ROLLBACK");
    throw error;
  }
}
export const getOrderByInvoiceToken = (token) => rowToOrder(db.prepare("SELECT * FROM orders WHERE invoice_token = ?").get(token));
export function invoiceTokenFor(orderId, makeToken) {
  const row = db.prepare("SELECT invoice_token FROM orders WHERE id = ?").get(orderId);
  if (!row) return null;
  if (row.invoice_token) return row.invoice_token;
  const token = makeToken();
  db.prepare("UPDATE orders SET invoice_token = ? WHERE id = ?").run(token, orderId);
  return token;
}
export const getOrderByPaymentRef = (ref) => rowToOrder(db.prepare("SELECT * FROM orders WHERE payment_ref = ?").get(ref));

// يربط طلبات الضيف بحساب العميل: لازم رمز المطالبة (يثبت إنه نفس المتصفح) وتطابق الجوال. الرمز يُستخدم مرة وحدة.
export function claimOrders(customer, claims, hashFn, equalFn) {
  const claimed = [];
  for (const claim of (Array.isArray(claims) ? claims : []).slice(0, 20)) {
    const number = String(claim?.number ?? "");
    const token = String(claim?.token ?? "");
    if (!number || !token) continue;
    const row = db.prepare("SELECT id, customer, customer_id, claim_hash FROM orders WHERE number = ?").get(number);
    if (!row || row.customer_id !== null || !row.claim_hash) continue;
    if (!equalFn(hashFn(token), row.claim_hash)) continue;
    if (JSON.parse(row.customer).phone !== customer.phone) continue;
    db.prepare("UPDATE orders SET customer_id = ?, claim_hash = NULL WHERE id = ? AND customer_id IS NULL").run(customer.id, row.id);
    claimed.push(number);
  }
  return claimed;
}

export function insertOrder(order) {
  const at = now();
  const result = db
    .prepare(
      `INSERT INTO orders (number, status, payment_method, payment_status, payment_provider, customer, items, subtotal, shipping, vat, total, note, location, customer_id, claim_hash, lang, created_at, updated_at)
       VALUES (?, 'new', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    .run(order.number, order.paymentMethod, order.paymentStatus, order.paymentProvider ?? null, JSON.stringify(order.customer), JSON.stringify(order.items), order.subtotal, order.shipping, order.vat ?? 0, order.total, order.note ?? "", order.location ? JSON.stringify(order.location) : null, order.customerId ?? null, order.claimHash ?? null, order.lang === "en" ? "en" : "ar", at, at);
  return getOrder(Number(result.lastInsertRowid));
}

const ORDER_COLUMNS = { status: "status", paymentStatus: "payment_status", paymentRef: "payment_ref", carrier: "carrier", trackingNumber: "tracking_number", stockReleased: "stock_released", paymentReturnedAt: "payment_returned_at" };
export function updateOrder(id, changes) {
  const entries = Object.entries(changes).filter(([k]) => ORDER_COLUMNS[k]);
  if (!entries.length) return getOrder(id);
  const sets = entries.map(([k]) => `${ORDER_COLUMNS[k]} = ?`).join(", ");
  const values = entries.map(([k, v]) => (k === "stockReleased" ? (v ? 1 : 0) : v ?? null));
  db.prepare(`UPDATE orders SET ${sets}, updated_at = ? WHERE id = ?`).run(...values, now(), id);
  return getOrder(id);
}

// ───────── قوائم المدارس ─────────
const rowToList = (row) => row && { id: row.id, name: row.name, phone: row.phone, stage: row.stage, text: row.text, file: row.file ?? null, fileType: row.file_type ?? null, createdAt: row.created_at };
export const listSchoolLists = () => db.prepare("SELECT * FROM school_lists ORDER BY id DESC").all().map(rowToList);
export const getSchoolList = (id) => rowToList(db.prepare("SELECT * FROM school_lists WHERE id = ?").get(id));
export function insertSchoolList(list) {
  const result = db
    .prepare("INSERT INTO school_lists (name, phone, stage, text, file, file_type, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)")
    .run(list.name, list.phone, list.stage, list.text ?? "", list.file ?? null, list.fileType ?? null, now());
  return Number(result.lastInsertRowid);
}

// ───────── الإعدادات ─────────
export { DEFAULT_SETTINGS };

// القيم اللي تنعرض للزوار (بدون أي شي داخلي)
const PRINT_PRICE_KEYS = ["printBwSingle", "printBwDouble", "printColorSingle", "printColorDouble", "printBindWire", "printBindThermal", "printBindStaple"];
export function publicStoreInfo() {
  const s = getSettings();
  const rate = Number(s.vatRate) || 0;
  return Object.fromEntries(PUBLIC_SETTING_KEYS.map((k) => [k, rate > 0 && PRINT_PRICE_KEYS.includes(k) && String(s[k] ?? "").trim() !== "" && Number.isFinite(Number(s[k])) ? grossPrice(s[k], rate) : s[k]]));
}

// الاسم القديم «سطر» صار «سفر»: نصحّح الاسم المحفوظ في قاعدة موجودة
db.prepare("UPDATE settings SET value = ? WHERE key = 'storeName' AND value = ?").run(JSON.stringify("سفر"), JSON.stringify("سطر"));
db.prepare("UPDATE settings SET value = ? WHERE key = 'senderName' AND value = ?").run(JSON.stringify("سفر"), JSON.stringify("سطر"));

export function getSettings() {
  const rows = db.prepare("SELECT key, value FROM settings").all();
  const saved = Object.fromEntries(rows.map((r) => [r.key, JSON.parse(r.value)]));
  return { ...DEFAULT_SETTINGS, ...saved };
}

export function saveSettings(values) {
  const upsert = db.prepare("INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value");
  for (const [key, value] of Object.entries(values)) if (key in DEFAULT_SETTINGS) upsert.run(key, JSON.stringify(value));
  return getSettings();
}

// ───────── التكاملات ─────────
export function getIntegrationRow(key) {
  const row = db.prepare("SELECT * FROM integrations WHERE key = ?").get(key);
  return { enabled: row?.enabled === 1, config: row ? JSON.parse(row.config) : {} };
}

export function saveIntegrationRow(key, enabled, config) {
  db.prepare("INSERT INTO integrations (key, enabled, config) VALUES (?, ?, ?) ON CONFLICT(key) DO UPDATE SET enabled = excluded.enabled, config = excluded.config").run(
    key, enabled ? 1 : 0, JSON.stringify(config),
  );
}

export function addLog(integration, event, ok, message) {
  db.prepare("INSERT INTO integration_logs (at, integration, event, ok, message) VALUES (?, ?, ?, ?, ?)").run(now(), integration, event, ok ? 1 : 0, String(message).slice(0, 500));
  db.prepare("DELETE FROM integration_logs WHERE id NOT IN (SELECT id FROM integration_logs ORDER BY id DESC LIMIT 300)").run();
}

export const listLogs = (limit = 50) =>
  db.prepare("SELECT * FROM integration_logs ORDER BY id DESC LIMIT ?").all(limit).map((r) => ({ ...r, ok: r.ok === 1 }));

// ───────── الأجهزة المسموح لها بدخول لوحة التحكم ─────────
const rowToDevice = (r) => r && { id: r.id, label: r.label, createdAt: r.created_at, lastSeenAt: r.last_seen_at, revokedAt: r.revoked_at ?? null };

export function insertDevice(tokenHash, label) {
  const at = now();
  const result = db.prepare("INSERT INTO admin_devices (token_hash, label, created_at, last_seen_at) VALUES (?, ?, ?, ?)").run(tokenHash, label, at, at);
  return Number(result.lastInsertRowid);
}

export function findDevice(tokenHash) {
  const row = db.prepare("SELECT * FROM admin_devices WHERE token_hash = ? AND revoked_at IS NULL").get(tokenHash);
  if (!row) return null;
  // نحدّث "آخر دخول" مرة كل ساعة بالكثير
  if (Date.now() - Date.parse(row.last_seen_at) > 60 * 60 * 1000) db.prepare("UPDATE admin_devices SET last_seen_at = ? WHERE id = ?").run(now(), row.id);
  return rowToDevice(row);
}

export const listDevices = () => db.prepare("SELECT * FROM admin_devices WHERE revoked_at IS NULL ORDER BY last_seen_at DESC").all().map(rowToDevice);
export const revokeDevice = (id) => db.prepare("UPDATE admin_devices SET revoked_at = ? WHERE id = ? AND revoked_at IS NULL").run(now(), id);

// ───────── العملاء (تسجيل الدخول برقم الجوال) ─────────
// حساب بالرقم السري (بدون رمز SMS): الجلسة اللي بدون تحقق من الجوال ما تشوف إلا طلباتها هي
addColumn("customers", "password_hash", "TEXT");
addColumn("customer_sessions", "verified", "INTEGER NOT NULL DEFAULT 1");
addColumn("stock_alerts", "lang", "TEXT");
const rowToCustomer = (r) => r && { id: r.id, phone: r.phone, name: r.name, email: r.email, createdAt: r.created_at, lastLoginAt: r.last_login_at, hasPassword: Boolean(r.password_hash) };
export const getCustomer = (id) => rowToCustomer(db.prepare("SELECT * FROM customers WHERE id = ?").get(id));
export const getCustomerByPhone = (phone) => rowToCustomer(db.prepare("SELECT * FROM customers WHERE phone = ?").get(phone));
export const listCustomers = () => db.prepare("SELECT * FROM customers").all().map(rowToCustomer);
export function upsertCustomer(phone, fields = {}) {
  const existing = getCustomerByPhone(phone);
  if (!existing) {
    db.prepare("INSERT INTO customers (phone, name, email, created_at, last_login_at) VALUES (?, ?, ?, ?, ?)").run(phone, fields.name ?? "", fields.email ?? "", now(), fields.login ? now() : null);
  } else {
    db.prepare("UPDATE customers SET name = ?, email = ?, last_login_at = COALESCE(?, last_login_at) WHERE id = ?").run(
      fields.name ?? existing.name, fields.email ?? existing.email, fields.login ? now() : null, existing.id,
    );
  }
  return getCustomerByPhone(phone);
}
export const saveOtp = (phone, codeHash, ttlMs) =>
  db.prepare("INSERT INTO otp_codes (phone, code_hash, expires_at, attempts, sent_at) VALUES (?, ?, ?, 0, ?) ON CONFLICT(phone) DO UPDATE SET code_hash = excluded.code_hash, expires_at = excluded.expires_at, attempts = 0, sent_at = excluded.sent_at").run(phone, codeHash, Date.now() + ttlMs, Date.now());
export const getOtp = (phone) => db.prepare("SELECT * FROM otp_codes WHERE phone = ?").get(phone);
export const bumpOtp = (phone) => db.prepare("UPDATE otp_codes SET attempts = attempts + 1 WHERE phone = ?").run(phone);
export const deleteOtp = (phone) => db.prepare("DELETE FROM otp_codes WHERE phone = ?").run(phone);
export const createCustomerSession = (tokenHash, customerId, verified = true) => db.prepare("INSERT INTO customer_sessions (token_hash, customer_id, created_at, verified) VALUES (?, ?, ?, ?)").run(tokenHash, customerId, now(), verified ? 1 : 0);
export const findCustomerSession = (tokenHash) => {
  const row = db.prepare("SELECT customer_id, verified FROM customer_sessions WHERE token_hash = ?").get(tokenHash);
  return row ? { customerId: row.customer_id, verified: row.verified === 1 } : null;
};
export const getPasswordHash = (id) => db.prepare("SELECT password_hash FROM customers WHERE id = ?").get(id)?.password_hash ?? null;
export const setPasswordHash = (id, hash) => db.prepare("UPDATE customers SET password_hash = ? WHERE id = ?").run(hash, id);
export const deleteSessionsOfCustomer = (customerId) => db.prepare("DELETE FROM customer_sessions WHERE customer_id = ?").run(customerId);
export const deleteCustomerSession = (tokenHash) => db.prepare("DELETE FROM customer_sessions WHERE token_hash = ?").run(tokenHash);
export const ordersByPhone = (phone) => listOrders().filter((o) => o.customer.phone === phone);
// طلبات العميل: الجلسة الموثّقة برمز SMS تشوف كل طلبات رقمها، وجلسة الرقم السري بس تشوف الطلبات اللي سوّتها وهي داخلة
export const ordersForSession = (customer, verified) => listOrders().filter((o) => (verified ? o.customer.phone === customer.phone : o.customerId === customer.id));

// ───────── السلات (عشان نعرف السلات المتروكة) ─────────
export function saveCart(cart) {
  const stage = Math.min(3, Math.max(1, Math.floor(Number(cart.stage) || 1)));
  db.prepare(
    "INSERT INTO carts (id, name, phone, items, total, updated_at, stage) VALUES (?, ?, ?, ?, ?, ?, ?) ON CONFLICT(id) DO UPDATE SET name = CASE WHEN excluded.name <> '' THEN excluded.name ELSE carts.name END, phone = CASE WHEN excluded.phone <> '' THEN excluded.phone ELSE carts.phone END, items = excluded.items, total = excluded.total, updated_at = excluded.updated_at, stage = MAX(carts.stage, excluded.stage) WHERE carts.order_number IS NULL",
  ).run(cart.id, cart.name ?? "", cart.phone ?? "", JSON.stringify(cart.items), cart.total, now(), stage);
}
// طلب إلكتروني انفتحت له صفحة الدفع: السلة تبقى في المتروكة (مرحلة ٤) لين يتأكد الدفع
export const markCartPaying = (id, number) => db.prepare("UPDATE carts SET stage = 4, order_ref = ? WHERE id = ? AND order_number IS NULL").run(number, id);
export const markCartOrdered = (id, number) => db.prepare("UPDATE carts SET order_number = ? WHERE id = ?").run(number, id);
export const markCartReminded = (id) => db.prepare("UPDATE carts SET reminded_at = ? WHERE id = ?").run(now(), id);
export const deleteCart = (id) => db.prepare("DELETE FROM carts WHERE id = ?").run(id);
export const listAbandonedCarts = (olderThanMs) =>
  db
    .prepare("SELECT * FROM carts WHERE order_number IS NULL AND total > 0 AND updated_at < ? AND NOT EXISTS (SELECT 1 FROM orders o WHERE o.number = carts.order_ref AND o.payment_status = 'paid') ORDER BY updated_at DESC LIMIT 200")
    .all(new Date(Date.now() - olderThanMs).toISOString())
    .map((r) => ({ id: r.id, name: r.name, phone: r.phone, items: JSON.parse(r.items), total: r.total, stage: r.stage ?? 1, orderRef: r.order_ref ?? null, updatedAt: r.updated_at, remindedAt: r.reminded_at }));

// ───────── نبّهني إذا توفّر ─────────
export const addStockAlert = (productId, color, phone, lang = "ar") =>
  db.prepare("INSERT INTO stock_alerts (product_id, color, phone, lang, created_at) VALUES (?, ?, ?, ?, ?) ON CONFLICT(product_id, color, phone) DO UPDATE SET notified_at = NULL, created_at = excluded.created_at, lang = excluded.lang").run(productId, color ?? "", phone, lang === "en" ? "en" : "ar", now());
export const listStockAlerts = ({ pending = true } = {}) =>
  db.prepare(`SELECT * FROM stock_alerts ${pending ? "WHERE notified_at IS NULL" : ""} ORDER BY id DESC LIMIT 500`).all()
    .map((r) => ({ id: r.id, productId: r.product_id, color: r.color, phone: r.phone, lang: r.lang === "en" ? "en" : "ar", createdAt: r.created_at, notifiedAt: r.notified_at }));
export const markAlertNotified = (id) => db.prepare("UPDATE stock_alerts SET notified_at = ? WHERE id = ?").run(now(), id);
export const deleteAlert = (id) => db.prepare("DELETE FROM stock_alerts WHERE id = ?").run(id);

// ───────── التقييمات ─────────
const rowToReview = (r) => r && { id: r.id, productId: r.product_id, orderNumber: r.order_number, name: r.name, phone: r.phone, rating: r.rating, comment: r.comment, hidden: r.hidden === 1, createdAt: r.created_at, source: r.source ?? null, proof: r.proof ?? null };
export const REVIEW_SOURCES = { whatsapp: "واتساب", instagram: "انستقرام", snapchat: "سناب شات", tiktok: "تيك توك", x: "إكس", store: "المحل", other: "تواصل مباشر" };
export function addManualReview({ productId, name, rating, comment, source, proof, createdAt }) {
  const info = db.prepare("INSERT INTO reviews (product_id, order_number, phone, name, rating, comment, created_at, source, proof) VALUES (?, ?, '', ?, ?, ?, ?, ?, ?)").run(productId, `manual-${Date.now()}-${Math.floor(Math.random() * 1e6)}`, name, rating, comment, createdAt ?? now(), source, proof);
  return Number(info.lastInsertRowid);
}
export const getReview = (id) => rowToReview(db.prepare("SELECT * FROM reviews WHERE id = ?").get(id));
// التقييمات الظاهرة للعميل في صفحة المنتج: الاسم الأول بس، وبدون جوال ولا رقم طلب
export const publicReviews = (productId) =>
  db
    .prepare("SELECT name, rating, comment, created_at, source FROM reviews WHERE product_id = ? AND hidden = 0 ORDER BY (comment = '') ASC, id DESC LIMIT 30")
    .all(productId)
    .map((r) => ({ name: String(r.name ?? "").trim().split(/\s+/)[0] || "عميل", rating: r.rating, comment: r.comment, createdAt: r.created_at, source: r.source ?? "site" }));
export const addReview = (r) =>
  db.prepare("INSERT INTO reviews (product_id, order_number, phone, name, rating, comment, created_at) VALUES (?, ?, ?, ?, ?, ?, ?) ON CONFLICT(product_id, order_number) DO UPDATE SET rating = excluded.rating, comment = excluded.comment, created_at = excluded.created_at").run(r.productId, r.orderNumber, r.phone, r.name, r.rating, r.comment, now());
export const listReviews = ({ productId, includeHidden = false } = {}) =>
  db.prepare(`SELECT * FROM reviews WHERE 1=1 ${productId ? "AND product_id = ?" : ""} ${includeHidden ? "" : "AND hidden = 0"} ORDER BY id DESC`).all(...(productId ? [productId] : [])).map(rowToReview);
export const reviewsByPhone = (phone) => db.prepare("SELECT * FROM reviews WHERE phone = ?").all(phone).map(rowToReview);
export const setReviewHidden = (id, hidden) => db.prepare("UPDATE reviews SET hidden = ? WHERE id = ?").run(hidden ? 1 : 0, id);
export function deleteReview(id) {
  const r = getReview(id);
  if (r?.proof) rmSync(path.join(UPLOADS_DIR, "reviews", path.basename(r.proof)), { force: true });
  db.prepare("DELETE FROM reviews WHERE id = ?").run(id);
}
export function ratingSummary() {
  const rows = db.prepare("SELECT product_id, AVG(rating) AS avg, COUNT(*) AS n FROM reviews WHERE hidden = 0 GROUP BY product_id").all();
  return Object.fromEntries(rows.map((r) => [r.product_id, { avg: Math.round(r.avg * 10) / 10, count: r.n }]));
}

// ───────── قوالب الرسائل (فاتورة، شحن، عقد...) ─────────
export const listTemplates = () => db.prepare("SELECT * FROM message_templates ORDER BY id").all();
export const getTemplate = (id) => db.prepare("SELECT * FROM message_templates WHERE id = ?").get(id);
export function saveTemplate(t) {
  if (t.id) db.prepare("UPDATE message_templates SET name = ?, subject = ?, body = ? WHERE id = ?").run(t.name, t.subject, t.body, t.id);
  else return Number(db.prepare("INSERT INTO message_templates (name, subject, body) VALUES (?, ?, ?)").run(t.name, t.subject, t.body).lastInsertRowid);
  return t.id;
}
export const deleteTemplate = (id) => db.prepare("DELETE FROM message_templates WHERE id = ?").run(id);
if (db.prepare("SELECT COUNT(*) AS n FROM message_templates").get().n === 0) {
  const seed = [
    ["فاتورة الطلب", "فاتورة طلبك {رقم_الطلب} من {اسم_المتجر}", "هلا {الاسم}،\n\nشكرًا لطلبك من {اسم_المتجر}. هذي فاتورة طلبك:\n\n{الفاتورة}\n\nإذا عندك أي سؤال رد على هذي الرسالة."],
    ["طلبك انشحن", "طلبك {رقم_الطلب} انشحن 🚚", "هلا {الاسم}،\n\nطلبك {رقم_الطلب} انشحن مع {شركة_الشحن}.\nرقم الشحنة: {رقم_الشحنة}\nتتبع الشحنة: {رابط_التتبع}\n\nنتمنى يعجبك 💚\n{اسم_المتجر}"],
    ["تأكيد الطلب", "استلمنا طلبك {رقم_الطلب}", "هلا {الاسم}،\n\nاستلمنا طلبك {رقم_الطلب} بإجمالي {الإجمالي}، ونبلغك أول ما ينشحن.\n\n{المنتجات}\n\n{اسم_المتجر}"],
    ["عقد / اتفاقية", "اتفاقية طلب {رقم_الطلب}", "بين {اسم_المتجر} والعميل {الاسم} (جوال {الجوال})، بخصوص الطلب {رقم_الطلب} بتاريخ {التاريخ}:\n\n{المنتجات}\nالإجمالي: {الإجمالي}\n\n(اكتب هنا بنود الاتفاق: مدة التجهيز، طريقة الدفع، الاسترجاع...)\n\n{اسم_المتجر}"],
  ];
  for (const [name, subject, body] of seed) saveTemplate({ name, subject, body: body.replace(/\\n/g, "\n") });
}
