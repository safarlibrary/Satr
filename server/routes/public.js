import { reqLang } from "../i18n.js";
import { createHash, randomBytes, randomInt } from "node:crypto";
import { writeFileSync } from "node:fs";
import path from "node:path";
import { Router } from "express";
import { sellPrice, categories, changeStock, markCartOrdered, markCartPaying, publicProduct, publicReviews, ratingSummary, upsertCustomer, publicStoreInfo, getOrderByNumber, getProduct, getSettings, insertOrder, insertSchoolList, listProducts, updateOrder, UPLOADS_DIR } from "../db.js";
import { carriers, getConfig, onlineProvider, publicConfig, trackingUrl } from "../integrations/index.js";
import { openOrderPayment } from "../onlinepay.js";
import * as tabby from "../integrations/tabby.js";
import { customerProblem, orderCreated, schoolListCreated, toolErrorAlert } from "../notify.js";
import { recordClientDiag } from "../errorlog.js";
import { EXTENSIONS, fail, isSaudiMobile, normalizePhone, parseDataUrl, rateLimit } from "../util.js";
import { securityEvent } from "../security.js";
import { isBot, recordEvents, recordVisit } from "../analytics.js";
import { DELIVERY, MIN_ORDER_TOTAL, isRiyadh } from "../../shared/delivery.js";
import { round2, includedVat } from "../../shared/tax.js";
import { baseUrl, handle } from "./helpers.js";
import { currentCustomer } from "./customer.js";

export const publicRouter = Router();

const MAX_UPLOAD = 7 * 1024 * 1024;
const STAGES = ["kg", "primary", "middle", "high"];

// كاش ٣ ثواني: كل زائر يطلب الكتالوج، ووقت الزحمة (إعلان) نوفّر على السيرفر.
// المخزون ممكن يتأخر ٣ ثواني بالعرض، والطلب نفسه يتحقق من المخزون بالسيرفر.
let catalogCache = { at: 0, body: "" };
publicRouter.get("/catalog", (req, res) => {
  if (Date.now() - catalogCache.at > 3000) catalogCache = { at: Date.now(), body: JSON.stringify(catalogPayload()) };
  res.type("json").send(catalogCache.body);
});

function catalogPayload() {
  const settings = getSettings();
  const config = publicConfig();
  return {
    categories,
    products: listProducts().map(publicProduct),
    ratings: ratingSummary(),
    legal: config.legal,
    onlinePayment: config.onlinePayment,
    demoPayment: !config.onlinePayment && settings.demoPayments === true,
    tabby: config.tabby,
    tracking: config.tracking,
    shipping: { fee: Number(settings.shippingFee), freeMin: Number(settings.freeShippingMin) },
    store: publicStoreInfo(),
    vatRate: Number(settings.vatRate) || 0,
  };
}

publicRouter.get("/products/:id", (req, res) => {
  const product = getProduct(req.params.id);
  if (!product || !product.active) fail(404, "المنتج غير موجود");
  res.json(publicProduct(product));
});

function orderNumber() {
  const d = new Date();
  for (;;) {
    const number = `SA-${String(d.getFullYear()).slice(2)}${String(d.getMonth() + 1).padStart(2, "0")}${String(d.getDate()).padStart(2, "0")}-${randomInt(1000, 10000)}`;
    if (!getOrderByNumber(number)) return number;
  }
}

function validCustomer(c) {
  const text = (v, min) => typeof v === "string" && v.trim().length >= min;
  if (!c || !text(c.name, 2) || !isSaudiMobile(c.phone) || !text(c.city, 2) || !text(c.district, 2) || !text(c.address, 3)) {
    fail(400, "في حقول ناقصة في عنوان التوصيل، راجعها.");
  }
  const email = typeof c.email === "string" ? c.email.trim().slice(0, 120) : "";
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) fail(400, "البريد غير صحيح");
  return { name: c.name.trim(), phone: normalizePhone(c.phone), email, city: c.city.trim(), district: c.district.trim(), address: c.address.trim() };
}

publicRouter.post(
  "/orders",
  rateLimit("orders", 40, 10 * 60 * 1000),
  handle(async (req, res) => {
    const body = req.body ?? {};
    if (!Array.isArray(body.items) || !body.items.length) fail(400, "السلة فاضية");
    if (body.items.length > 60) fail(400, "الطلب فيه منتجات كثيرة");
    const payment = ["cod", "online", "tabby"].includes(body.payment) ? body.payment : fail(400, "اختر طريقة الدفع");
    if (payment === "online" && !onlineProvider()) fail(400, "الدفع الإلكتروني غير مفعّل حالياً، اختر الدفع عند الاستلام.");
    if (payment === "tabby" && !getConfig("tabby").active) fail(400, "تابي غير مفعّل حالياً، اختر طريقة ثانية.");
    const customer = validCustomer(body.customer);
    if (payment === "cod" && !isRiyadh(customer.city)) fail(400, DELIVERY.codOnlyRiyadh);

    // نجمع الكميات لنفس المنتج واللون، ونتأكد من المخزون
    const items = body.items.map((line) => {
      const qty = Number(line?.qty);
      if (!Number.isInteger(qty) || qty < 1 || qty > 99) fail(400, "كمية غير صحيحة");
      const product = getProduct(String(line.id ?? ""));
      if (!product || !product.active) fail(400, `المنتج ${line.id} ما عاد متوفر.`);
      const colors = product.colors ?? [];
      if (colors.length && (!line.color || !colors.includes(line.color))) fail(400, `اختر لون «${product.name}».`);
      if (!colors.length && line.color) fail(400, `«${product.name}» ما له ألوان.`);
      const note = String(line.note ?? "").replace(/\s+/g, " ").trim().slice(0, 240);
      return { id: product.id, name: product.name, ...(product.en?.name && { nameEn: product.en.name }), price: sellPrice(product.price), qty, color: line.color || undefined, ...(note && { note }) };
    });
    const needed = new Map();
    for (const item of items) needed.set(item.id, (needed.get(item.id) ?? 0) + item.qty);
    for (const [id, qty] of needed) {
      const product = getProduct(id);
      if (product.stock < qty) fail(409, `الكمية المطلوبة من «${product.name}» أكثر من المتوفر (${product.stock}).`);
    }
    // المنتجات اللي لها كمية لكل لون
    for (const item of items) {
      const product = getProduct(item.id);
      const left = item.color ? product.colorStock?.[item.color] : undefined;
      const sameColor = items.filter((i) => i.id === item.id && i.color === item.color).reduce((s, i) => s + i.qty, 0);
      if (left !== undefined && left < sameColor) fail(409, `اللون ${item.color} من «${product.name}» المتوفر منه ${left} بس.`);
    }

    const settings = getSettings();
    const subtotal = items.reduce((sum, i) => sum + i.price * i.qty, 0);
    const shipping = subtotal >= Number(settings.freeShippingMin) ? 0 : Number(settings.shippingFee);
    if (subtotal + shipping < MIN_ORDER_TOTAL) fail(400, `أقل طلب ${MIN_ORDER_TOTAL} ر.س مع التوصيل، وطلبك ${subtotal + shipping} ر.س. زوّد المنتجات عشان يكمل.`);
    // الأسعار والتوصيل شاملة الضريبة: الضريبة جزء من الإجمالي وما تنضاف فوقه
    const vat = includedVat(subtotal + shipping, settings.vatRate);
    const claimToken = randomBytes(24).toString("base64url");
    let order = insertOrder({
      number: orderNumber(),
      paymentMethod: payment === "cod" ? "cod" : "online",
      paymentStatus: payment === "cod" ? "cod" : "awaiting_payment",
      paymentProvider: payment === "cod" ? null : payment === "tabby" ? "tabby" : onlineProvider(),
      customer,
      items,
      lang: reqLang(req),
      customerId: currentCustomer(req)?.id ?? null,
      claimHash: currentCustomer(req) ? null : createHash("sha256").update(claimToken).digest("hex"),
      note: typeof body.note === "string" ? body.note.trim().slice(0, 500) : "",
      location: Number.isFinite(body.location?.lat) && Number.isFinite(body.location?.lng) ? { lat: Number(body.location.lat.toFixed(6)), lng: Number(body.location.lng.toFixed(6)) } : null,
      subtotal,
      shipping,
      vat,
      total: round2(subtotal + shipping),
    });
    // نحجز الكمية من المخزون مباشرة
    for (const item of items) changeStock(item.id, -item.qty, item.color);

    let paymentUrl = null;
    const base = baseUrl(req);
    try {
      if (payment === "online") {
        const opened = await openOrderPayment(base, order, `${base}/#/order/${encodeURIComponent(order.number)}`);
        order = updateOrder(order.id, { paymentRef: opened.ref, paymentProvider: opened.provider });
        paymentUrl = opened.url;
      }
      if (payment === "tabby") {
        const back = (result) => `${base}/api/payments/tabby/return?order=${encodeURIComponent(order.number)}&result=${result}`;
        const session = await tabby.createSession(getConfig("tabby").values, { order, successUrl: back("success"), cancelUrl: back("cancel"), failureUrl: back("failure") });
        order = updateOrder(order.id, { paymentRef: session.paymentId });
        paymentUrl = session.url;
      }
    } catch (error) {
      // فشل إنشاء الدفع: نلغي الطلب ونرجّع المخزون
      updateOrder(order.id, { status: "cancelled", stockReleased: true });
      for (const item of items) changeStock(item.id, item.qty, item.color);
      console.error(`[payment] ${order.number}: ${error.message}`);
      fail(502, payment === "tabby" && !/^\d{3} /.test(error.message) ? error.message : "ما قدرنا نفتح صفحة الدفع، جرّب مرة ثانية أو اختر الدفع عند الاستلام.");
    }

    if (typeof body.cartId === "string") {
      // الدفع عند الاستلام يكمل الطلب. الدفع الإلكتروني ما يكتمل إلا لما يتأكد الدفع، فنخلي السلة ظاهرة بمرحلة «وصل للدفع»
      if (payment === "cod") markCartOrdered(body.cartId, order.number);
      else markCartPaying(body.cartId, order.number);
    }
    // نحفظ العميل (اسمه وبريده) عشان يطلع في قسم العملاء
    upsertCustomer(customer.phone, { name: customer.name, ...(customer.email ? { email: customer.email } : {}) });
    orderCreated(order);
    res.json({ number: order.number, total: order.total, paymentUrl, ...(order.customerId ? {} : { claimToken }) });
  }),
);

publicRouter.post("/orders/track", rateLimit("track", 30, 10 * 60 * 1000), (req, res) => {
  const { number, phone } = req.body ?? {};
  const order = getOrderByNumber(String(number ?? "").trim().toUpperCase());
  if (!order || order.customer.phone !== normalizePhone(phone)) {
    securityEvent("track_fail", req.ip);
    fail(404, "ما لقينا طلب بهذا الرقم والجوال");
  }
  res.json({
    number: order.number,
    customerName: order.customer.name,
    status: order.status,
    paymentMethod: order.paymentMethod,
    paymentStatus: order.paymentStatus,
    total: order.total,
    subtotal: order.subtotal,
    shipping: order.shipping,
    vat: order.vat ?? 0,
    createdAt: order.createdAt,
    city: order.customer.city,
    items: order.items,
    carrier: order.carrier,
    trackingNumber: order.trackingNumber,
    trackingUrl: trackingUrl(order.carrier, order.trackingNumber),
  });
});

// طلب «عند الاستلام»: العميل يدخل رقم الطلب وجواله ويدفع إلكترونيًا بدل الكاش (ميسّر)
publicRouter.post(
  "/orders/pay-online",
  rateLimit("pay-online", 10, 10 * 60 * 1000),
  handle(async (req, res) => {
    const { number, phone } = req.body ?? {};
    let order = getOrderByNumber(String(number ?? "").trim().toUpperCase());
    if (!order || order.customer.phone !== normalizePhone(phone)) fail(404, "ما لقينا طلب بهذا الرقم والجوال");
    if (order.status === "cancelled") fail(400, "هذا الطلب ملغي.");
    if (order.paymentStatus === "paid") fail(400, "الطلب مدفوع من قبل.");
    if (!["cod", "awaiting_payment"].includes(order.paymentStatus)) fail(400, "ما نقدر نفتح الدفع لهذا الطلب.");
    if (!onlineProvider()) fail(400, "الدفع الإلكتروني غير مفعّل حالياً، ادفع للمندوب عند الاستلام.");
    const base = baseUrl(req);
    try {
      const opened = await openOrderPayment(base, order, `${base}/#/track`);
      order = updateOrder(order.id, { paymentRef: opened.ref, paymentProvider: opened.provider, paymentStatus: "awaiting_payment" });
      res.json({ paymentUrl: opened.url });
    } catch (error) {
      console.error(`[payment] ${order.number}: ${error.message}`);
      fail(502, "ما قدرنا نفتح صفحة الدفع، جرّب مرة ثانية أو ادفع للمندوب.");
    }
  }),
);

publicRouter.get("/orders/:number", rateLimit("order-lookup", 60, 10 * 60 * 1000), (req, res) => {
  const order = getOrderByNumber(String(req.params.number).toUpperCase());
  if (!order) fail(404, "ما لقينا طلب بهذا الرقم");
  res.json({ number: order.number, status: order.status, paymentStatus: order.paymentStatus, paymentMethod: order.paymentMethod, paymentReturned: order.paymentReturned, total: order.total, createdAt: order.createdAt });
});

publicRouter.post("/school-lists", rateLimit("lists", 10, 10 * 60 * 1000), (req, res) => {
  const { name, phone, stage, text, file } = req.body ?? {};
  if (typeof name !== "string" || name.trim().length < 2) fail(400, "اكتب اسمك");
  if (!isSaudiMobile(phone)) fail(400, "رقم الجوال لازم يبدأ بـ 05 ويكون 10 أرقام");
  if (!STAGES.includes(stage)) fail(400, "اختر المرحلة الدراسية");
  const cleanText = typeof text === "string" ? text.trim().slice(0, 5000) : "";
  let stored = null;
  let fileType = null;
  if (file) {
    const parsed = parseDataUrl(file, ["image/jpeg", "image/png", "image/webp", "application/pdf"]);
    if (!parsed) fail(400, "الملف لازم يكون صورة أو PDF");
    if (parsed.buffer.length > MAX_UPLOAD) fail(400, "الملف أكبر من 7 ميجا، صغّره أو صوّر القائمة بجودة أقل.");
    stored = `${Date.now()}-${randomInt(1e6, 1e7)}.${EXTENSIONS[parsed.mime]}`;
    fileType = parsed.mime;
    writeFileSync(path.join(UPLOADS_DIR, "school-lists", stored), parsed.buffer);
  }
  if (!stored && !cleanText) fail(400, "ارفع صورة القائمة أو اكتب الأدوات المطلوبة.");
  const id = insertSchoolList({ name: name.trim(), phone: normalizePhone(phone), stage, text: cleanText, file: stored, fileType });
  schoolListCreated({ id, name: name.trim(), phone: normalizePhone(phone), stage, text: cleanText, file: stored });
  res.json({ id });
});

// تقييمات المنتج الظاهرة للعميل (الاسم الأول، النجوم، التعليق، والمصدر)
publicRouter.get("/products/:id/reviews", (req, res) => {
  res.setHeader("Cache-Control", "public, max-age=60");
  res.json(publicReviews(String(req.params.id).slice(0, 80)));
});

publicRouter.get("/carriers", (req, res) => res.json(carriers().map((c) => c.name)));

// عدّاد الزوار الداخلي (يظهر في لوحة التحكم ← الزوار). ما يحفظ IP، ويتجاهل البوتات.
// نقرات الزوار والإضافة للسلة (لوحة التحكم ← سلوك العملاء)
publicRouter.post("/events", rateLimit("events", 300, 60_000, { quiet: true }), (req, res) => {
  const ua = req.get("user-agent") ?? "";
  if (!isBot(ua)) for (const p of recordEvents({ vid: req.body?.vid, events: req.body?.events, ua })) customerProblem(p);
  res.status(204).end();
});

// أخطاء أدوات الطالب ونتيجة كل تشغيل (لوحة التحكم ← الأخطاء). بدون ملفات ولا أسماء ملفات.
publicRouter.post("/diag", rateLimit("diag", 120, 60_000, { quiet: true }), (req, res) => {
  const ua = req.get("user-agent") ?? "";
  if (!isBot(ua)) for (const e of recordClientDiag({ vid: req.body?.vid, items: req.body?.items, ua })) toolErrorAlert(e);
  res.status(204).end();
});

publicRouter.post("/track", rateLimit("visit", 300, 60_000, { quiet: true }), (req, res) => {
  const ua = req.get("user-agent") ?? "";
  if (!isBot(ua)) {
    const b = req.body ?? {};
    recordVisit({ vid: b.vid, path: b.path, entry: Boolean(b.entry), isNew: Boolean(b.isNew), ref: String(b.ref ?? "").slice(0, 300), utmSource: b.utmSource, utmCampaign: b.utmCampaign, ua, selfHost: req.hostname });
  }
  res.status(204).end();
});
