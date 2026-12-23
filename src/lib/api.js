import { getLang, translateServer } from "./i18n.jsx";
import { logRequestFailure } from "./behavior";

// كل طلبات الواجهة للسيرفر تمر من هنا.
// في وضع المعاينة (VITE_STATIC_PREVIEW=1) ما فيه سيرفر، والبيانات تنحفظ في متصفحك فقط (static-api.js).
export class ApiError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

const STATIC_PREVIEW = import.meta.env.VITE_STATIC_PREVIEW === "1";

export const CUSTOMER_KEY = "satr-customer-token";
export function readCustomerToken() {
  try {
    return localStorage.getItem(CUSTOMER_KEY);
  } catch {
    return null;
  }
}

export async function api(path, options = {}) {
  if (STATIC_PREVIEW) {
    const { staticApi } = await import("./static-api");
    return staticApi(path, options);
  }
  const headers = {};
  if (options.json !== undefined) headers["Content-Type"] = "application/json";
  if (getLang() === "en" && !path.startsWith("/api/admin")) headers["X-Lang"] = "en";
  if (options.token) headers.Authorization = `Bearer ${options.token}`;
  // العميل المسجّل دخوله برقم جواله
  const customerToken = readCustomerToken();
  if (customerToken && !path.startsWith("/api/admin")) headers["X-Customer-Token"] = customerToken;
  const method = options.method ?? "GET";
  const send = () => fetch(path, { method, headers, body: options.json !== undefined ? JSON.stringify(options.json) : undefined });
  // القراءة (GET) نعيدها لو السيرفر يعيد تشغيله بعد تحديث (ثواني) أو انقطع الاتصال لحظة.
  // الطلبات اللي تغيّر شي (طلب، دفع) ما نعيدها عشان ما تتكرر.
  const retries = method === "GET" ? 2 : 0;
  let response;
  for (let attempt = 0; ; attempt++) {
    try {
      response = await send();
      if (attempt < retries && [502, 503, 504].includes(response.status)) throw new Error("retry");
      break;
    } catch (err) {
      if (attempt < retries) {
        await new Promise((r) => setTimeout(r, 1500 * (attempt + 1)));
        continue;
      }
      logRequestFailure(path, 0);
      throw new ApiError(0, translateServer("ما قدرنا نوصل للسيرفر، تأكد من الإنترنت وجرّب مرة ثانية."));
    }
  }
  const data = await response.json().catch(() => null);
  // رد غير JSON (مثلًا استضافة بدون سيرفر) نعتبره خطأ بدل ما نمرره كبيانات
  if ((response.ok && data === null) || response.status >= 500) logRequestFailure(path, response.ok ? 502 : response.status);
  if (response.ok && data === null) throw new ApiError(502, translateServer("السيرفر غير متوفر حاليًا."));
  if (!response.ok) {
    throw new ApiError(response.status, translateServer(data?.error ?? "صار خطأ، جرّب مرة ثانية."));
  }
  return data;
}

export const fileToDataUrl = (file) =>
  new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(file);
  });
