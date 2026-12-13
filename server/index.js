import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import express from "express";
import { ROOT, ENV } from "./env.js";
import { UPLOADS_DIR } from "./db.js";
import { getConfig } from "./integrations/index.js";
import { HttpError } from "./util.js";
import { adminRouter } from "./routes/admin.js";
import { feedRouter } from "./routes/feed.js";
import { paymentsRouter } from "./routes/payments.js";
import { publicRouter } from "./routes/public.js";
import { customerRouter } from "./routes/customer.js";
import { aiRouter } from "./routes/ai.js";
import { convertRouter } from "./routes/convert.js";
import { payRouter } from "./routes/pay.js";
import { trafficCounter } from "./usage.js";
import { getOrderByInvoiceToken, getSettings } from "./db.js";
import { invoicePage } from "./messages.js";
import { L, orderLang } from "./i18n.js";
import { baseUrl } from "./routes/helpers.js";
import { ALL_TOOL_PAGES, toolMeta } from "../shared/tools.js";
import { HOME_SEO, PRINT_SEO, SHOP_SEO, SITE_ALT_NAMES, SITE_NAME, categoryPath, categorySeo, productPath, productSeo } from "../shared/seo.js";
import { categories, getProduct, listProducts } from "./db.js";

const app = express();
app.set("trust proxy", 1);
app.disable("x-powered-by");
app.use(trafficCounter);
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
const BIG_BODY = [/^\/api\/school-lists$/, /^\/api\/admin\/orders\/\d+\/invoice-image$/, /^\/api\/admin\/products\/[^/]+\/image$/];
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
  res.type("application/xml").send(
    `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${paths
      .map((p) => `  <url><loc>${base}${p === "/" ? "" : p}</loc></url>`)
      .join("\n")}\n</urlset>\n`,
  );
});

const escapeHtml = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);

// يحط العنوان والوصف والرابط الأساسي وبيانات منظّمة (مجاني) في صفحة الأداة قبل ما توصل للمتصفح
function toolPageHtml(html, meta, req) {
  const settings = getSettings();
  const url = `${baseUrl(req)}${meta.path}`;
  const title = `${meta.title} | ${settings.storeName}`;
  const data = {
    "@context": "https://schema.org",
    "@type": "WebApplication",
    name: meta.title,
    description: meta.description,
    url,
    inLanguage: "ar",
    applicationCategory: "EducationalApplication",
    operatingSystem: "Any",
    isAccessibleForFree: true,
    offers: { "@type": "Offer", price: "0", priceCurrency: "SAR" },
    provider: { "@type": "Organization", name: settings.storeName },
  };
  const head = [
    `<link rel="canonical" href="${escapeHtml(url)}" />`,
    `<meta property="og:type" content="website" />`,
    `<meta property="og:locale" content="ar_SA" />`,
    `<meta property="og:site_name" content="${escapeHtml(SITE_NAME)}" />`,
    `<meta property="og:title" content="${escapeHtml(title)}" />`,
    `<meta property="og:description" content="${escapeHtml(meta.description)}" />`,
    `<meta property="og:url" content="${escapeHtml(url)}" />`,
    `<script type="application/ld+json">${JSON.stringify(data).replace(/</g, "\\u003c")}</script>`,
  ].join("\n    ");
  return html
    .replace(/<title>[\s\S]*?<\/title>/, `<title>${escapeHtml(title)}</title>`)
    .replace(/<meta name="description"[^>]*>/, `<meta name="description" content="${escapeHtml(meta.description)}" />`)
    .replace("</head>", `    ${head}\n  </head>`);
}

// عنوان ووصف وبيانات منظّمة لصفحات المتجر (الرئيسية، الأقسام، المنتجات)
const imageUrlOf = (req, image) => (!image ? null : image.startsWith("/") ? `${baseUrl(req)}${image}` : `${baseUrl(req)}/catalog-images/${image}`);

function pageHtml(html, { title, description, path: pagePath, image, jsonld = [], noindex = false }, req) {
  const url = `${baseUrl(req)}${pagePath === "/" ? "" : pagePath}`;
  const head = [
    noindex ? `<meta name="robots" content="noindex" />` : `<link rel="canonical" href="${escapeHtml(url)}" />`,
    `<meta property="og:type" content="website" />`,
    `<meta property="og:locale" content="ar_SA" />`,
    `<meta property="og:site_name" content="${escapeHtml(SITE_NAME)}" />`,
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
    .replace("</head>", `    ${head}\n  </head>`);
}

const breadcrumb = (req, items) => ({
  "@context": "https://schema.org",
  "@type": "BreadcrumbList",
  itemListElement: items.map(([name, p], i) => ({ "@type": "ListItem", position: i + 1, name, item: `${baseUrl(req)}${p === "/" ? "" : p}` })),
});

function homeMeta(req) {
  const settings = getSettings();
  const base = baseUrl(req);
  return {
    ...HOME_SEO,
    path: "/",
    jsonld: [
      {
        "@context": "https://schema.org",
        "@type": "Store",
        name: settings.storeName,
        url: base,
        description: HOME_SEO.description,
        inLanguage: "ar",
        currenciesAccepted: "SAR",
        areaServed: "SA",
      },
      { "@context": "https://schema.org", "@type": "WebSite", name: SITE_NAME, alternateName: SITE_ALT_NAMES, url: base, inLanguage: "ar" },
    ],
  };
}

function printMeta(req) {
  const settings = getSettings();
  return {
    ...PRINT_SEO,
    path: "/print",
    jsonld: [
      {
        "@context": "https://schema.org",
        "@type": "Service",
        name: "نسخ وطباعة وتجليد",
        serviceType: "طباعة ونسخ وتجليد",
        description: PRINT_SEO.description,
        provider: { "@type": "Organization", name: settings.storeName, url: baseUrl(req) },
        areaServed: { "@type": "City", name: "الرياض" },
        url: `${baseUrl(req)}/print`,
      },
      breadcrumb(req, [["الرئيسية", "/"], ["نسخ وطباعة", "/print"]]),
    ],
  };
}

function shopMeta(req, categoryId) {
  if (!categoryId) {
    return { ...SHOP_SEO, path: "/shop", jsonld: [breadcrumb(req, [["الرئيسية", "/"], ["المتجر", "/shop"]])] };
  }
  const category = categories.find((c) => c.id === categoryId);
  if (!category) return null;
  const products = listProducts().filter((p) => p.category === category.id);
  if (!products.length) return null;
  const seo = categorySeo(category, products);
  const pagePath = categoryPath(category.id);
  return {
    ...seo,
    path: pagePath,
    image: imageUrlOf(req, products[0].image),
    jsonld: [
      breadcrumb(req, [["الرئيسية", "/"], ["المتجر", "/shop"], [category.name, pagePath]]),
      {
        "@context": "https://schema.org",
        "@type": "ItemList",
        name: category.name,
        itemListElement: products.map((p, i) => ({ "@type": "ListItem", position: i + 1, url: `${baseUrl(req)}${productPath(p.id)}`, name: p.name })),
      },
    ],
  };
}

function productMeta(req, id) {
  const p = getProduct(id);
  if (!p || !p.active) return null;
  const settings = getSettings();
  const category = categories.find((c) => c.id === p.category);
  const seo = productSeo(p, category, settings.storeName);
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
    brand: { "@type": "Brand", name: p.brand || settings.storeName },
    ...(category && { category: category.name }),
    offers: {
      "@type": "Offer",
      url: `${baseUrl(req)}${pagePath}`,
      priceCurrency: "SAR",
      price: Number(p.price).toFixed(2),
      itemCondition: "https://schema.org/NewCondition",
      availability: p.stock > 0 ? "https://schema.org/InStock" : "https://schema.org/OutOfStock",
      seller: { "@type": "Organization", name: settings.storeName },
    },
  };
  return {
    ...seo,
    path: pagePath,
    image: images[0],
    jsonld: [
      product,
      breadcrumb(req, [["الرئيسية", "/"], ["المتجر", "/shop"], ...(category ? [[category.name, categoryPath(category.id)]] : []), [p.name, pagePath]]),
    ],
  };
}

if (ENV.isProduction) {
  const dist = path.join(ROOT, "dist");
  if (!existsSync(path.join(dist, "index.html"))) throw new Error("شغّل npm run build قبل npm start");
  const indexHtml = readFileSync(path.join(dist, "index.html"), "utf8");
  app.use("/assets", express.static(path.join(dist, "assets"), { maxAge: "1y", immutable: true }));
  app.use(express.static(dist, { index: false }));
  app.get("/", (req, res) => res.type("html").send(pageHtml(indexHtml, homeMeta(req), req)));
  app.get("/print", (req, res) => res.type("html").send(pageHtml(indexHtml, printMeta(req), req)));
  app.get(["/shop", "/shop/:category"], (req, res) => {
    const meta = shopMeta(req, req.params.category);
    if (!meta) return res.status(404).type("html").send(pageHtml(indexHtml, { ...SHOP_SEO, path: "/shop", noindex: true }, req));
    res.type("html").send(pageHtml(indexHtml, meta, req));
  });
  app.get("/product/:id", (req, res) => {
    const meta = productMeta(req, req.params.id);
    if (!meta) return res.status(404).type("html").send(pageHtml(indexHtml, { ...SHOP_SEO, path: "/shop", noindex: true }, req));
    res.type("html").send(pageHtml(indexHtml, meta, req));
  });
  app.get(["/tools", "/tools/*"], (req, res) => {
    const meta = toolMeta(req.path.replace(/\/+$/, "") || "/");
    if (!meta) return res.status(404).type("html").send(indexHtml);
    res.type("html").send(toolPageHtml(indexHtml, meta, req));
  });
  app.get("*", (req, res) => res.sendFile(path.join(dist, "index.html")));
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
  if (status >= 500) console.error(error);
  // أخطاءنا المقصودة (HttpError) رسالتها واضحة للعميل، والباقي نخفي تفاصيله
  res.status(status).json({ error: error instanceof HttpError || status < 500 ? error.message : "صار خطأ في السيرفر، جرّب مرة ثانية." });
});

app.listen(ENV.port, () => {
  console.log(`سفر شغّال على http://localhost:${ENV.port}`);
  if (!ENV.isProduction) console.log(`لوحة التحكم: http://localhost:${ENV.port}/#/admin — التوكن: ${ENV.adminToken}`);
});
