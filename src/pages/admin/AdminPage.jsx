import { useEffect, useRef, useState } from "react";
import { Squiggle } from "../../components/Decor";
import { Field } from "../../components/Field";
import { ApiError, api } from "../../lib/api";
import { NotFoundPage } from "../NotFound";
import { AdminOrders } from "./AdminOrders";
import { AdminProducts } from "./AdminProducts";
import { AdminIntegrations } from "./AdminIntegrations";
import { AdminOverview } from "./AdminOverview";
import { AdminSchoolLists } from "./AdminSchoolLists";
import { AdminSettings } from "./AdminSettings";
import { AdminStats } from "./AdminStats";
import { AdminUsage } from "./AdminUsage";
import { AdminVisitors } from "./AdminVisitors";
import { AdminBehavior } from "./AdminBehavior";
import { AdminErrors } from "./AdminErrors";
import { AdminSecurity } from "./AdminSecurity";
import { SecurityAlert } from "./SecurityAlert";
import { AdminPayRequests } from "./AdminPayRequests";
import { AdminCustomers } from "./AdminCustomers";
import { AdminAlerts, AdminCarts, AdminReviews } from "./AdminFollowUps";

// مفتاح هذا الجهاز للوحة التحكم. التوكن نفسه ما ينحفظ، ينكتب مرة وحدة بس عند تسجيل الجهاز.
const DEVICE_KEY = "satr-admin-device";

const readDevice = () => {
  try {
    return localStorage.getItem(DEVICE_KEY);
  } catch {
    return null;
  }
};
const writeDevice = (value) => {
  try {
    if (value) localStorage.setItem(DEVICE_KEY, value);
    else localStorage.removeItem(DEVICE_KEY);
  } catch {}
};

// النسخة التجريبية (بدون سيرفر): ندخل لوحة التحكم على طول بدون توكن
const DEMO = import.meta.env.VITE_STATIC_PREVIEW === "1";
const DEMO_TOKEN = "demo-device";

export function AdminPage() {
  const [c, r] = useState(() => readDevice() ?? (DEMO ? DEMO_TOKEN : null));
  const [o, f] = useState(false);
  const [g, m] = useState("");
  // إذا الجهاز انلغى من الإعدادات، نرجّعه لشاشة الدخول
  useEffect(() => {
    if (!c) return;
    api("/api/admin/status", { token: c }).catch((h) => {
      if (h instanceof ApiError && h.status === 401) {
        writeDevice(null);
        r(null);
        m(h.message);
      }
    });
  }, [c]);
  const b = async (y) => {
    f(true);
    m("");
    try {
      const { deviceToken } = await api("/api/admin/login", { method: "POST", json: { token: y } });
      writeDevice(deviceToken);
      r(deviceToken);
    } catch (h) {
      m(h instanceof ApiError ? h.message : "ما قدرنا نتحقق من التوكن");
    } finally {
      f(false);
    }
  };
  const bGoogle = async (credential) => {
    f(true);
    m("");
    try {
      const { deviceToken } = await api("/api/admin/google-login", { method: "POST", json: { credential } });
      writeDevice(deviceToken);
      r(deviceToken);
    } catch (h) {
      m(h instanceof ApiError ? h.message : "ما قدرنا ندخلك بحساب Google");
    } finally {
      f(false);
    }
  };
  const S = () => {
    writeDevice(null);
    r(DEMO ? DEMO_TOKEN : null);
  };
  if (c) {
    return <AdminDashboard token={c} onSignOut={S} />;
  } else {
    return <AdminLogin onSubmit={b} onGoogle={bGoogle} busy={o} error={g} />;
  }
}

// تسجيل الدخول بـGoogle (Google Identity Services): من كروم يعرض حسابك الحالي بضغطة، والسيرفر يتحقق من الإيميل
function useGoogleLogin(onGoogle) {
  const [clientId, setClientId] = useState(null);
  const [ready, setReady] = useState(false);
  const box = useRef(null);
  useEffect(() => {
    let alive = true;
    api("/api/admin/google-config")
      .then((c) => alive && setClientId(c?.clientId ?? null))
      .catch(() => {})
      .finally(() => alive && setReady(true));
    return () => {
      alive = false;
    };
  }, []);
  useEffect(() => {
    if (!clientId) return undefined;
    let cancelled = false;
    const start = () => {
      const gsi = window.google?.accounts?.id;
      if (cancelled || !gsi) return;
      gsi.initialize({ client_id: clientId, callback: (r) => r?.credential && onGoogle(r.credential), auto_select: true, use_fedcm_for_prompt: true });
      if (box.current) gsi.renderButton(box.current, { theme: "outline", size: "large", shape: "pill", text: "signin_with", width: 300 });
      gsi.prompt();
    };
    if (window.google?.accounts?.id) start();
    else {
      const el = document.createElement("script");
      el.src = "https://accounts.google.com/gsi/client";
      el.async = true;
      el.onload = start;
      document.head.appendChild(el);
    }
    return () => {
      cancelled = true;
      window.google?.accounts?.id?.cancel?.();
    };
  }, [clientId]);
  return { enabled: Boolean(clientId), ready, box };
}

function AdminLogin({ onSubmit: c, onGoogle, busy: r, error: o }) {
  const [f, g] = useState("");
  const google = useGoogleLogin(onGoogle);
  const m = (b) => {
    b.preventDefault();
    if (f.trim()) {
      c(f.trim());
    }
  };
  const tokenForm = (
    <form className="grid gap-5" onSubmit={m} noValidate>
      <Field id="admin-token" label="التوكن" type="password" autoComplete="current-password" value={f} onChange={(b) => g(b.target.value)} dir="ltr" />
      <button className="btn" disabled={r}>
        {r ? "جاري التحقق…" : "دخول"}
      </button>
    </form>
  );
  // مع تفعيل Google: الزائر العادي يشوف «الصفحة غير موجودة» (والتحقق يشتغل بالخلفية). صفحة الدخول الكاملة تنفتح من #/admin?login=1
  const reveal = /[?&]login=1/.test(window.location.hash);
  if (!google.ready) return null;
  if (google.enabled && !reveal) return <NotFoundPage />;
  return (
    <section className="wrap pt-14 max-w-[460px]">
      <div className="text-center">
        <h1 className="section-title !text-[30px]">لوحة الإدارة</h1>
        <Squiggle />
      </div>
      <div className="panel p-6 sm:p-8 mt-8 grid gap-5">
        {google.enabled && (
          <div className="grid gap-3 justify-items-center">
            <p className="m-0 font-bold text-center">ادخل بحساب Google المسموح</p>
            <div ref={google.box} className="min-h-[44px]" />
          </div>
        )}
        {o && (
          <p role="alert" className="m-0 font-bold text-[#b0354f]">
            {o}
          </p>
        )}
        {google.enabled ? (
          <details className="text-[15px]">
            <summary className="cursor-pointer text-ink-soft">دخول بالتوكن (احتياطي)</summary>
            <div className="mt-4">{tokenForm}</div>
          </details>
        ) : (
          tokenForm
        )}
      </div>
    </section>
  );
}

function AdminDashboard({ token: c, onSignOut: r }) {
  const [o, f] = useState("orders");
  return (
    <section className="wrap pt-8">
      <SecurityAlert token={c} onOpenSecurity={() => f("security")} />
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="m-0 text-[30px] font-extrabold">لوحة الإدارة</h1>
        <button className="btn btn-paper btn-sm" onClick={r}>
          خروج
        </button>
      </div>
      <nav
        className="flex gap-2 mt-6 overflow-x-auto pb-1"
        aria-label="أقسام الإدارة"
      >
        {[
          ["orders", "الطلبات"],
          ["pay", "روابط الدفع"],
          ["stats", "الإحصائيات والمخزون"],
          ["visitors", "الزوار"],
          ["behavior", "سلوك العملاء"],
          ["errors", "الأخطاء"],
          ["usage", "استهلاك البيانات"],
          ["security", "الأمان"],
          ["products", "المنتجات"],
          ["customers", "العملاء والرسائل"],
          ["carts", "السلات المتروكة"],
          ["alerts", "نبّهني إذا توفّر"],
          ["reviews", "التقييمات"],
          ["lists", "قوائم المدارس"],
          ["integrations", "التكاملات"],
          ["settings", "الإعدادات"],
        ].map(([g, m]) => (
          <button
            key={g}
            className="chip"
            aria-pressed={o === g}
            onClick={() => f(g)}
          >
            {m}
          </button>
        ))}
      </nav>
      <div className="mt-6">
        {o === "orders" && (
          <>
            <AdminOverview token={c} />
            <AdminOrders token={c} />
          </>
        )}
        {o === "pay" && <AdminPayRequests token={c} />}
        {o === "stats" && <AdminStats token={c} />}
        {o === "visitors" && <AdminVisitors token={c} />}
        {o === "behavior" && <AdminBehavior token={c} />}
        {o === "errors" && <AdminErrors token={c} />}
        {o === "usage" && <AdminUsage token={c} />}
        {o === "security" && <AdminSecurity token={c} />}
        {o === "products" && <AdminProducts token={c} />}
        {o === "customers" && <AdminCustomers token={c} />}
        {o === "carts" && <AdminCarts token={c} />}
        {o === "alerts" && <AdminAlerts token={c} />}
        {o === "reviews" && <AdminReviews token={c} />}
        {o === "lists" && <AdminSchoolLists token={c} />}
        {o === "integrations" && <AdminIntegrations token={c} />}
        {o === "settings" && <AdminSettings token={c} onSignOut={r} />}
      </div>
    </section>
  );
}
