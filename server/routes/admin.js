import { createHash, randomBytes, randomInt } from "node:crypto";
import { existsSync, mkdirSync, unlinkSync, writeFileSync } from "node:fs";
import path from "node:path";
import { Router } from "express";
import {
  addManualReview, getReview, REVIEW_SOURCES, categories, changeStock, deleteAlert, deleteCart, deleteReview, deleteTemplate, getTemplate, listAbandonedCarts, listCustomers, getCustomerByPhone, upsertCustomer, setPasswordHash, deleteSessionsOfCustomer, listReviews,
  listStockAlerts, listTemplates, markAlertNotified, markCartReminded, saveTemplate, setReviewHidden, findDevice, insertDevice, listDevices, revokeDevice, getOrder, getProduct, getSchoolList, getSettings, insertProduct, listLogs, listOrders, listProducts,
  listSchoolLists, addLog, invoiceTokenFor, deleteOrdersPermanently, saveSettings, moveProduct, setProductActive, setProductImage, updateOrder, updateProduct, UPLOADS_DIR,
} from "../db.js";
import { ENV } from "../env.js";
import { usageReport } from "../usage.js";
import { adminView, carriers, getDefinition, publicConfig, saveConfig, testIntegration, trackingUrl } from "../integrations/index.js";
import { notifyBackInStock, orderPaid, orderStatusChanged } from "../notify.js";
import { invoicePage, PLACEHOLDERS, renderTemplate, sendEmail } from "../messages.js";
import * as sms from "../integrations/sms.js";
import { getConfig } from "../integrations/index.js";
import { alertsFor, markAlertsSeen, securityEvent, securityReport } from "../security.js";
import { EXTENSIONS, fail, isSaudiMobile, normalizePhone, parseDataUrl, rateLimit, safeEqual } from "../util.js";
import { request } from "../integrations/http.js";
import { clearLoginFails, hashPassword } from "./customer.js";
import { behaviorStats, heatmapPoints, siteProblems, solveProblem, visitorStats } from "../analytics.js";
import { errorStats, solveError } from "../errorlog.js";
import { createPayRequest, deletePayRequest, getPayRequest, listPayRequests, markPayRequestPaid, updatePayRequest } from "../payrequests.js";
import { payRequestPaid } from "../notify.js";
import { includedVat, round2 } from "../../shared/tax.js";
import { baseUrl, handle } from "./helpers.js";

export const adminRouter = Router();

const sha256 = (value) => createHash("sha256").update(value).digest("hex");

function describeDevice(ua = "") {
  const os = /iPhone/.test(ua) ? "iPhone" : /iPad/.test(ua) ? "iPad" : /Android/.test(ua) ? "Android" : /Mac OS X/.test(ua) ? "Mac" : /Windows/.test(ua) ? "Windows" : /Linux/.test(ua) ? "Linux" : "جهاز";
  const browser = /Edg\//.test(ua) ? "Edge" : /CriOS|Chrome\//.test(ua) ? "Chrome" : /FxiOS|Firefox\//.test(ua) ? "Firefox" : /Safari\//.test(ua) ? "Safari" : "متصفح";
  return `${os} · ${browser}`;
}

// الدخول: التوكن (ADMIN_TOKEN) يُكتب مرة وحدة على كل جهاز، وبعدها الجهاز يدخل بمفتاحه الخاص.
// تقدر تلغي أي جهاز من الإعدادات ← الأجهزة.
adminRouter.post("/login", rateLimit("admin-login", 10, 15 * 60 * 1000), (req, res) => {
  const token = String(req.body?.token ?? "");
  if (!token || !safeEqual(token, ENV.adminToken)) {
    securityEvent("admin_login_fail", req.ip, "توكن خاطئ");
    return res.status(401).json({ error: "التوكن غلط" });
  }
  const deviceToken = randomBytes(32).toString("base64url");
  const deviceId = insertDevice(sha256(deviceToken), describeDevice(req.get("user-agent")));
  securityEvent("admin_login_ok", req.ip, describeDevice(req.get("user-agent")), { deviceId });
  res.json({ deviceToken });
});


// الدخول بحساب Google: المتصفح يرسل بطاقة هوية من Google، والسيرفر يتحقق منها ويقارن الإيميل بالقائمة المسموحة
function googleLogin() {
  const c = getConfig("adminlogin");
  const emails = String(c.values.allowedEmails ?? "").split(/[\s,;]+/).map((e) => e.trim().toLowerCase()).filter(Boolean);
  return { active: Boolean(c.active && c.values.clientId && emails.length), clientId: String(c.values.clientId ?? "").trim(), emails };
}

adminRouter.get("/google-config", (req, res) => {
  const g = googleLogin();
  res.json({ clientId: g.active ? g.clientId : null });
});

adminRouter.post(
  "/google-login",
  rateLimit("admin-google", 10, 15 * 60 * 1000),
  handle(async (req, res) => {
    const g = googleLogin();
    if (!g.active) fail(403, "الدخول بحساب Google غير مفعّل");
    const credential = String(req.body?.credential ?? "");
    if (!credential || credential.length > 4096) fail(400, "بيانات الدخول غير صحيحة");
    let info;
    try {
      info = await request(`https://oauth2.googleapis.com/tokeninfo?id_token=${encodeURIComponent(credential)}`);
    } catch {
      fail(401, "ما قدرنا نتحقق من حساب Google");
    }
    const email = String(info?.email ?? "").toLowerCase();
    const issuerOk = ["accounts.google.com", "https://accounts.google.com"].includes(info?.iss);
    if (info?.aud !== g.clientId || !issuerOk || String(info?.email_verified) !== "true" || Number(info?.exp) * 1000 < Date.now()) fail(401, "ما قدرنا نتحقق من حساب Google");
    if (!g.emails.includes(email)) {
      securityEvent("admin_login_fail", req.ip, "حساب Google غير مسموح");
      fail(403, "هذا الحساب غير مسموح له بدخول اللوحة");
    }
    const deviceToken = randomBytes(32).toString("base64url");
    const deviceId = insertDevice(sha256(deviceToken), `${describeDevice(req.get("user-agent"))} · Google`);
    securityEvent("admin_login_ok", req.ip, `${describeDevice(req.get("user-agent"))} · Google`, { deviceId });
    res.json({ deviceToken });
  }),
);

// كل مسارات الإدارة الباقية تحتاج مفتاح جهاز مسجّل (أو ADMIN_TOKEN نفسه للسكربتات)
adminRouter.use(rateLimit("admin", 300, 5 * 60 * 1000), (req, res, next) => {
  const token = (req.get("authorization") ?? "").replace(/^Bearer\s+/i, "");
  if (token && safeEqual(token, ENV.adminToken)) return next();
  const device = token ? findDevice(sha256(token)) : null;
  if (!device) {
    if (token) securityEvent("admin_bad_token", req.ip, req.path.slice(0, 80));
    return res.status(401).json({ error: "انتهت صلاحية الدخول من هذا الجهاز، ادخل بالتوكن من جديد" });
  }
  req.device = device;
  next();
});

adminRouter.get("/devices", (req, res) => res.json(listDevices().map((d) => ({ ...d, current: d.id === req.device?.id }))));

adminRouter.post("/devices/:id/revoke", (req, res) => {
  revokeDevice(Number(req.params.id));
  res.json({ ok: true, signedOut: Number(req.params.id) === req.device?.id });
});

const STATUSES = ["new", "preparing", "shipped", "delivered", "cancelled"];
const ARTS = ["pencil", "notebook", "backpack", "ruler", "crayons", "eraser", "scissors", "pencilcase", "highlighter", "glue", "sharpener", "geometry", "tote", "sticky", "calendar"];
const BADGES = ["جديد", "خصم", "الأكثر طلبًا"];

adminRouter.get("/status", (req, res) => res.json({ onlinePayment: publicConfig().onlinePayment }));

// ───────── نظرة عامة ─────────
adminRouter.get("/overview", (req, res) => {
  const orders = listOrders().filter((o) => o.status !== "cancelled");
  const today = new Date().toISOString().slice(0, 10);
  const settings = getSettings();
  const sum = (list) => list.reduce((s, o) => s + o.total, 0);
  const isCounted = (o) => o.paymentMethod === "cod" || o.paymentStatus === "paid";
  res.json({
    ordersToday: orders.filter((o) => o.createdAt.startsWith(today)).length,
    salesToday: sum(orders.filter((o) => o.createdAt.startsWith(today) && isCounted(o))),
    salesTotal: sum(orders.filter(isCounted)),
    openOrders: orders.filter((o) => o.status === "new" || o.status === "preparing").length,
    awaitingPayment: orders.filter((o) => o.paymentStatus === "awaiting_payment").length,
    lowStock: listProducts({ includeHidden: true })
      .filter((p) => p.active && p.stock <= Number(settings.lowStock))
      .map((p) => ({ id: p.id, name: p.name, stock: p.stock })),
  });
});

// ───────── الطلبات ─────────
adminRouter.get("/orders", (req, res) => {
  const products = new Map(listProducts({ includeHidden: true }).map((p) => [p.id, p]));
  res.json(
    listOrders().map((o) => ({
      id: o.id, number: o.number, status: o.status, paymentMethod: o.paymentMethod, paymentStatus: o.paymentStatus,
      paymentProvider: o.paymentProvider, customer: o.customer, total: o.total, subtotal: o.subtotal, shipping: o.shipping,
      createdAt: o.createdAt, carrier: o.carrier, trackingNumber: o.trackingNumber,
      trackingUrl: trackingUrl(o.carrier, o.trackingNumber), note: o.note, location: o.location,
      // كم باقي في المخزون من كل منتج (ومن نفس اللون)
      items: o.items.map((i) => {
        const p = products.get(i.id);
        return { ...i, remaining: p ? (i.color && p.colorStock?.[i.color] !== undefined ? p.colorStock[i.color] : p.stock) : null };
      }),
    })),
  );
});

adminRouter.get("/carriers", (req, res) => res.json(carriers().map((c) => c.name)));

adminRouter.patch("/orders/:id", (req, res) => {
  const order = getOrder(Number(req.params.id));
  if (!order) fail(404, "الطلب غير موجود");
  const { status, carrier, trackingNumber } = req.body ?? {};
  const changes = {};
  if (status !== undefined) {
    if (!STATUSES.includes(status)) fail(400, "حالة غير صحيحة");
    changes.status = status;
    // الإلغاء يرجّع الكميات للمخزون، والرجوع عن الإلغاء يحجزها من جديد
    if (status === "cancelled" && !order.stockReleased) {
      for (const item of order.items) changeStock(item.id, item.qty, item.color);
      changes.stockReleased = true;
    }
    if (status !== "cancelled" && order.stockReleased) {
      for (const item of order.items) changeStock(item.id, -item.qty, item.color);
      changes.stockReleased = false;
    }
  }
  if (carrier !== undefined) changes.carrier = String(carrier).trim().slice(0, 80) || null;
  if (trackingNumber !== undefined) changes.trackingNumber = String(trackingNumber).trim().slice(0, 80) || null;
  const updated = updateOrder(order.id, changes);
  if (status !== undefined && status !== order.status) orderStatusChanged(updated, order.status);
  res.json({ ok: true });
});

// حذف الطلبات التجريبية برقم جوال: أول طلب يعرضها (preview)، والثاني يحذفها نهائيًا ويرجّع مخزونها
adminRouter.post("/orders/delete-by-phone", (req, res) => {
  const phone = normalizePhone(req.body?.phone);
  if (!isSaudiMobile(phone)) fail(400, "اكتب رقم جوال سعودي صحيح (05xxxxxxxx)");
  const orders = listOrders().filter((o) => normalizePhone(o.customer?.phone) === phone);
  const summary = orders.map((o) => ({ number: o.number, total: o.total, status: o.status, paymentStatus: o.paymentStatus, createdAt: o.createdAt }));
  if (req.body?.confirm !== true) return res.json({ orders: summary });
  deleteOrdersPermanently(orders);
  addLog("admin", "deleteOrders", true, `حذف ${orders.length} طلب للرقم ${phone}: ${orders.map((o) => o.number).join("، ")}`);
  res.json({ deleted: summary.length });
});

adminRouter.post("/orders/:id/mark-paid", (req, res) => {
  const order = getOrder(Number(req.params.id));
  if (!order) fail(404, "الطلب غير موجود");
  if (order.paymentStatus !== "paid") orderPaid(updateOrder(order.id, { paymentStatus: "paid" }));
  res.json({ ok: true });
});

// ───────── المنتجات ─────────
adminRouter.get("/products", (req, res) => res.json({ categories, products: listProducts({ includeHidden: true }) }));

function cleanProduct(body, { id, stockFallback = 0 } = {}) {
  const name = String(body.name ?? "").trim();
  const price = Number(body.price);
  const stock = body.stock === undefined || body.stock === "" ? stockFallback : Number(body.stock);
  if (!/^[a-z0-9][a-z0-9-]{1,60}$/.test(id)) fail(400, "المعرّف لازم يكون بالإنجليزي الصغير والأرقام والشرطة فقط، مثل blue-pen");
  if (name.length < 2) fail(400, "اكتب اسم المنتج");
  if (!categories.some((c) => c.id === body.category)) fail(400, "اختر القسم");
  if (!Number.isFinite(price) || price <= 0) fail(400, "اكتب سعر صحيح");
  if (!Number.isInteger(stock) || stock < 0) fail(400, "المخزون لازم يكون رقم صحيح");
  const oldPrice = body.oldPrice ? Number(body.oldPrice) : undefined;
  if (oldPrice !== undefined && (!Number.isFinite(oldPrice) || oldPrice <= price)) fail(400, "سعر قبل الخصم لازم يكون أعلى من السعر");
  const list = (v) => (Array.isArray(v) ? v.map((x) => String(x).trim()).filter(Boolean).slice(0, 20) : []);
  return {
    id,
    name,
    category: body.category,
    price,
    oldPrice,
    art: ARTS.includes(body.art) ? body.art : "notebook",
    tint: /^var\(--color-[a-z-]+\)$|^#[0-9a-f]{3,8}$/i.test(String(body.tint ?? "")) ? body.tint : "var(--color-mint)",
    badge: BADGES.includes(body.badge) ? body.badge : undefined,
    description: String(body.description ?? "").trim(),
    details: list(body.details),
    en: cleanEn(body.en, list),
    stock,
    brand: String(body.brand ?? "").trim() || undefined,
    madeIn: String(body.madeIn ?? "").trim() || undefined,
    colors: list(body.colors),
    cost: body.cost === undefined || body.cost === "" ? undefined : Math.max(0, Number(body.cost) || 0),
  };
}

// كمية كل لون (اختياري): لو انرسلت، المخزون الكلي = مجموعها
function withColorStock(product, body, previous) {
  const raw = body.colorStock && typeof body.colorStock === "object" ? body.colorStock : previous;
  if (!raw || !product.colors.length) return { ...product, colorStock: undefined };
  const colorStock = {};
  for (const c of product.colors) {
    const n = Number(raw[c] ?? 0);
    if (!Number.isInteger(n) || n < 0) fail(400, `كمية اللون ${c} لازم تكون رقم صحيح`);
    colorStock[c] = n;
  }
  const hasAny = body.colorStock && typeof body.colorStock === "object";
  return { ...product, colorStock, stock: hasAny ? Object.values(colorStock).reduce((a, b) => a + b, 0) : product.stock };
}

// الترجمة الإنجليزية للمنتج: اسم ووصف وتفاصيل (اختيارية)
function cleanEn(en, list) {
  if (!en || typeof en !== "object") return undefined;
  const out = {
    name: String(en.name ?? "").trim().slice(0, 120),
    description: String(en.description ?? "").trim().slice(0, 1000),
    details: list(en.details),
  };
  return out.name || out.description || out.details.length ? out : undefined;
}

adminRouter.post("/products", (req, res) => {
  const id = String(req.body?.id ?? "").trim();
  if (getProduct(id)) fail(409, "فيه منتج بنفس المعرّف");
  res.json(insertProduct({ ...withColorStock(cleanProduct(req.body ?? {}, { id }), req.body ?? {}), active: true }));
});

adminRouter.put("/products/:id", (req, res) => {
  const existing = getProduct(req.params.id);
  if (!existing) fail(404, "المنتج غير موجود");
  const clean = cleanProduct(req.body ?? {}, { id: existing.id, stockFallback: existing.stock });
  // صور الألوان والصور الإضافية تتعدّل من أزرار الصور، نحتفظ فيها للألوان اللي ما زالت موجودة
  const keep = (map) => (map ? Object.fromEntries(Object.entries(map).filter(([c]) => clean.colors.includes(c))) : undefined);
  const next = withColorStock({ ...clean, cost: clean.cost ?? existing.cost }, req.body ?? {}, keep(existing.colorStock));
  const updated = updateProduct(existing.id, { ...next, en: clean.en, colorImages: keep(existing.colorImages), images: existing.images, perPiece: existing.perPiece, multiColor: existing.multiColor, colorQty: existing.colorQty, colorSet: existing.colorSet, variants: existing.variants, video: existing.video });
  notifyBackInStock(existing, updated);
  res.json(updated);
});

adminRouter.post("/products/:id/active", (req, res) => {
  const existing = getProduct(req.params.id);
  if (!existing) fail(404, "المنتج غير موجود");
  setProductActive(existing.id, Boolean(req.body?.active));
  res.json(getProduct(existing.id));
});

adminRouter.post("/products/:id/move", (req, res) => {
  const existing = getProduct(req.params.id);
  if (!existing) fail(404, "المنتج غير موجود");
  const to = String(req.body?.to ?? "");
  if (!["up", "down", "top", "bottom"].includes(to)) fail(400, "حركة غير معروفة");
  const category = typeof req.body?.category === "string" && req.body.category ? req.body.category : null;
  if (!moveProduct(existing.id, to, category)) fail(400, "المنتج مو من هذا القسم");
  res.json({ ok: true });
});

adminRouter.post("/products/:id/image", (req, res) => {
  const existing = getProduct(req.params.id);
  if (!existing) fail(404, "المنتج غير موجود");
  const parsed = parseDataUrl(req.body?.file, ["image/jpeg", "image/png", "image/webp"]);
  if (!parsed) fail(400, "الصورة لازم تكون JPG أو PNG أو WebP");
  if (parsed.buffer.length > 7 * 1024 * 1024) fail(400, "الصورة أكبر من 7 ميجا");
  // cover: صورة مصمّمة بخلفيتها تملأ البطاقة. color: صورة لون معيّن. extra: صورة إضافية (زاوية ثانية)
  const { color, cover, extra } = req.body ?? {};
  if (color && !(existing.colors ?? []).includes(color)) fail(400, "اللون غير موجود");
  const name = `${existing.id}-${Date.now()}-${randomInt(1000, 9999)}${cover ? "-cover" : ""}.${EXTENSIONS[parsed.mime]}`;
  writeFileSync(path.join(UPLOADS_DIR, "products", name), parsed.buffer);
  const url = `/uploads/products/${name}`;
  if (color) {
    removeUpload(existing.colorImages?.[color]);
    updateProduct(existing.id, { ...existing, colorImages: { ...(existing.colorImages ?? {}), [color]: url } });
  } else if (extra) {
    updateProduct(existing.id, { ...existing, images: [...(existing.images ?? []), url].slice(0, 12) });
  } else {
    removeUpload(existing.image);
    setProductImage(existing.id, url);
  }
  res.json(getProduct(existing.id));
});

adminRouter.post("/products/:id/images/remove", (req, res) => {
  const existing = getProduct(req.params.id);
  if (!existing) fail(404, "المنتج غير موجود");
  const url = String(req.body?.url ?? "");
  removeUpload(url);
  updateProduct(existing.id, { ...existing, images: (existing.images ?? []).filter((u) => u !== url) });
  res.json(getProduct(existing.id));
});

// نحذف الصورة القديمة لو كانت مرفوعة من اللوحة (صور المشروع نفسه ما تنحذف)
function removeUpload(url) {
  if (typeof url !== "string" || !url.startsWith("/uploads/products/")) return;
  const file = path.join(UPLOADS_DIR, "products", path.basename(url));
  if (existsSync(file)) unlinkSync(file);
}

// ───────── قوائم المدارس ─────────
adminRouter.get("/school-lists", (req, res) =>
  res.json(listSchoolLists().map((l) => ({ ...l, file: l.file ? `/api/admin/school-lists/${l.id}/file` : null }))),
);

adminRouter.get("/school-lists/:id/file", (req, res) => {
  const list = getSchoolList(Number(req.params.id));
  if (!list?.file) fail(404, "ما فيه ملف");
  res.type(list.fileType ?? "application/octet-stream");
  res.sendFile(path.join(UPLOADS_DIR, "school-lists", path.basename(list.file)));
});

// ───────── الإعدادات ─────────
adminRouter.get("/settings", (req, res) => res.json(getSettings()));

adminRouter.put("/settings", (req, res) => {
  const body = req.body ?? {};
  const values = {};
  if (body.storeName !== undefined) values.storeName = String(body.storeName).trim().slice(0, 60) || "سفر";
  if (body.storeUrl !== undefined) {
    const url = String(body.storeUrl).trim().replace(/\/+$/, "");
    if (url && !/^https?:\/\/[^\s/]+$/.test(url)) fail(400, "رابط الموقع لازم يكون مثل https://satr.sa بدون مسار");
    values.storeUrl = url;
  }
  for (const key of ["shippingFee", "freeShippingMin", "lowStock"]) {
    if (body[key] === undefined) continue;
    const n = Number(body[key]);
    if (!Number.isFinite(n) || n < 0) fail(400, "الأرقام لازم تكون صفر أو أكثر");
    values[key] = n;
  }
  if (body.vatRate !== undefined) {
    const n = Number(body.vatRate);
    if (!Number.isFinite(n) || n < 0 || n > 30) fail(400, "نسبة الضريبة لازم تكون بين ٠ و٣٠");
    values.vatRate = n;
  }
  if (body.demoPayments !== undefined) values.demoPayments = body.demoPayments === true || body.demoPayments === "true";
  if (body.supportWhatsapp !== undefined) values.supportWhatsapp = String(body.supportWhatsapp).replace(/[^\d+]/g, "").slice(0, 16);
  for (const key of ["printBwSingle", "printBwDouble", "printColorSingle", "printColorDouble", "printBindWire", "printBindThermal", "printBindStaple"]) {
    if (body[key] === undefined) continue;
    const raw = String(body[key]).trim().replace(/[^\d.]/g, "");
    if (raw && (!Number.isFinite(Number(raw)) || Number(raw) < 0 || Number(raw) > 10000)) fail(400, "أسعار الطباعة لازم تكون أرقام صحيحة");
    values[key] = raw;
  }
  if (body.printGuarantee !== undefined) values.printGuarantee = String(body.printGuarantee).trim().slice(0, 160);
  if (body.printServices !== undefined) values.printServices = String(body.printServices).trim().slice(0, 1500);
  if (body.whatsappMessage !== undefined) values.whatsappMessage = String(body.whatsappMessage).trim().slice(0, 300);
  if (body.officialEmail !== undefined) {
    const email = String(body.officialEmail).trim();
    if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) fail(400, "البريد الرسمي غير صحيح");
    values.officialEmail = email;
  }
  for (const key of ["senderName", "freelanceNumber", "businessCenterNumber"]) {
    if (body[key] !== undefined) values[key] = String(body[key]).trim().slice(0, 80);
  }
  for (const key of ["instagram", "tiktok", "snapchat", "x", "linkedin"]) {
    if (body[key] === undefined) continue;
    const url = String(body[key]).trim();
    if (url && !/^https:\/\/[^\s]+$/.test(url)) fail(400, "روابط الحسابات لازم تبدأ بـ https://");
    values[key] = url.slice(0, 200);
  }
  res.json(saveSettings(values));
});

// ───────── التكاملات ─────────
adminRouter.get("/integrations", (req, res) => {
  res.json({ integrations: adminView(), logs: listLogs(40), feedUrl: `${baseUrl(req)}/feed/products.xml`, callbackUrl: `${baseUrl(req)}/api/payments/moyasar/webhook`, tuwaiqWebhookUrl: `${baseUrl(req)}/api/payments/tuwaiqpay/webhook` });
});

adminRouter.put("/integrations/:key", (req, res) => {
  if (!getDefinition(req.params.key)) fail(404, "تكامل غير معروف");
  const { enabled, values, clear } = req.body ?? {};
  saveConfig(req.params.key, { enabled, values: values ?? {}, clear: Array.isArray(clear) ? clear : [] });
  res.json({ ok: true });
});

adminRouter.post(
  "/integrations/:key/test",
  handle(async (req, res) => {
    if (!getDefinition(req.params.key)) fail(404, "تكامل غير معروف");
    try {
      res.json({ ok: true, message: await testIntegration(req.params.key) });
    } catch (error) {
      res.json({ ok: false, message: error?.message ?? String(error) });
    }
  }),
);

// ───────── الإحصائيات والمخزون ─────────
const counted = (o) => o.status !== "cancelled";
// ───────── روابط الدفع ─────────
const withLink = (req, r) => ({ ...r, link: `${baseUrl(req)}/#/pay/${r.code}` });

adminRouter.get("/pay-requests", (req, res) => res.json({ requests: listPayRequests().map((r) => withLink(req, r)), onlineAvailable: getConfig("moyasar").active }));

adminRouter.post("/pay-requests", (req, res) => {
  const b = req.body ?? {};
  if (!isSaudiMobile(b.phone)) fail(400, "رقم الجوال مو صحيح، اكتبه مثل 0536689919");
  // بنود الفاتورة: كل بند وصف وكمية وسعر الوحدة، والمجموع يتحسب منها. بدون بنود نقبل الوصف والمبلغ القديم
  let items = [];
  let title = String(b.title ?? "").trim().slice(0, 120);
  let amount;
  if (Array.isArray(b.items) && b.items.length) {
    if (b.items.length > 30) fail(400, "البنود كثيرة، الحد الأقصى ٣٠ بند");
    items = b.items.map((it) => {
      const name = String(it?.name ?? "").trim().slice(0, 120);
      const qty = Number(it?.qty);
      const price = Math.round(Number(it?.price) * 100) / 100;
      if (!name) fail(400, "اكتب وصف كل بند (مثلًا: تصوير ملون)");
      if (!Number.isInteger(qty) || qty < 1 || qty > 9999) fail(400, "الكمية لازم تكون رقم صحيح من ١ فما فوق");
      if (!Number.isFinite(price) || price < 0 || price > 50000) fail(400, "سعر البند غير صحيح");
      return { name, qty, price };
    });
    amount = Math.round(items.reduce((sum, it) => sum + it.qty * it.price, 0) * 100) / 100;
    if (!title) title = items.length === 1 ? items[0].name : `${items[0].name} و${items.length - 1 === 1 ? "بند آخر" : `${items.length - 1} بنود أخرى`}`;
    // أي طلب تحت حد التوصيل المجاني عليه رسوم التوصيل (نفس رسوم المتجر، بأي مدينة)
    const st = getSettings();
    if (b.addDelivery !== false && amount < Number(st.freeShippingMin) && Number(st.shippingFee) > 0) {
      items.push({ name: "رسوم التوصيل", qty: 1, price: Number(st.shippingFee) });
      amount = Math.round((amount + Number(st.shippingFee)) * 100) / 100;
    }
    title = title.slice(0, 120);
  } else {
    if (!title) fail(400, "اكتب وصف الطلب (مثلًا: طباعة بحث ٤٠ ورقة)");
    amount = Math.round(Number(b.amount) * 100) / 100;
  }
  if (!Number.isFinite(amount) || amount < 1 || amount > 50000) fail(400, "المبلغ لازم يكون بين ١ و٥٠٬٠٠٠ ريال");
  // المبلغ اللي يكتبه المسؤول شامل الضريبة: نفصل جزء الضريبة منه ونخلي الإجمالي نفس المبلغ
  const payVat = includedVat(amount, getSettings().vatRate);
  const request = createPayRequest({ vat: payVat, phone: normalizePhone(b.phone), name: String(b.name ?? "").trim().slice(0, 60), title, note: String(b.note ?? "").trim().slice(0, 300), amount: round2(amount - payVat), allowAfter: b.allowAfter !== false, items });
  res.json(withLink(req, request));
});

adminRouter.post("/pay-requests/:id/paid", (req, res) => {
  const request = getPayRequest(req.params.id) ?? fail(404, "غير موجود");
  if (request.status === "paid") return res.json(withLink(req, request));
  const updated = markPayRequestPaid(request, "cash");
  payRequestPaid(updated);
  res.json(withLink(req, updated));
});

adminRouter.post("/pay-requests/:id/cancel", (req, res) => {
  const request = getPayRequest(req.params.id) ?? fail(404, "غير موجود");
  if (request.status === "paid") fail(400, "الطلب مدفوع، ما ينلغي");
  res.json(withLink(req, updatePayRequest(request.id, { status: "cancelled" })));
});

adminRouter.delete("/pay-requests/:id", (req, res) => {
  deletePayRequest(req.params.id);
  res.json({ ok: true });
});

adminRouter.get("/security", (req, res) => res.json(securityReport(req.query.days)));
// نافذة التنبيه في لوحة التحكم: تفحصها كل دقيقة من أي تبويب
adminRouter.get("/security/alerts", (req, res) => res.json({ alerts: alertsFor(req.device?.id, req.device?.createdAt) }));
adminRouter.post("/security/alerts/seen", (req, res) => {
  markAlertsSeen(req.device?.id, Array.isArray(req.body?.ids) ? req.body.ids.map(Number) : []);
  res.json({ ok: true });
});
adminRouter.get("/usage", (req, res) => res.json(usageReport()));

adminRouter.get("/visitors", (req, res) => res.json(visitorStats(req.query.days)));
adminRouter.get("/behavior", (req, res) => res.json(behaviorStats(req.query.days, listProducts({ includeHidden: true }), listOrders())));
adminRouter.get("/errors", (req, res) => res.json({ ...errorStats(req.query.days), problems: siteProblems(req.query.days) }));
adminRouter.post("/errors/solve", (req, res) => {
  if (!solveError({ source: req.body?.source, path: req.body?.path, message: req.body?.message })) fail(400, "خطأ غير معروف");
  res.json({ ok: true });
});
adminRouter.post("/behavior/solve", (req, res) => {
  if (!solveProblem({ kind: req.body?.kind, path: req.body?.path, label: req.body?.label ?? null })) fail(400, "مشكلة غير معروفة");
  res.json({ ok: true });
});
adminRouter.get("/heatmap", (req, res) => res.json({ points: heatmapPoints(req.query.days, req.query.path, req.query.device) }));

adminRouter.get("/stats", (req, res) => {
  const days = Math.min(365, Math.max(7, Number(req.query.days) || 30));
  const products = listProducts({ includeHidden: true });
  const byId = new Map(products.map((p) => [p.id, p]));
  const orders = listOrders().filter(counted);
  const since = Date.now() - days * 86400000;
  const inRange = orders.filter((o) => Date.parse(o.createdAt) >= since);
  const costOf = (o) => o.items.reduce((s, i) => s + (byId.get(i.id)?.cost ?? 0) * i.qty, 0);
  const sum = (list, f) => list.reduce((s, x) => s + f(x), 0);

  // المبيعات اليومية
  const daily = [];
  for (let d = days - 1; d >= 0; d--) {
    const day = new Date(Date.now() - d * 86400000).toISOString().slice(0, 10);
    const list = inRange.filter((o) => o.createdAt.startsWith(day));
    daily.push({ day, orders: list.length, revenue: sum(list, (o) => o.subtotal) });
  }

  // المباع لكل منتج ولون (من كل الطلبات غير الملغية)
  const sold = new Map();
  for (const o of orders)
    for (const i of o.items) {
      const k = `${i.id}|${i.color ?? ""}`;
      const row = sold.get(k) ?? { qty: 0, revenue: 0 };
      row.qty += i.qty;
      row.revenue += i.qty * i.price;
      sold.set(k, row);
    }
  const soldFor = (id, color) => sold.get(`${id}|${color ?? ""}`) ?? { qty: 0, revenue: 0 };

  const inventory = products.map((p) => {
    const colors = (p.colors ?? []).map((c) => {
      const s = soldFor(p.id, c);
      const remaining = p.colorStock?.[c];
      return { color: c, sold: s.qty, remaining: remaining ?? null, purchased: remaining !== undefined ? remaining + s.qty : null };
    });
    const soldTotal = colors.length ? colors.reduce((a, c) => a + c.sold, 0) + soldFor(p.id).qty : soldFor(p.id).qty;
    return { id: p.id, name: p.name, cost: p.cost ?? null, price: p.price, remaining: p.stock, sold: soldTotal, purchased: p.stock + soldTotal, colors, active: p.active };
  });

  const topMap = new Map();
  for (const o of inRange) for (const i of o.items) {
    const row = topMap.get(i.id) ?? { id: i.id, name: i.name, qty: 0, revenue: 0 };
    row.qty += i.qty; row.revenue += i.qty * i.price; topMap.set(i.id, row);
  }

  const revenue = sum(inRange, (o) => o.subtotal);
  const cost = sum(inRange, costOf);
  res.json({
    days,
    summary: {
      orders: inRange.length,
      revenue,
      shipping: sum(inRange, (o) => o.shipping),
      avgOrder: inRange.length ? Math.round(sum(inRange, (o) => o.total) / inRange.length) : 0,
      items: sum(inRange, (o) => o.items.reduce((s, i) => s + i.qty, 0)),
      cost: Math.round(cost * 100) / 100,
      profit: Math.round((revenue - cost) * 100) / 100,
      stockValue: Math.round(sum(products, (p) => (p.cost ?? 0) * p.stock)),
      stockUnits: sum(products, (p) => p.stock),
      outOfStock: products.filter((p) => p.active && p.stock <= 0).length,
    },
    daily,
    top: [...topMap.values()].sort((a, b) => b.qty - a.qty).slice(0, 10),
    inventory,
  });
});

// ───────── السلات المتروكة ─────────
adminRouter.get("/carts", (req, res) => res.json(listAbandonedCarts(60 * 60 * 1000)));
adminRouter.post("/carts/:id/reminded", (req, res) => { markCartReminded(req.params.id); res.json({ ok: true }); });
adminRouter.delete("/carts/:id", (req, res) => { deleteCart(req.params.id); res.json({ ok: true }); });
adminRouter.post(
  "/carts/:id/sms",
  handle(async (req, res) => {
    const cart = listAbandonedCarts(0).find((c) => c.id === req.params.id);
    if (!cart?.phone) fail(404, "السلة ما فيها رقم");
    if (!getConfig("sms").active) fail(400, "فعّل رسائل SMS من التكاملات أول");
    const s = getSettings();
    await sms.send(getConfig("sms").values, cart.phone, `${cart.name ? `هلا ${cart.name}، ` : ""}سلتك في ${s.storeName} تنتظرك 🛍️ ${s.storeUrl ? `${s.storeUrl}/#/checkout` : ""}`.trim());
    markCartReminded(cart.id);
    res.json({ ok: true });
  }),
);

// ───────── نبّهني إذا توفّر ─────────
adminRouter.get("/stock-alerts", (req, res) => {
  const products = new Map(listProducts({ includeHidden: true }).map((p) => [p.id, p]));
  res.json(listStockAlerts({ pending: req.query.all !== "1" }).map((a) => {
    const p = products.get(a.productId);
    const available = p ? (a.color ? (p.colorStock?.[a.color] ?? p.stock) : p.stock) : 0;
    return { ...a, productName: p?.name ?? a.productId, available };
  }));
});
adminRouter.post("/stock-alerts/:id/notified", (req, res) => { markAlertNotified(Number(req.params.id)); res.json({ ok: true }); });
adminRouter.delete("/stock-alerts/:id", (req, res) => { deleteAlert(Number(req.params.id)); res.json({ ok: true }); });

// ───────── التقييمات ─────────
adminRouter.get("/reviews", (req, res) => {
  const products = new Map(listProducts({ includeHidden: true }).map((p) => [p.id, p.name]));
  res.json(listReviews({ includeHidden: true }).map((r) => ({ ...r, productName: products.get(r.productId) ?? r.productId })));
});
// تقييم حقيقي وصل من برا الموقع (واتساب، المحل…). يظهر تحته مصدره، والصورة إثبات للمدير بس.
adminRouter.post("/reviews", (req, res) => {
  const { productId, name, rating, comment, source, proof, date } = req.body ?? {};
  if (!getProduct(String(productId ?? ""))) fail(400, "اختر المنتج");
  const cleanName = String(name ?? "").replace(/\s+/g, " ").trim().slice(0, 40);
  if (cleanName.length < 2) fail(400, "اكتب اسم العميل");
  const stars = Math.round(Number(rating));
  if (!(stars >= 1 && stars <= 5)) fail(400, "اختر عدد النجوم");
  if (!REVIEW_SOURCES[source]) fail(400, "اختر من وين وصلك التقييم");
  let createdAt;
  if (date) {
    const d = new Date(`${date}T12:00:00+03:00`);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(String(date)) || Number.isNaN(d.getTime()) || d.getTime() > Date.now() + 86400_000) fail(400, "التاريخ غير صحيح");
    createdAt = d.toISOString();
  }
  let stored = null;
  if (proof) {
    const parsed = parseDataUrl(proof, ["image/jpeg", "image/png", "image/webp"]);
    if (!parsed) fail(400, "صورة الإثبات لازم JPG أو PNG");
    if (parsed.buffer.length > 8 * 1024 * 1024) fail(400, "الصورة أكبر من ٨ م.ب");
    mkdirSync(path.join(UPLOADS_DIR, "reviews"), { recursive: true });
    stored = `${Date.now()}-${randomInt(1e6, 1e7)}.${EXTENSIONS[parsed.mime]}`;
    writeFileSync(path.join(UPLOADS_DIR, "reviews", stored), parsed.buffer);
  }
  const id = addManualReview({ productId, name: cleanName, rating: stars, comment: String(comment ?? "").trim().slice(0, 1000), source, proof: stored, createdAt });
  res.json({ id });
});
adminRouter.get("/reviews/:id/proof", (req, res) => {
  const r = getReview(Number(req.params.id));
  if (!r?.proof) fail(404, "ما فيه صورة");
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.sendFile(path.join(UPLOADS_DIR, "reviews", path.basename(r.proof)));
});
adminRouter.post("/reviews/:id/hidden", (req, res) => { setReviewHidden(Number(req.params.id), Boolean(req.body?.hidden)); res.json({ ok: true }); });
adminRouter.delete("/reviews/:id", (req, res) => { deleteReview(Number(req.params.id)); res.json({ ok: true }); });

// ───────── العملاء ─────────
adminRouter.get("/customers", (req, res) => {
  const map = new Map();
  for (const c of listCustomers()) map.set(c.phone, { phone: c.phone, name: c.name, email: c.email, registered: Boolean(c.lastLoginAt), hasPassword: c.hasPassword, orders: [] });
  for (const o of listOrders()) {
    const row = map.get(o.customer.phone) ?? { phone: o.customer.phone, name: o.customer.name, email: o.customer.email ?? "", registered: false, orders: [] };
    if (!row.name) row.name = o.customer.name;
    if (!row.email && o.customer.email) row.email = o.customer.email;
    row.orders.push({ id: o.id, number: o.number, status: o.status, total: o.total, createdAt: o.createdAt, paymentStatus: o.paymentStatus });
    map.set(o.customer.phone, row);
  }
  const list = [...map.values()].map((c) => ({ ...c, spent: c.orders.filter(counted).reduce((s, o) => s + o.total, 0) }));
  list.sort((a, b) => (b.orders[0]?.createdAt ?? "").localeCompare(a.orders[0]?.createdAt ?? ""));
  res.json(list);
});

// تغيير الرقم السري للعميل (لو نسيه وتواصل معك): تكتب له رقم جديد أو نولّد لك واحد، وتوصله بنفسك (واتساب مثلًا).
// نطلّع كل جلساته المفتوحة ونفك قفل المحاولات الغلط. الرقم يظهر لك مرة وحدة بس ولا ينحفظ نصًا.
adminRouter.post(
  "/customers/reset-password",
  handle(async (req, res) => {
    if (!isSaudiMobile(req.body?.phone)) fail(400, "رقم الجوال مو صحيح");
    const phone = normalizePhone(req.body.phone);
    let password = String(req.body?.password ?? "").trim();
    if (password) {
      if (password.length < 6 || password.length > 72) fail(400, "الرقم السري لازم يكون من ٦ إلى ٧٢ خانة");
    } else {
      // ٨ خانات بدون الحروف المتشابهة (0/O و1/l/I) عشان ما يغلط فيها العميل
      const chars = "abcdefghjkmnpqrstuvwxyz23456789";
      password = Array.from({ length: 8 }, () => chars[randomInt(chars.length)]).join("");
    }
    const known = getCustomerByPhone(phone) ?? (listOrders().some((o) => o.customer.phone === phone) ? upsertCustomer(phone, { name: listOrders().find((o) => o.customer.phone === phone).customer.name }) : null);
    if (!known) fail(404, "ما لقينا عميل بهذا الرقم");
    setPasswordHash(known.id, await hashPassword(password));
    deleteSessionsOfCustomer(known.id);
    clearLoginFails(phone);
    addLog("admin", "resetCustomerPassword", true, `تغيير الرقم السري للعميل ${phone}`);
    res.json({ password, phone, name: known.name });
  }),
);

// ───────── قوالب الرسائل والفواتير ─────────
adminRouter.get("/templates", (req, res) => res.json({ templates: listTemplates(), placeholders: PLACEHOLDERS }));
adminRouter.post("/templates", (req, res) => {
  const { id, name, subject, body } = req.body ?? {};
  if (!String(name ?? "").trim() || !String(subject ?? "").trim() || !String(body ?? "").trim()) fail(400, "عبّي الاسم والعنوان والنص");
  res.json({ id: saveTemplate({ id: id ? Number(id) : undefined, name: String(name).trim().slice(0, 60), subject: String(subject).trim().slice(0, 200), body: String(body).slice(0, 8000) }) });
});
adminRouter.delete("/templates/:id", (req, res) => { deleteTemplate(Number(req.params.id)); res.json({ ok: true }); });

adminRouter.post("/orders/:id/preview-message", (req, res) => {
  const order = getOrder(Number(req.params.id)) ?? fail(404, "الطلب غير موجود");
  const template = getTemplate(Number(req.body?.templateId)) ?? fail(404, "القالب غير موجود");
  res.json(renderTemplate(template, order));
});

adminRouter.post(
  "/orders/:id/send-message",
  handle(async (req, res) => {
    const order = getOrder(Number(req.params.id)) ?? fail(404, "الطلب غير موجود");
    const template = getTemplate(Number(req.body?.templateId)) ?? fail(404, "القالب غير موجود");
    const to = String(req.body?.to ?? order.customer.email ?? "").trim();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(to)) fail(400, "اكتب بريد العميل");
    const message = renderTemplate(template, order);
    try {
      await sendEmail({ to, ...message });
      addLog(getConfig("smtp").active ? "smtp" : "email", `message:${template.name}`, true, `إلى ${to} — طلب ${order.number}`);
    } catch (error) {
      addLog(getConfig("smtp").active ? "smtp" : "email", `message:${template.name}`, false, error.message);
      fail(502, error.message);
    }
    res.json({ ok: true });
  }),
);

const ALNUM = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789";
// صورة الفاتورة (تنرسم في متصفح المسؤول) تنحفظ برابط عام سري، عشان تطلع معاينتها في الواتساب تحت رسالة العميل
adminRouter.post("/orders/:id/invoice-image", (req, res) => {
  const order = getOrder(Number(req.params.id)) ?? fail(404, "الطلب غير موجود");
  const parsed = parseDataUrl(req.body?.file, ["image/jpeg"]);
  if (!parsed) fail(400, "الصورة لازم تكون JPG");
  if (parsed.buffer.length > 3 * 1024 * 1024) fail(400, "الصورة أكبر من 3 ميجا");
  // رمز قصير من حروف وأرقام فقط (١٠ خانات) عشان ما ينقطع الرابط في الواتساب عند - أو _
  const token = invoiceTokenFor(order.id, () => Array.from(randomBytes(10), (b) => ALNUM[b % 62]).join(""));
  writeFileSync(path.join(UPLOADS_DIR, "invoices", `${token}.jpg`), parsed.buffer);
  res.json({ url: `${baseUrl(req)}/i/${token}` });
});

adminRouter.get("/orders/:id/invoice", (req, res) => {
  const order = getOrder(Number(req.params.id)) ?? fail(404, "الطلب غير موجود");
  res.type("html").send(invoicePage(order));
});
