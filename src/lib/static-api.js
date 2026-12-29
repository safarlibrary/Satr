import { ApiError } from "./api";
import { CATEGORIES, SEED_PRODUCTS } from "../../shared/catalog";
import { INTEGRATION_DEFINITIONS } from "../../shared/integrations";
import { DEFAULT_SETTINGS, PUBLIC_SETTING_KEYS } from "../../shared/settings";

// المعاينة: الإعدادات والتكاملات تنحفظ في المتصفح بس، والمفاتيح السرية ما تنحفظ أبد (نحفظ إنها انكتبت فقط)
const SETTINGS_KEY = "satr-preview-settings";
const INTEGRATIONS_KEY = "satr-preview-integrations";
const previewSettings = () => ({ ...DEFAULT_SETTINGS, ...readJson(SETTINGS_KEY, {}) });

function previewIntegrations() {
  const saved = readJson(INTEGRATIONS_KEY, {});
  return INTEGRATION_DEFINITIONS.map((def) => {
    const row = saved[def.key] ?? { enabled: false, config: {} };
    const values = Object.fromEntries(def.fields.map((f) => [f.name, row.config[f.name] ?? (f.type === "secret" ? "" : f.default ?? "")]));
    const ready = def.isReady ? def.isReady(values) : def.fields.filter((f) => f.required).every((f) => String(values[f.name] ?? "").trim());
    return {
      key: def.key, group: def.group, name: def.name, description: def.description, docs: def.docs,
      testable: def.fields.length > 0 && !["shipping", "analytics", "applepay"].includes(def.key),
      enabled: row.enabled, ready,
      configured: def.fields.some((f) => (f.type === "secret" ? Boolean(values[f.name]) : f.default === undefined && String(values[f.name] ?? "").trim())),
      fields: def.fields.map(({ name, label, type, placeholder, help, required, options, section }) => ({
        name, label, type, placeholder, help, required, options, section,
        value: type === "secret" ? "" : values[name],
        saved: type === "secret" ? Boolean(values[name]) : undefined,
      })),
    };
  });
}

const PRODUCTS_KEY = "satr-preview-products-v4";

const ORDERS_KEY = "satr-preview-orders";

const LISTS_KEY = "satr-preview-lists";

const PREVIEW_SHIPPING_FEE = 25;

const PREVIEW_FREE_MIN = 150;

const readJson = (c, r) => {
  try {
    return JSON.parse(localStorage.getItem(c) ?? "null") ?? r;
  } catch {
    return r;
  }
};

const writeJson = (c, r) => {
  try {
    localStorage.setItem(c, JSON.stringify(r));
  } catch {}
};

import { normalizePhone } from "./validate";

const bodyOf = (c) => c.json ?? {};

function getProducts() {
  const c = readJson(PRODUCTS_KEY, null);
  if (c) {
    return c;
  }
  const r = SEED_PRODUCTS.map((o) => ({
    ...o,
    stock: o.stock ?? 25,
    active: true,
  }));
  writeJson(PRODUCTS_KEY, r);
  return r;
}

const saveProducts = (c) => writeJson(PRODUCTS_KEY, c);

const getOrders = () => readJson(ORDERS_KEY, []);

const saveOrders = (c) => writeJson(ORDERS_KEY, c);

const getLists = () => readJson(LISTS_KEY, []);

export function staticApi(c, r) {
  const o = (r.method ?? "GET").toUpperCase();
  const g = new URL(c, "http://preview.local").pathname;
  function m(S, y) {
    throw new ApiError(S, y);
  }
  const b = () => {
    if (!r.token) {
      m(401, "التوكن غلط");
    }
  };
  if (o === "POST" && g === "/api/track") return null;
  if (g.startsWith("/api/admin/pay-requests")) {
    b();
    if (o === "GET") return { requests: [], onlineAvailable: false };
    m(501, "روابط الدفع تحتاج السيرفر الحقيقي (النسخة التجريبية ما تحفظها).");
  }
  if (o === "GET" && g === "/api/admin/security") return { preview: true, days: 7, kinds: {}, byKind: [], topIps: [], recent: [] };
  if (o === "GET" && g === "/api/admin/security/alerts") return { alerts: [] };
  if (o === "POST" && g === "/api/admin/security/alerts/seen") return { ok: true };
  if (o === "GET" && g === "/api/admin/usage") {
    b();
    return { month: "", monthOut: 0, monthIn: 0, monthRequests: 0, projectedOut: 0, daysLeft: 0, daily: [], storage: { db: 0, uploads: 0, disk: null }, since: null, preview: true };
  }
  if (o === "GET" && g.startsWith("/api/admin/behavior")) return { days: 30, problems: [], products: [], clicks: [], dead: [], pages: [], names: {} };
  if (o === "GET" && g.startsWith("/api/admin/heatmap")) return { points: [] };
  if (o === "GET" && g.startsWith("/api/admin/visitors")) {
    b();
    const days = Number(new URLSearchParams(g.split("?")[1]).get("days")) || 30;
    return { days, now: 0, today: 0, yesterday: 0, summary: { visitors: 0, views: 0, newVisitors: 0, sessions: 0 }, daily: [], sources: [], referrers: [], campaigns: [], pages: [], devices: [] };
  }
  if (o === "GET" && g === "/api/catalog") {
    return {
      categories: CATEGORIES,
      products: getProducts().filter((S) => S.active !== false),
      onlinePayment: false,
      demoPayment: true,
      shipping: { fee: PREVIEW_SHIPPING_FEE, freeMin: PREVIEW_FREE_MIN },
      vatRate: 0,
      store: Object.fromEntries(PUBLIC_SETTING_KEYS.map((k) => [k, previewSettings()[k]])),
      legal: (() => {
        const row = previewIntegrations().find((i) => i.key === "legal");
        if (!row?.enabled) return {};
        return Object.fromEntries(row.fields.map((f) => [f.name, String(f.value ?? "").trim()]).filter(([, v]) => v));
      })(),
      ratings: previewRatings(),
    };
  }
  const customerFeature = previewCustomerApi(o, g, r);
  if (customerFeature !== undefined) return customerFeature;
  if (o === "GET" && g.startsWith("/api/products/")) {
    const S = decodeURIComponent(g.slice(14));
    return (
      getProducts().find((h) => h.id === S && h.active !== false) ??
      m(404, "المنتج غير موجود")
    );
  }
  if (o === "POST" && g === "/api/orders") {
    const S = bodyOf(r);
    if (!S.items?.length) {
      m(400, "السلة فاضية");
    }
    if (S.payment !== "cod") {
      m(400, "الدفع الإلكتروني غير متاح في المعاينة، اختر الدفع عند الاستلام.");
    }
    const y = getProducts();
    const h = S.items.map((w) => {
      const Y = y.find((et) => et.id === w.id && et.active !== false);
      if (!Y) {
        m(400, `المنتج ${w.id} ما عاد متوفر.`);
      }
      const J = Y.colors ?? [];
      if (J.length && (!w.color || !J.includes(w.color))) {
        m(400, `اختر لون «${Y.name}».`);
      }
      if (!J.length && w.color) {
        m(400, `«${Y.name}» ما له ألوان.`);
      }
      if (Y.stock < w.qty) {
        m(409, `الكمية المطلوبة من «${Y.name}» أكثر من المتوفر (${Y.stock}).`);
      }
      return {
        id: Y.id,
        name: Y.name,
        price: Y.price,
        qty: w.qty,
        color: w.color,
        ...(w.note && { note: String(w.note).slice(0, 240) }),
      };
    });
    for (const w of h) {
      const Y = y.find((J) => J.id === w.id);
      Y.stock -= w.qty;
    }
    saveProducts(y);
    const E = h.reduce((w, Y) => w + Y.price * Y.qty, 0);
    const z = E >= PREVIEW_FREE_MIN ? 0 : PREVIEW_SHIPPING_FEE;
    const Q = new Date();
    const Z = `SA-${String(Q.getFullYear()).slice(2)}${String(Q.getMonth() + 1).padStart(2, "0")}${String(Q.getDate()).padStart(2, "0")}-${Math.floor(1000 + Math.random() * 8999)}`;
    const O = getOrders();
    const C = {
      id: (O.at(-1)?.id ?? 0) + 1,
      number: Z,
      status: "new",
      paymentMethod: "cod",
      paymentStatus: "cod",
      customer: {
        ...S.customer,
        phone: normalizePhone(S.customer.phone),
      },
      total: Math.round((E + z) * 115) / 100,
      subtotal: E,
      shipping: z,
      vat: Math.round((E + z) * 15) / 100,
      createdAt: Q.toISOString(),
      items: h,
      note: String(S.note ?? ""),
      location: S.location ?? null,
    };
    saveOrders([...O, C]);
    return {
      number: Z,
      total: C.total,
      paymentUrl: null,
    };
  }
  if (o === "GET" && g.startsWith("/api/orders/") && !g.endsWith("/track")) {
    const S = decodeURIComponent(g.slice(12)).toUpperCase();
    const y = getOrders().find((h) => h.number === S);
    if (!y) {
      m(404, "ما لقينا طلب بهذا الرقم");
    }
    return {
      number: y.number,
      status: y.status,
      paymentStatus: y.paymentStatus,
      paymentMethod: y.paymentMethod,
      total: y.total,
      createdAt: y.createdAt,
    };
  }
  if (o === "POST" && g === "/api/orders/track") {
    const S = bodyOf(r);
    const y = getOrders().find(
      (h) => h.number === S.number.trim().toUpperCase(),
    );
    if (!y || y.customer.phone !== normalizePhone(S.phone)) {
      m(404, "ما لقينا طلب بهذا الرقم والجوال");
    }
    return {
      number: y.number,
      status: y.status,
      paymentMethod: y.paymentMethod,
      paymentStatus: y.paymentStatus,
      total: y.total,
      subtotal: y.subtotal,
      shipping: y.shipping,
      createdAt: y.createdAt,
      city: y.customer.city,
      items: y.items,
    };
  }
  if (o === "POST" && g === "/api/school-lists") {
    const S = bodyOf(r);
    const y = getLists();
    const h = (y.at(-1)?.id ?? 0) + 1;
    saveLists([
      ...y,
      {
        id: h,
        name: S.name,
        phone: normalizePhone(S.phone),
        stage: S.stage,
        text: S.text,
        file: null,
        createdAt: new Date().toISOString(),
      },
    ]);
    return {
      id: h,
    };
  }
  if (o === "POST" && g === "/api/admin/login") {
    // المعاينة بدون سيرفر: أي توكن يفتح اللوحة
    return { deviceToken: String(bodyOf(r).token ?? "preview") };
  }
  if (g.startsWith("/api/admin")) {
    b();
    if (o === "GET" && g === "/api/admin/status") {
      return {
        onlinePayment: false,
      };
    }
    if (o === "GET" && g === "/api/admin/products") {
      return {
        categories: CATEGORIES,
        products: getProducts(),
      };
    }
    if (o === "POST" && g === "/api/admin/products") {
      const h = bodyOf(r);
      const E = getProducts();
      const z = String(h.id ?? "");
      if (E.some((Z) => Z.id === z)) {
        m(409, "فيه منتج بنفس المعرّف");
      }
      const Q = toProduct(h, {
        stock: Number(h.stock ?? 0),
        active: true,
      });
      saveProducts([...E, Q]);
      return Q;
    }
    const S = /^\/api\/admin\/products\/([^/]+)(\/active|\/image)?$/.exec(g);
    if (S) {
      const h = decodeURIComponent(S[1]);
      const E = S[2];
      const z = getProducts();
      const Q = z.findIndex((O) => O.id === h);
      if (Q < 0) {
        m(404, "المنتج غير موجود");
      }
      const Z = z[Q];
      if (o === "PUT" && !E) {
        const O = toProduct(
          {
            ...bodyOf(r),
            id: h,
          },
          {
            stock: Number(bodyOf(r).stock ?? Z.stock),
            active: Z.active,
            image: Z.image,
          },
        );
        z[Q] = O;
        saveProducts(z);
        return O;
      }
      if (o === "POST" && E === "/active") {
        z[Q] = {
          ...Z,
          active: !!bodyOf(r).active,
        };
        saveProducts(z);
        return z[Q];
      }
      if (o === "POST" && E === "/image") {
        const O = String(bodyOf(r).file ?? "");
        if (!/^data:image\/(jpeg|png|webp);base64,/.test(O)) {
          m(400, "الصورة لازم تكون JPG أو PNG أو WebP");
        }
        z[Q] = {
          ...Z,
          image: O,
        };
        saveProducts(z);
        return z[Q];
      }
    }
    if (o === "GET" && g === "/api/admin/orders") {
      return getOrders()
        .slice()
        .reverse()
        .map((h) => ({
          id: h.id,
          number: h.number,
          status: h.status,
          paymentMethod: h.paymentMethod,
          paymentStatus: h.paymentStatus,
          customer: h.customer,
          total: h.total,
          createdAt: h.createdAt,
          items: h.items,
          carrier: h.carrier,
          trackingNumber: h.trackingNumber,
        }));
    }
    const y = /^\/api\/admin\/orders\/(\d+)(\/mark-paid)?$/.exec(g);
    if (y) {
      const h = Number(y[1]);
      const E = getOrders();
      const z = E.findIndex((Q) => Q.id === h);
      if (z < 0) {
        m(404, "الطلب غير موجود");
      }
      if (o === "PATCH" && bodyOf(r).status === undefined) {
        const { carrier: Cr, trackingNumber: Tn } = bodyOf(r);
        E[z] = { ...E[z], carrier: Cr || undefined, trackingNumber: Tn || undefined };
      } else if (o === "PATCH") {
        const Q = bodyOf(r).status;
        if (
          !["new", "preparing", "shipped", "delivered", "cancelled"].includes(
            Q ?? "",
          )
        ) {
          m(400, "حالة غير صحيحة");
        }
        E[z] = {
          ...E[z],
          status: Q,
        };
      }
      if (o === "POST" && y[2]) {
        E[z] = {
          ...E[z],
          paymentStatus: "paid",
        };
      }
      saveOrders(E);
      return {
        ok: true,
      };
    }
    if (o === "GET" && g === "/api/admin/school-lists") {
      return getLists().slice().reverse();
    }
    if (o === "GET" && g === "/api/admin/carriers") {
      return ["سمسا", "أرامكس", "سبل (البريد السعودي)"];
    }
    if (o === "GET" && g.startsWith("/api/admin/errors")) {
      return { days: 7, errors: [], tools: [], problems: [] };
    }
    if (o === "GET" && g === "/api/admin/settings") {
      return previewSettings();
    }
    if (o === "PUT" && g === "/api/admin/settings") {
      const next = { ...previewSettings() };
      for (const k of Object.keys(DEFAULT_SETTINGS)) if (bodyOf(r)[k] !== undefined) next[k] = typeof DEFAULT_SETTINGS[k] === "number" ? Number(bodyOf(r)[k]) : String(bodyOf(r)[k]).trim();
      writeJson(SETTINGS_KEY, next);
      return next;
    }
    if (o === "GET" && g === "/api/admin/devices") {
      const at = new Date().toISOString();
      return [{ id: 1, label: "هذا المتصفح (معاينة)", createdAt: at, lastSeenAt: at, current: true }];
    }
    if (o === "POST" && /^\/api\/admin\/devices\/\d+\/revoke$/.test(g)) {
      return { ok: true, signedOut: true };
    }
    if (o === "GET" && g === "/api/admin/integrations") {
      return { integrations: previewIntegrations(), logs: [], feedUrl: "https://satr.sa/feed/products.xml", callbackUrl: "https://safarlibrary.com/api/payments/moyasar/webhook", tuwaiqWebhookUrl: "https://safarlibrary.com/api/payments/tuwaiqpay/webhook" };
    }
    const it = /^\/api\/admin\/integrations\/(\w+)(\/test)?$/.exec(g);
    if (it) {
      const def = INTEGRATION_DEFINITIONS.find((d) => d.key === it[1]) ?? m(404, "تكامل غير معروف");
      if (it[2]) return { ok: false, message: "هذي معاينة بدون سيرفر، الاختبار يشتغل بعد ما ترفع الموقع على السيرفر." };
      const saved = readJson(INTEGRATIONS_KEY, {});
      const prev = saved[def.key]?.config ?? {};
      const { enabled, values = {}, clear = [] } = bodyOf(r);
      const config = { ...prev };
      for (const f of def.fields) {
        if (f.type === "secret") {
          if (clear.includes(f.name)) delete config[f.name];
          else if (String(values[f.name] ?? "").trim()) config[f.name] = "saved";
        } else if (values[f.name] !== undefined) config[f.name] = String(values[f.name]).trim();
      }
      writeJson(INTEGRATIONS_KEY, { ...saved, [def.key]: { enabled: Boolean(enabled), config } });
      return { ok: true };
    }
    m(404, "المسار غير موجود");
  }
  return m(404, "المسار غير موجود");
}

function saveLists(c) {
  writeJson(LISTS_KEY, c);
}

function toProduct(c, r) {
  const o = Array.isArray(c.details) ? c.details.filter(Boolean) : [];
  const f = Array.isArray(c.colors) ? c.colors.filter(Boolean) : [];
  return {
    id: String(c.id),
    name: String(c.name ?? ""),
    category: c.category,
    price: Number(c.price ?? 0),
    oldPrice: c.oldPrice ? Number(c.oldPrice) : undefined,
    art: c.art ?? "notebook",
    tint: String(c.tint ?? "var(--color-mint)"),
    badge: c.badge || undefined,
    description: String(c.description ?? ""),
    details: o,
    stock: r.stock,
    active: r.active ?? true,
    brand: c.brand || undefined,
    madeIn: c.madeIn || undefined,
    colors: f,
    image: r.image,
  };
}

// ───────── المعاينة: حساب العميل والتقييمات و«نبّهني» (تنحفظ في المتصفح بس) ─────────
const CUSTOMERS_KEY = "satr-preview-customer";
const REVIEWS_KEY = "satr-preview-reviews";

function previewRatings() {
  const out = {};
  for (const r of readJson(REVIEWS_KEY, [])) {
    const x = (out[r.productId] ??= { sum: 0, count: 0 });
    x.sum += r.rating;
    x.count += 1;
  }
  return Object.fromEntries(Object.entries(out).map(([k, v]) => [k, { avg: Math.round((v.sum / v.count) * 10) / 10, count: v.count }]));
}

function previewCustomer() {
  let token = null;
  try {
    token = localStorage.getItem("satr-customer-token");
  } catch {}
  return token ? readJson(CUSTOMERS_KEY, null) : null;
}

function previewCustomerApi(method, path, req) {
  const fail = (status, message) => {
    throw new ApiError(status, message);
  };
  const body = bodyOf(req);
  if (method === "POST" && path === "/api/auth/otp") {
    if (!/^(05\d{8})$/.test(normalizePhone(body.phone ?? ""))) fail(400, "رقم الجوال لازم يبدأ بـ 05 ويكون 10 أرقام");
    return { sent: true, devCode: "1234" };
  }
  if (method === "POST" && path === "/api/auth/verify") {
    if (String(body.code) !== "1234") fail(400, "الرمز غلط");
    const phone = normalizePhone(body.phone);
    const existing = readJson(CUSTOMERS_KEY, null);
    const customer = existing?.phone === phone ? existing : { phone, name: getOrders().find((x) => x.customer.phone === phone)?.customer.name ?? "", email: "" };
    writeJson(CUSTOMERS_KEY, customer);
    return { token: `preview-${phone}`, customer };
  }
  if (method === "POST" && (path === "/api/auth/register" || path === "/api/auth/login")) {
    const phone = normalizePhone(body.phone ?? "");
    if (!/^(05\d{8})$/.test(phone)) fail(400, "رقم الجوال لازم يبدأ بـ 05 ويكون 10 أرقام");
    if (String(body.password ?? "").length < 6) fail(400, "الرمز السري لازم يكون ٦ خانات على الأقل");
    const accounts = readJson("satr-preview-accounts", {});
    if (path === "/api/auth/register") {
      if (accounts[phone]) fail(409, "هذا الرقم مسجّل من قبل، سجّل دخولك برمزك السري");
      accounts[phone] = body.password;
      writeJson("satr-preview-accounts", accounts);
    } else if (accounts[phone] !== body.password) fail(401, "الجوال أو الرمز السري غلط");
    const existing = readJson(CUSTOMERS_KEY, null);
    const customer = existing?.phone === phone ? existing : { phone, name: String(body.name ?? ""), email: "" };
    writeJson(CUSTOMERS_KEY, customer);
    return { token: `preview-${phone}`, customer };
  }
  if (method === "POST" && path === "/api/auth/logout") return { ok: true };
  if (path === "/api/me") {
    const customer = previewCustomer() ?? fail(401, "سجّل دخولك");
    if (method === "PUT") {
      const next = { ...customer, name: String(body.name ?? customer.name), email: String(body.email ?? customer.email) };
      writeJson(CUSTOMERS_KEY, next);
      return next;
    }
    const orders = getOrders().filter((x) => x.customer.phone === customer.phone).reverse();
    return { customer, orders, reviews: readJson(REVIEWS_KEY, []).filter((x) => x.phone === customer.phone) };
  }
  if (method === "POST" && path === "/api/reviews") {
    const customer = previewCustomer() ?? fail(401, "سجّل دخولك");
    const order = getOrders().find((x) => x.number === body.orderNumber && x.customer.phone === customer.phone) ?? fail(404, "الطلب غير موجود");
    if (order.status !== "delivered") fail(400, "تقدر تقيّم بعد ما يوصلك الطلب");
    const rest = readJson(REVIEWS_KEY, []).filter((x) => !(x.productId === body.productId && x.orderNumber === order.number));
    writeJson(REVIEWS_KEY, [
      ...rest,
      { id: Date.now(), productId: body.productId, orderNumber: order.number, phone: customer.phone, name: customer.name || order.customer.name, rating: Number(body.rating), comment: String(body.comment ?? ""), createdAt: new Date().toISOString() },
    ]);
    return { ok: true };
  }
  if (method === "POST" && (path === "/api/carts" || path === "/api/stock-alerts")) return { ok: true };
  if (path.startsWith("/api/geo/")) fail(503, "الخريطة تشتغل على السيرفر");
  return undefined;
}
