import { request } from "./http.js";

// طويق باي: مدى، Apple Pay، STC Pay، فيزا، ماستركارد، أمريكان إكسبريس. Apple Pay يطلع على أجهزة آبل بس (أكّدت طويق باي تفعيل Apple Pay وSTC Pay على الحساب).
// الدخول بحساب التاجر ← توكن ← إنشاء فاتورة (رابط دفع) ← العميل يدفع ويرجع ← إشعار Webhook هو اللي يأكّد الدفع.
const BASES = { live: "https://onboarding-prod.tuwaiqpay.com.sa", test: "https://onboarding-uat.tuwaiqpay.com.sa" };
// للاختبار المحلي فقط (سيرفر وهمي)
const baseOf = (cfg) => (process.env.TUWAIQPAY_API_BASE || BASES[cfg.mode === "live" ? "live" : "test"]).replace(/\/$/, "");

const TOKEN_TTL = 3 * 60 * 1000; // صلاحية التوكن عندهم قصيرة، فنحدّثه بسرعة
const tokens = new Map(); // base|username → { token, at }

async function login(cfg, force = false) {
  const base = baseOf(cfg);
  const key = `${base}|${cfg.username}`;
  const cached = tokens.get(key);
  if (!force && cached && Date.now() - cached.at < TOKEN_TTL) return cached.token;
  const res = await request(`${base}/api/v1/auth/authenticate`, {
    method: "POST",
    headers: { "X-Language": "ar" },
    json: { username: cfg.username, userNameType: cfg.userNameType === "EMAIL" ? "EMAIL" : "MOBILE", password: cfg.password },
    timeout: 15_000,
  });
  const token = res?.data?.access_token;
  if (!token) throw new Error("طويق باي ما رجّع توكن دخول، تأكد من اسم المستخدم والرقم السري");
  tokens.set(key, { token, at: Date.now() });
  return token;
}

// نسوي الطلب، ولو رجع 401 (انتهى التوكن) ندخل من جديد مرة وحدة
async function authed(cfg, path, options) {
  const run = async (force) => request(`${baseOf(cfg)}${path}`, { ...options, headers: { ...options.headers, Authorization: `Bearer ${await login(cfg, force)}` } });
  try {
    return await run(false);
  } catch (error) {
    // انتهاء التوكن عندهم يرجع 401 أو 403 مع EXPIRED_TOKEN: نجدد الدخول مرة وحدة ونعيد
    const msg = String(error.message);
    const expired = msg.startsWith("401") || (msg.startsWith("403") && /token/i.test(msg));
    if (!expired) throw error;
    return run(true);
  }
}

// فاتورة جديدة: نرجّع رابط الدفع ومعرّفات نخزنها مع الطلب
export async function createBill(cfg, { amount, description, customerName, customerPhone, redirectUrl }) {
  const res = await authed(cfg, "/api/v1/integration/bills", {
    method: "POST",
    json: {
      amount: Math.round(Number(amount) * 100) / 100,
      supportedPaymentMethods: ["MADA", "APPLE_PAY", "STC_PAY", "VISA", "MASTER", "AMEX"],
      description: String(description).slice(0, 255),
      customerName: String(customerName || "عميل").slice(0, 100),
      customerMobilePhone: customerPhone,
      includeVat: false,
      english: false,
      ...(redirectUrl ? { redirectUrl } : {}),
    },
  });
  const bill = res?.data;
  if (!bill?.link || !bill.transactionId || bill.billId === undefined) throw new Error("طويق باي ما رجّع رابط دفع صحيح");
  if (!/^https:\/\//i.test(bill.link) && !process.env.TUWAIQPAY_API_BASE) throw new Error("رابط الدفع غير آمن");
  // المرجع المحفوظ مع الطلب: نطابق معه الـ Webhook بالمعرّفين مع بعض (transactionId + billId)
  return { ref: `${bill.transactionId}:${bill.billId}`, url: bill.link, expireDate: bill.expireDate };
}

export async function test(cfg) {
  await login(cfg, true);
  return cfg.mode === "live" ? "الدخول نجح (وضع حقيقي)" : "الدخول نجح (وضع تجريبي)";
}
