import { useCallback, useEffect, useRef, useState } from "react";
import { ShieldAlert } from "lucide-react";
import { api } from "../../lib/api";

// نافذة تنبيه أمني تطلع فوق أي تبويب في لوحة التحكم (مو في المتجر).
// تفحص كل دقيقة، ولما ترجع للصفحة. «شفته» يقفلها لهذا الجهاز بس.
const ago = (at) => {
  const m = Math.round((Date.now() - at) / 60000);
  if (m < 1) return "الحين";
  if (m < 60) return `قبل ${m.toLocaleString("ar-SA")} دقيقة`;
  const h = Math.round(m / 60);
  if (h < 24) return `قبل ${h.toLocaleString("ar-SA")} ساعة`;
  return `قبل ${Math.round(h / 24).toLocaleString("ar-SA")} يوم`;
};

export function SecurityAlert({ token, onOpenSecurity }) {
  const [alerts, setAlerts] = useState([]);
  const okRef = useRef(null);

  const load = useCallback(() => {
    if (document.visibilityState === "hidden") return;
    api("/api/admin/security/alerts", { token })
      .then((r) => setAlerts(Array.isArray(r?.alerts) ? r.alerts : []))
      .catch(() => {});
  }, [token]);

  useEffect(() => {
    load();
    const timer = setInterval(load, 60_000);
    document.addEventListener("visibilitychange", load);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", load);
    };
  }, [load]);

  const open = alerts.length > 0;
  useEffect(() => {
    if (!open) return undefined;
    okRef.current?.focus();
    const onKey = (e) => e.key === "Escape" && seen();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  const seen = (then) => {
    const ids = alerts.map((a) => a.id);
    setAlerts([]);
    api("/api/admin/security/alerts/seen", { method: "POST", json: { ids }, token }).catch(() => {});
    then?.();
  };

  if (!open) return null;
  const danger = alerts.some((a) => a.kind !== "admin_login_ok");
  return (
    <div className="fixed inset-0 z-[90] grid place-items-center bg-ink/50 p-4" data-noreport>
      <div role="alertdialog" aria-modal="true" aria-labelledby="sec-alert-title" className="panel w-full max-w-[520px] max-h-[85vh] overflow-y-auto p-5 sm:p-6 grid gap-4">
        <h2 id="sec-alert-title" className="m-0 text-[22px] font-extrabold flex items-center gap-2">
          <ShieldAlert size={26} className={danger ? "text-[#b0354f]" : "text-leaf"} aria-hidden="true" />
          {danger ? "تنبيه أمني" : "دخول جديد للوحة التحكم"}
        </h2>
        <ul className="m-0 p-0 list-none grid gap-3">
          {alerts.map((a) => (
            <li key={a.id} className="rounded-2xl border-2 border-ink bg-card p-3 grid gap-1">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <b>{a.title}</b>
                <span className="text-[13px] text-ink-soft">{ago(a.at)}</span>
              </div>
              <p className="m-0 text-[14px] whitespace-pre-line leading-relaxed">{a.body}</p>
            </li>
          ))}
        </ul>
        <div className="flex flex-wrap gap-2">
          <button ref={okRef} type="button" className="btn btn-sm" onClick={() => seen()}>
            شفته
          </button>
          <button type="button" className="btn btn-sm btn-paper" onClick={() => seen(onOpenSecurity)}>
            افتح قسم الأمان
          </button>
        </div>
      </div>
    </div>
  );
}
