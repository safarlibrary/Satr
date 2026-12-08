import { useCallback, useEffect, useState } from "react";
import { CUSTOMER_KEY, api, readCustomerToken } from "./api";

// حساب العميل (تسجيل الدخول برمز SMS). الحالة مشتركة بين كل الصفحات عن طريق حدث في المتصفح.
const EVENT = "satr-account";
const notify = () => window.dispatchEvent(new Event(EVENT));

export function saveCustomerToken(token) {
  try {
    if (token) localStorage.setItem(CUSTOMER_KEY, token);
    else localStorage.removeItem(CUSTOMER_KEY);
  } catch {}
  notify();
}

export function useAccount() {
  const [state, setState] = useState({ status: readCustomerToken() ? "loading" : "guest" });
  const load = useCallback(() => {
    if (!readCustomerToken()) return setState({ status: "guest" });
    api("/api/me")
      .then((data) => setState({ status: "ready", ...data }))
      .catch((error) => {
        if (error.status === 401) {
          saveCustomerToken(null);
          setState({ status: "guest" });
        } else setState({ status: "error", message: error.message });
      });
  }, []);
  useEffect(() => {
    load();
    window.addEventListener(EVENT, load);
    return () => window.removeEventListener(EVENT, load);
  }, [load]);
  const logout = useCallback(async () => {
    await api("/api/auth/logout", { method: "POST" }).catch(() => {});
    saveCustomerToken(null);
  }, []);
  return { ...state, reload: load, logout };
}

// ───── ربط طلبات الضيف بالحساب ─────
// كل طلب كضيف يرجع برمز مطالبة سرّي نحفظه في هذا المتصفح بس. لما العميل يسجّل أو يدخل من نفس المتصفح
// نرسل الرموز للسيرفر، وهو يربط الطلبات بحسابه بشرط تطابق الجوال. من جوال ثاني ما يلقى الرمز فما يتربط شي.
const CLAIMS_KEY = "satr-claims";
const CLAIM_TTL = 90 * 24 * 60 * 60 * 1000;
export function readClaims() {
  try {
    const list = JSON.parse(localStorage.getItem(CLAIMS_KEY) || "[]");
    return Array.isArray(list) ? list.filter((c) => c?.number && c?.token && Date.now() - c.at < CLAIM_TTL) : [];
  } catch {
    return [];
  }
}
export function addClaim(number, token) {
  if (!number || !token) return;
  try {
    const list = readClaims().filter((c) => c.number !== number);
    list.push({ number, token, at: Date.now() });
    localStorage.setItem(CLAIMS_KEY, JSON.stringify(list.slice(-20)));
  } catch {}
}
export function dropClaims(numbers) {
  try {
    const gone = new Set(numbers ?? []);
    localStorage.setItem(CLAIMS_KEY, JSON.stringify(readClaims().filter((c) => !gone.has(c.number))));
  } catch {}
}
