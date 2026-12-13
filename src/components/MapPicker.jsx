import { useEffect, useRef, useState } from "react";
import { LocateFixed } from "lucide-react";
import { api } from "../lib/api";
import { translate as t } from "../lib/i18n";

// خريطة تحديد الموقع في صفحة إتمام الطلب (OpenStreetMap).
// العميل يضغط على الخريطة أو يسحب الدبوس، ونعبّي الحي والشارع تلقائيًا.
const RIYADH = { lat: 24.7136, lng: 46.6753 };

const pinIcon = (L) =>
  L.divIcon({
    className: "",
    iconSize: [36, 46],
    iconAnchor: [18, 44],
    html: `<svg viewBox="0 0 36 46" width="36" height="46"><path d="M18 44C18 44 4 28 4 17a14 14 0 0 1 28 0c0 11-14 27-14 27z" fill="#f198aa" stroke="#3b3242" stroke-width="2.5"/><circle cx="18" cy="17" r="5.5" fill="#fffdf8" stroke="#3b3242" stroke-width="2.5"/></svg>`,
  });

export function MapPicker({ city, value, onPick }) {
  const box = useRef(null);
  const map = useRef(null);
  const marker = useRef(null);
  const Lref = useRef(null);
  const [status, setStatus] = useState("");
  const [mapError, setMapError] = useState(false);
  const pickRef = useRef(onPick);
  pickRef.current = onPick;

  const place = async (lat, lng) => {
    const L = Lref.current;
    if (map.current && L && !marker.current) {
      marker.current = L.marker([lat, lng], { draggable: true, icon: pinIcon(L) }).addTo(map.current);
      marker.current.on("dragend", () => {
        const p = marker.current.getLatLng();
        place(p.lat, p.lng);
      });
    } else if (marker.current) marker.current.setLatLng([lat, lng]);
    setStatus(t("جاري جلب العنوان…"));
    try {
      const address = await api(`/api/geo/reverse?lat=${lat}&lng=${lng}`);
      pickRef.current({ lat, lng, ...address });
      setStatus(address.street || address.district ? t("تم تعبئة الحي والشارع، عدّلها إذا تحتاج") : t("حدّدنا الموقع، اكتب الحي والشارع"));
    } catch {
      pickRef.current({ lat, lng });
      setStatus(t("حدّدنا الموقع، اكتب الحي والشارع"));
    }
  };

  useEffect(() => {
    let cancelled = false;
    let watchdog;
    Promise.all([import("leaflet"), import("leaflet/dist/leaflet.css")])
      .then(([mod]) => {
        if (cancelled || !box.current || map.current) return;
        const L = mod.default ?? mod;
        Lref.current = L;
        const start = value ?? RIYADH;
        map.current = L.map(box.current, { zoomControl: true, attributionControl: true }).setView([start.lat, start.lng], value ? 16 : 11);
        let loaded = 0;
        let failed = 0;
        const tiles = L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", { maxZoom: 19, attribution: "© OpenStreetMap" }).addTo(map.current);
        tiles.on("tileload", () => {
          loaded += 1;
          setMapError(false);
        });
        tiles.on("tileerror", () => {
          failed += 1;
          if (!loaded && failed >= 3) setMapError(true);
        });
        // لو ما وصلت ولا مربع خريطة بعد ٨ ثواني نعتبرها ما اشتغلت
        watchdog = setTimeout(() => !loaded && setMapError(true), 8000);
        if (value) marker.current = L.marker([value.lat, value.lng], { draggable: true, icon: pinIcon(L) }).addTo(map.current);
        map.current.on("click", (e) => place(e.latlng.lat, e.latlng.lng));
      })
      .catch(() => !cancelled && setMapError(true));
    return () => {
      clearTimeout(watchdog);
      cancelled = true;
      map.current?.remove();
      map.current = null;
      marker.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // لما تتغيّر المدينة ننقل الخريطة لها
  useEffect(() => {
    if (!city || value) return;
    let cancelled = false;
    api(`/api/geo/search?q=${encodeURIComponent(city)}`)
      .then((hit) => {
        if (!cancelled && hit && map.current) map.current.setView([hit.lat, hit.lng], 12);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [city]);

  const locate = () => {
    if (!navigator.geolocation) return setStatus(t("جهازك ما يدعم تحديد الموقع"));
    setStatus(t("جاري تحديد موقعك…"));
    let done = false;
    // لو المتصفح ما رد (مثلًا نافذة الإذن مخفية) ما نخلي الرسالة معلّقة
    const stuck = setTimeout(() => {
      if (!done) setStatus(t("ما وصلنا موقعك. تأكد إن الموقع مسموح للمتصفح، أو اكتب الحي والشارع يدوي."));
    }, 15000);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        done = true;
        clearTimeout(stuck);
        map.current?.setView([pos.coords.latitude, pos.coords.longitude], 17);
        place(pos.coords.latitude, pos.coords.longitude);
      },
      (err) => {
        done = true;
        clearTimeout(stuck);
        setStatus(err?.code === 1 ? t("الموقع غير مسموح للمتصفح. فعّله من إعدادات الموقع، أو اكتب الحي والشارع يدوي.") : t("ما قدرنا نحدد موقعك، اكتب الحي والشارع يدوي."));
      },
      { enableHighAccuracy: false, timeout: 12000, maximumAge: 60000 },
    );
  };

  return (
    <div className="grid gap-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="label !mb-0">{t("حدّد موقعك على الخريطة")}</span>
        <button type="button" className="btn btn-sm btn-paper !min-h-10" onClick={locate}>
          <LocateFixed size={18} aria-hidden="true" />
          {t("موقعي الحالي")}
        </button>
      </div>
      <div
        ref={box}
        className="relative z-0 h-64 sm:h-72 rounded-[18px] border-2 border-ink overflow-hidden bg-mint-soft"
        role="application"
        aria-label={t("خريطة لتحديد موقع التوصيل")}
      />
      {mapError && (
        <p role="alert" className="m-0 text-[14px] font-bold text-[#b0354f]">
          {t("الخريطة ما حمّلت (قد يكون النت ضعيف). تقدر تكمّل بدونها: اكتب الحي والشارع، أو حدّث الصفحة وجرّب.")}
        </p>
      )}
      <p className="m-0 text-[14px] text-ink-soft" aria-live="polite">
        {status || t("اضغط على مكان بيتك في الخريطة، ونعبّي الحي والشارع تلقائيًا.")}
      </p>
    </div>
  );
}
