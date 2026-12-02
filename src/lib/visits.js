// عدّاد الزوار الداخلي: يرسل لسيرفرنا (مو لخدمة خارجية) أن فيه زيارة، بدون أي بيانات شخصية.
// رقم عشوائي يتحفظ في المتصفح يميّز الزائر المتكرر، ومصدر الزيارة (إنستقرام، جوجل…) يتسجل أول صفحة في الجلسة.
const VID_KEY = "satr-vid";
const SESSION_KEY = "satr-session";

function safe(fn, fallback = null) {
  try {
    return fn();
  } catch {
    return fallback;
  }
}

const isAdminDevice = () => safe(() => Boolean(localStorage.getItem("satr-admin-device")), false);

export function recordVisit(path) {
  if (typeof window === "undefined" || import.meta.env.VITE_STATIC_PREVIEW === "1") return;
  if (!path || path.startsWith("/admin") || isAdminDevice()) return;
  let vid = safe(() => localStorage.getItem(VID_KEY));
  const isNew = !vid;
  if (!vid) {
    vid = (crypto?.randomUUID?.() ?? `${Date.now()}${Math.random().toString(36).slice(2)}`).replace(/-/g, "");
    safe(() => localStorage.setItem(VID_KEY, vid));
  }
  const entry = !safe(() => sessionStorage.getItem(SESSION_KEY));
  safe(() => sessionStorage.setItem(SESSION_KEY, "1"));
  const body = { vid, path, entry, isNew };
  if (entry) {
    // نقرأ المصدر من ?utm_source=… أو من الصفحة اللي جا منها
    const query = new URLSearchParams(location.search + (location.hash.includes("?") ? `&${location.hash.split("?")[1]}` : ""));
    body.ref = document.referrer || "";
    body.utmSource = query.get("utm_source") || query.get("src") || "";
    body.utmCampaign = query.get("utm_campaign") || query.get("campaign") || "";
  }
  fetch("/api/track", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body), keepalive: true }).catch(() => {});
}
