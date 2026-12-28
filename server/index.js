import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import express from "express";
import { ROOT, ENV } from "./env.js";
import { UPLOADS_DIR } from "./db.js";
import { getConfig } from "./integrations/index.js";
import { HttpError, setRateLimitHook } from "./util.js";
import { securityEvent, securityScan, setSecurityNotifier } from "./security.js";
import { securityAlert } from "./notify.js";
import { adminRouter } from "./routes/admin.js";
import { feedRouter } from "./routes/feed.js";
import { paymentsRouter } from "./routes/payments.js";
import { publicRouter } from "./routes/public.js";
import { customerRouter } from "./routes/customer.js";
import { aiRouter } from "./routes/ai.js";
import { convertRouter } from "./routes/convert.js";
import { payRouter } from "./routes/pay.js";
import { trafficCounter } from "./usage.js";
import { logServerError } from "./errorlog.js";
import { startUnpaidExpiry } from "./expire.js";
import { getOrderByInvoiceToken, getSettings } from "./db.js";
import { invoicePage } from "./messages.js";
import { L, orderLang } from "./i18n.js";
import { baseUrl } from "./routes/helpers.js";
import { ALL_TOOL_PAGES, toolMeta } from "../shared/tools.js";
import { SEO_EN, HOME_SEO, INFO_SEO, PRINT_SEO, SHOP_SEO, SITE_ALT_NAMES, SITE_NAME, categoryPath, categorySeo, productPath, productSeo } from "../shared/seo.js";
import { categories, getProduct, listProducts, sellPrice } from "./db.js";
import { CATEGORY_EN, COLOR_EN, PRODUCT_EN } from "../shared/catalog-en.js";
import { oneCardPerGroup } from "../shared/variants.js";
import { EN } from "../src/i18n/en.js";

// نسخة إنجليزية من الصفحات المفهرسة تحت /en (الواجهة تقرأ اللغة من الرابط)
const enPath = (p) => (p === "/" ? "/en" : `/en${p}`);
const langPath = (p, lang) => (lang === "en" ? enPath(p) : p);
const enText = (ar) => EN[ar] ?? ar;
const enCategory = (c) => ({ ...c, name: c.en || CATEGORY_EN[c.id] || c.name });
function enProduct(p) {
  const e = { ...(PRODUCT_EN[p.id] ?? {}), ...Object.fromEntries(Object.entries(p.en ?? {}).filter(([, v]) => (Array.isArray(v) ? v.length : String(v ?? "").trim()))) };
  return { ...p, name: e.name || p.name, description: e.description || p.description, details: e.details?.length ? e.details : p.details, colors: (p.colors ?? []).map((c) => COLOR_EN[c] ?? c) };
}

const app = express();
app.set("trust proxy", 1);
app.disable("x-powered-by");
app.use(trafficCounter);
setSecurityNotifier(securityAlert);
setRateLimitHook((name, req) => securityEvent("rate_limited", req.ip, name));
app.use(securityScan);
// رؤوس حماية: منع تضمين الموقع في إطار من مواقع ثانية (سرقة النقرات)، ونسمح لموقعنا بس (معاينة خريطة النقرات)، ومنع الـ plugins وتغيير base، وتحديد الميزات المسموحة
app.use((req, res, next) => {
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
  res.setHeader("X-Frame-Options", "SAMEORIGIN");
  res.setHeader("Content-Security-Policy", "frame-ancestors 'self'; base-uri 'self'; object-src 'none'; form-action 'self'");
  res.setHeader("Permissions-Policy", "geolocation=(self), camera=(), microphone=(), payment=(self), usb=(), bluetooth=()");
  res.setHeader("Cross-Origin-Opener-Policy", "same-origin-allow-popups");
  if (req.secure) res.setHeader("Strict-Transport-Security", "max-age=15552000; includeSubDomains");
  next();
});
// حجم الطلب: صغير للجميع، وأكبر فقط للمسارات اللي ترفع صور (data URL)
const BIG_BODY = [/^\/api\/school-lists$/, /^\/api\/admin\/orders\/\d+\/invoice-image$/, /^\/api\/admin\/products\/[^/]+\/image$/, /^\/api\/admin\/reviews$/];
const jsonSmall = express.json({ limit: "200kb" });
const jsonBig = express.json({ limit: "12mb" });
app.use((req, res, next) => (BIG_BODY.some((re) => re.test(req.path)) ? jsonBig : jsonSmall)(req, res, next));

app.use("/api/admin", adminRouter);
app.use("/api/payments", paymentsRouter);
app.use("/api", publicRouter);
app.use("/api", customerRouter);
app.use("/api", aiRouter);
app.use("/api", convertRouter);
app.use("/api", payRouter);
app.use("/api", (req, res) => res.status(404).json({ error: "المسار غير موجود" }));
app.use("/feed", feedRouter);

// ملف تحقق Apple Pay (من التكاملات ← Apple Pay و DNS)
app.get("/.well-known/apple-developer-merchantid-domain-association", (req, res) => {
  const { active, values } = getConfig("applepay");
  if (!active) return res.status(404).send("Not found");
  res.type("text/plain").send(values.association.trim());
});

// فاتورة الطلب برابط سري (يرسله المسؤول بالواتساب): الصفحة نفسها فاتورة قابلة للطباعة، وصورتها للمعاينة في الشات
const INVOICE_TOKEN = /^[A-Za-z0-9_-]{10,40}$/;
app.get("/i/:token.jpg", (req, res) => {
  const { token } = req.params;
  const file = path.join(UPLOADS_DIR, "invoices", `${token}.jpg`);
  if (!INVOICE_TOKEN.test(token) || !getOrderByInvoiceToken(token) || !existsSync(file)) return res.status(404).send("Not found");
  res.set("Cache-Control", "private, max-age=300").sendFile(file);
});
app.get("/i/:token", (req, res) => {
  const { token } = req.params;
  const order = INVOICE_TOKEN.test(token) ? getOrderByInvoiceToken(token) : null;
  if (!order) return res.status(404).type("text/plain").send("الفاتورة غير موجودة");
  const image = `${baseUrl(req)}/i/${token}.jpg`;
  const lang = req.query.lang === "en" || req.query.lang === "ar" ? req.query.lang : orderLang(order);
  const title = L(lang, `فاتورة طلبك ${order.number} من ${getSettings().storeName}`, `Your invoice for order ${order.number} from ${getSettings().storeName}`);
  const head = [
    `<meta name="robots" content="noindex,nofollow">`,
    `<meta property="og:type" content="website">`,
    `<meta property="og:title" content="${escapeHtml(title)}">`,
    `<meta property="og:image" content="${escapeHtml(image)}">`,
    `<meta property="og:image:type" content="image/jpeg">`,
    `<title>${escapeHtml(title)}</title>`,
  ].join("");
  res.set({ "Cache-Control": "no-store", "X-Robots-Tag": "noindex" }).type("html").send(invoicePage(order, lang).replace("</head>", `${head}</head>`));
});

// صور المنتجات المرفوعة من لوحة التحكم (ملفات قوائم المدارس خاصة وما تنعرض هنا)
app.use("/uploads/products", express.static(path.join(UPLOADS_DIR, "products"), { maxAge: "7d", index: false }));
// صور المنتجات المضمّنة في المشروع، لملف المنتجات (الكتالوج)
app.use("/catalog-images", express.static(path.join(ROOT, "src/assets/products"), { maxAge: "7d", index: false }));

// ───────── جوجل: robots و sitemap، وعنوان ووصف كل صفحة أداة ─────────
app.get("/robots.txt", (req, res) => {
  res.type("text/plain").send(`User-agent: *\nAllow: /\nDisallow: /api/\n\nSitemap: ${baseUrl(req)}/sitemap.xml\n`);
});
app.get("/sitemap.xml", (req, res) => {
  const base = baseUrl(req);
  const products = listProducts();
  const usedCategories = categories.filter((c) => products.some((p) => p.category === c.id));
  const paths = [
    "/",
    "/shop",
    "/print",
    ...usedCategories.map((c) => categoryPath(c.id)),
    ...products.map((p) => productPath(p.id)),
    "/returns",
    "/contact",
    ...ALL_TOOL_PAGES.map((t) => t.path),
  ];
  const abs = (p) => `${base}${p === "/" ? "" : p}`;
  const arOnly = new Set(["/returns", "/contact"]);
  const entry = (p, lang) => {
    const loc = abs(langPath(p, lang));
    if (arOnly.has(p)) return `  <url><loc>${loc}</loc></url>`;
    return `  <url><loc>${loc}</loc>\n    <xhtml:link rel="alternate" hreflang="ar" href="${abs(p)}"/>\n    <xhtml:link rel="alternate" hreflang="en" href="${abs(enPath(p))}"/>\n    <xhtml:link rel="alternate" hreflang="x-default" href="${abs(p)}"/>\n  </url>`;
  };
  const urls = paths.flatMap((p) => (arOnly.has(p) ? [entry(p, "ar")] : [entry(p, "ar"), entry(p, "en")]));
  res.type("application/xml").send(
    `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">\n${urls.join("\n")}\n</urlset>\n`,
  );
});

const escapeHtml = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);

// يحط العنوان والوصف والرابط الأساسي وبيانات منظّمة (مجاني) في صفحة الأداة قبل ما توصل للمتصفح
// روابط النسخ (عربي/إنجليزي) لجوجل
const alternates = (req, p) => {
  const base = baseUrl(req);
  const ar = `${base}${p === "/" ? "" : p}`;
  return [
    `<link rel="alternate" hreflang="ar" href="${escapeHtml(ar)}" />`,
    `<link rel="alternate" hreflang="en" href="${escapeHtml(`${base}${enPath(p)}`)}" />`,
    `<link rel="alternate" hreflang="x-default" href="${escapeHtml(ar)}" />`,
  ];
};

function toolPageHtml(html, meta, req, lang = "ar") {
  const settings = getSettings();
  const en = lang === "en";
  const url = `${baseUrl(req)}${langPath(meta.path, lang)}`;
  const mTitle = en ? enText(meta.title) : meta.title;
  const mDesc = en ? enText(meta.description) : meta.description;
  const title = `${mTitle} | ${en ? "Safar" : settings.storeName}`;
  const data = {
    "@context": "https://schema.org",
    "@type": "WebApplication",
    name: mTitle,
    description: mDesc,
    url,
    inLanguage: lang,
    applicationCategory: "EducationalApplication",
    operatingSystem: "Any",
    isAccessibleForFree: true,
    offers: { "@type": "Offer", price: "0", priceCurrency: "SAR" },
    provider: { "@type": "Organization", name: en ? "Safar" : settings.storeName },
  };
  const head = [
    `<link rel="canonical" href="${escapeHtml(url)}" />`,
    ...alternates(req, meta.path),
    `<meta property="og:type" content="website" />`,
    `<meta property="og:locale" content="${en ? "en_US" : "ar_SA"}" />`,
    `<meta property="og:site_name" content="${escapeHtml(en ? "Safar" : SITE_NAME)}" />`,
    `<meta property="og:title" content="${escapeHtml(title)}" />`,
    `<meta property="og:description" content="${escapeHtml(mDesc)}" />`,
    `<meta property="og:url" content="${escapeHtml(url)}" />`,
    `<script type="application/ld+json">${JSON.stringify(data).replace(/</g, "\\u003c")}</script>`,
  ].join("\n    ");
  return html
    .replace(/<title>[\s\S]*?<\/title>/, `<title>${escapeHtml(title)}</title>`)
    .replace(/<meta name="description"[^>]*>/, `<meta name="description" content="${escapeHtml(mDesc)}" />`)
    .replace(/<html lang="ar" dir="rtl">/, en ? '<html lang="en" dir="ltr">' : "$&")
    .replace("</head>", `    ${head}\n  </head>`);
}

// عنوان ووصف وبيانات منظّمة لصفحات المتجر (الرئيسية، الأقسام، المنتجات)
const imageUrlOf = (req, image) => (!image ? null : image.startsWith("/") ? `${baseUrl(req)}${image}` : `${baseUrl(req)}/catalog-images/${image}`);

function pageHtml(html, { title, description, path: pagePath, image, jsonld = [], noindex = false, lang = "ar" }, req) {
  const en = lang === "en";
  const shown = langPath(pagePath, lang);
  const url = `${baseUrl(req)}${shown === "/" ? "" : shown}`;
  const head = [
    noindex ? `<meta name="robots" content="noindex" />` : `<link rel="canonical" href="${escapeHtml(url)}" />`,
    ...(noindex ? [] : alternates(req, pagePath)),
    `<meta property="og:type" content="website" />`,
    `<meta property="og:locale" content="${en ? "en_US" : "ar_SA"}" />`,
    `<meta property="og:site_name" content="${escapeHtml(en ? "Safar" : SITE_NAME)}" />`,
    `<meta property="og:title" content="${escapeHtml(title)}" />`,
    `<meta property="og:description" content="${escapeHtml(description)}" />`,
    `<meta property="og:url" content="${escapeHtml(url)}" />`,
    image ? `<meta property="og:image" content="${escapeHtml(image)}" />` : "",
    ...jsonld.map((d) => `<script type="application/ld+json">${JSON.stringify(d).replace(/</g, "\\u003c")}</script>`),
  ]
    .filter(Boolean)
    .join("\n    ");
  return html
    .replace(/<title>[\s\S]*?<\/title>/, `<title>${escapeHtml(title)}</title>`)
    .replace(/<meta name="description"[^>]*>/, `<meta name="description" content="${escapeHtml(description)}" />`)
    .replace(/<html lang="ar" dir="rtl">/, en ? '<html lang="en" dir="ltr">' : "$&")
    .replace("</head>", `    ${head}\n  </head>`);
}

const breadcrumb = (req, items, lang = "ar") => ({
  "@context": "https://schema.org",
  "@type": "BreadcrumbList",
  itemListElement: items.map(([name, p], i) => ({ "@type": "ListItem", position: i + 1, name, item: `${baseUrl(req)}${langPath(p, lang) === "/" ? "" : langPath(p, lang)}` })),
});

function homeMeta(req, lang = "ar") {
  const settings = getSettings();
  const base = baseUrl(req);
  const en = lang === "en";
  const seo = en ? SEO_EN.home : HOME_SEO;
  const url = en ? `${base}/en` : base;
  return {
    ...seo,
    path: "/",
    lang,
    jsonld: [
      {
        "@context": "https://schema.org",
        "@type": "Store",
        name: en ? "Safar" : settings.storeName,
        url,
        description: seo.description,
        inLanguage: lang,
        currenciesAccepted: "SAR",
        areaServed: "SA",
      },
      { "@context": "https://schema.org", "@type": "WebSite", name: en ? "Safar Library" : SITE_NAME, alternateName: SITE_ALT_NAMES, url, inLanguage: lang },
    ],
  };
}

function printMeta(req, lang = "ar") {
  const settings = getSettings();
  const en = lang === "en";
  const seo = en ? SEO_EN.print : PRINT_SEO;
  return {
    ...seo,
    path: "/print",
    lang,
    jsonld: [
      {
        "@context": "https://schema.org",
        "@type": "Service",
        name: en ? "Printing, copying and binding" : "نسخ وطباعة وتجليد",
        serviceType: en ? "Printing, copying and binding" : "طباعة ونسخ وتجليد",
        description: seo.description,
        provider: { "@type": "Organization", name: en ? "Safar" : settings.storeName, url: baseUrl(req) },
        areaServed: { "@type": "City", name: en ? "Riyadh" : "الرياض" },
        url: `${baseUrl(req)}${langPath("/print", lang)}`,
      },
      breadcrumb(req, [[en ? "Home" : "الرئيسية", "/"], [en ? "Printing" : "نسخ وطباعة", "/print"]], lang),
    ],
  };
}

function shopMeta(req, categoryId, lang = "ar") {
  const en = lang === "en";
  const home = en ? "Home" : "الرئيسية";
  if (!categoryId) {
    return { ...(en ? SEO_EN.shop : SHOP_SEO), path: "/shop", lang, jsonld: [breadcrumb(req, [[home, "/"], [en ? "Shop" : "المتجر", "/shop"]], lang)] };
  }
  const raw = categories.find((c) => c.id === categoryId);
  if (!raw) return null;
  const category = en ? enCategory(raw) : raw;
  const products = listProducts().filter((p) => p.category === raw.id).map((p) => (en ? enProduct(p) : p));
  if (!products.length) return null;
  const seo = categorySeo(category, products, lang);
  const pagePath = categoryPath(category.id);
  return {
    ...seo,
    path: pagePath,
    lang,
    image: imageUrlOf(req, products[0].image),
    jsonld: [
      breadcrumb(req, [[home, "/"], [en ? "Shop" : "المتجر", "/shop"], [category.name, pagePath]], lang),
      {
        "@context": "https://schema.org",
        "@type": "ItemList",
        name: category.name,
        itemListElement: oneCardPerGroup(products).map((p, i) => ({ "@type": "ListItem", position: i + 1, url: `${baseUrl(req)}${langPath(productPath(p.id), lang)}`, name: p.name })),
      },
    ],
  };
}

function productMeta(req, id, lang = "ar") {
  const raw = getProduct(id);
  if (!raw || !raw.active) return null;
  const en = lang === "en";
  const p = en ? enProduct(raw) : raw;
  const settings = getSettings();
  const rawCategory = categories.find((c) => c.id === p.category);
  const category = rawCategory && en ? enCategory(rawCategory) : rawCategory;
  const storeName = en ? "Safar" : settings.storeName;
  const seo = productSeo(p, category, storeName, lang);
  const pagePath = productPath(p.id);
  const images = [p.image, ...Object.values(p.colorImages ?? {}), ...(p.images ?? [])]
    .filter((v, i, a) => v && !String(v).startsWith("data:") && a.indexOf(v) === i)
    .slice(0, 6)
    .map((v) => imageUrlOf(req, v));
  const product = {
    "@context": "https://schema.org",
    "@type": "Product",
    name: p.name,
    description: seo.description,
    sku: p.id,
    ...(images.length && { image: images }),
    brand: { "@type": "Brand", name: p.brand || storeName },
    ...(category && { category: category.name }),
    offers: {
      "@type": "Offer",
      url: `${baseUrl(req)}${langPath(pagePath, lang)}`,
      priceCurrency: "SAR",
      price: sellPrice(p.price).toFixed(2),
      itemCondition: "https://schema.org/NewCondition",
      availability: p.stock > 0 ? "https://schema.org/InStock" : "https://schema.org/OutOfStock",
      seller: { "@type": "Organization", name: storeName },
    },
  };
  return {
    ...seo,
    path: pagePath,
    lang,
    image: images[0],
    jsonld: [
      product,
      breadcrumb(req, [[en ? "Home" : "الرئيسية", "/"], [en ? "Shop" : "المتجر", "/shop"], ...(category ? [[category.name, categoryPath(category.id)]] : []), [p.name, pagePath]], lang),
    ],
  };
}

if (ENV.isProduction) {
  const dist = path.join(ROOT, "dist");
  if (!existsSync(path.join(dist, "index.html"))) throw new Error("شغّل npm run build قبل npm start");
  const indexHtml = readFileSync(path.join(dist, "index.html"), "utf8");
  app.use("/assets", express.static(path.join(dist, "assets"), { maxAge: "1y", immutable: true }));
  app.use(express.static(dist, { index: false }));
  for (const lang of ["ar", "en"]) {
    const pre = lang === "en" ? "/en" : "";
    const notFound = (req, res) => res.status(404).type("html").send(pageHtml(indexHtml, { ...(lang === "en" ? SEO_EN.shop : SHOP_SEO), path: "/shop", noindex: true, lang }, req));
    app.get(pre || "/", (req, res) => res.type("html").send(pageHtml(indexHtml, homeMeta(req, lang), req)));
    app.get(`${pre}/print`, (req, res) => res.type("html").send(pageHtml(indexHtml, printMeta(req, lang), req)));
    app.get([`${pre}/shop`, `${pre}/shop/:category`], (req, res) => {
      const meta = shopMeta(req, req.params.category, lang);
      if (!meta) return notFound(req, res);
      res.type("html").send(pageHtml(indexHtml, meta, req));
    });
    app.get(`${pre}/product/:id`, (req, res) => {
      const meta = productMeta(req, req.params.id, lang);
      if (!meta) return notFound(req, res);
      res.type("html").send(pageHtml(indexHtml, meta, req));
    });
    app.get([`${pre}/tools`, `${pre}/tools/*`], (req, res) => {
      const meta = toolMeta((req.path.slice(pre.length) || "/").replace(/\/+$/, "") || "/");
      if (!meta) return res.status(404).type("html").send(indexHtml);
      res.type("html").send(toolPageHtml(indexHtml, meta, req, lang));
    });
  }
  for (const [infoPath, seo] of Object.entries(INFO_SEO)) {
    app.get(infoPath, (req, res) => res.type("html").send(pageHtml(indexHtml, { ...seo, path: infoPath }, req)));
  }
  // أي مسار ثاني ما له صفحة: ٤٠٤ مع noindex (قبل كان يرجّع الرئيسية بـ٢٠٠ وجوجل يعدّه Soft 404)
  app.get("*", (req, res) => res.status(404).type("html").send(pageHtml(indexHtml, { ...HOME_SEO, path: "/", noindex: true }, req)));
} else {
  const { createServer } = await import("vite");
  const vite = await createServer({ root: ROOT, server: { middlewareMode: true }, appType: "spa" });
  app.use(vite.middlewares);
}

// أي خطأ: نرجّع رسالة واضحة بالعربي بدل ما يطيح السيرفر
app.use((error, req, res, next) => {
  if (res.headersSent) return next(error);
  if (error?.type === "entity.too.large") return res.status(413).json({ error: "الملف أكبر من المسموح" });
  if (error?.type === "entity.parse.failed") return res.status(400).json({ error: "بيانات غير صحيحة" });
  const status = Number(error?.status) || 500;
  if (status >= 500) {
    console.error(error);
    logServerError({ path: req.originalUrl, status, code: error?.code || error?.name, message: error?.message, ua: req.get("user-agent") });
  }
  // أخطاءنا المقصودة (HttpError) رسالتها واضحة للعميل، والباقي نخفي تفاصيله
  res.status(status).json({ error: error instanceof HttpError || status < 500 ? error.message : "صار خطأ في السيرفر، جرّب مرة ثانية." });
});

startUnpaidExpiry();

app.listen(ENV.port, () => {
  console.log(`سفر شغّال على http://localhost:${ENV.port}`);
  if (!ENV.isProduction) console.log(`لوحة التحكم: http://localhost:${ENV.port}/#/admin — التوكن: ${ENV.adminToken}`);
});
