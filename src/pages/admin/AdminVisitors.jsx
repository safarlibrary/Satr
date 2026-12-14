import { useState } from "react";
import { useAdminData } from "./useAdminData";

const n = (v) => Number(v ?? 0).toLocaleString("ar-SA");
const PAGE_NAMES = { "/": "الرئيسية", "/shop": "المتجر", "/checkout": "إتمام الطلب", "/school-list": "قائمة المدرسة", "/track": "تتبع الطلب", "/account": "حسابي", "/returns": "الاسترجاع", "/contact": "تواصل معنا", "/tools": "أدوات الطالب", "/tools/cover": "صانع الغلاف", "/tools/cv": "صانع السيرة", "/tools/report": "تنسيق التقارير", "/tools/pdf": "أدوات PDF" };
const pageName = (p) => PAGE_NAMES[p] ?? (p.startsWith("/product/") ? `منتج: ${decodeURIComponent(p.slice(9))}` : p.startsWith("/order/") ? "صفحة طلب" : p);
const DEVICES = { mobile: "جوال", desktop: "كمبيوتر", tablet: "تابلت" };

function Bars({ rows, label, value, unit }) {
  const max = Math.max(1, ...rows.map((r) => value(r)));
  return (
    <ul className="list-none p-0 m-0 grid gap-2.5">
      {rows.map((r) => (
        <li key={label(r)} className="grid gap-1">
          <div className="flex justify-between gap-3 text-[15px]">
            <span className="min-w-0 break-words">{label(r)}</span>
            <b className="shrink-0 tabular-nums">
              {n(value(r))} {unit}
            </b>
          </div>
          <div className="h-2.5 rounded-full bg-ink/10 overflow-hidden">
            <div className="h-full rounded-full bg-leaf/80" style={{ width: `${(value(r) / max) * 100}%` }} />
          </div>
        </li>
      ))}
    </ul>
  );
}

// الزوار: كم زائر دخل الموقع، ومن وين جاء (إنستقرام، تيك توك، جوجل…)، وأي صفحات يشوفون
export function AdminVisitors({ token }) {
  const [days, setDays] = useState(30);
  const [pick, setPick] = useState(null);
  const { data, error } = useAdminData(`/api/admin/visitors?days=${days}`, token);
  if (error) return <p role="alert" className="font-bold text-[#b0354f]">{error}</p>;
  if (!data) return <p className="lead">جاري التحميل…</p>;
  const s = data.summary;
  const max = Math.max(1, ...data.daily.map((d) => d.visitors));
  const change = data.yesterday ? Math.round(((data.today - data.yesterday) / data.yesterday) * 100) : null;
  const cards = [
    ["الآن في الموقع", n(data.now), "var(--color-mint)", "آخر ٥ دقايق"],
    ["زوار اليوم", n(data.today), "var(--color-butter)", change === null ? "" : `${change >= 0 ? "▲" : "▼"} ${n(Math.abs(change))}٪ عن أمس`],
    ["الزوار", n(s.visitors), "var(--color-pink)", `${n(s.newVisitors)} جدد`],
    ["مشاهدات الصفحات", n(s.views), "var(--color-lilac)", s.sessions ? `${(s.views / s.sessions).toLocaleString("ar-SA", { maximumFractionDigits: 1 })} صفحة لكل زيارة` : ""],
  ];
  const total = data.sources.reduce((a, r) => a + r.sessions, 0);
  const empty = s.views === 0;
  return (
    <div className="grid gap-8">
      <div className="flex flex-wrap gap-2" role="group" aria-label="الفترة">
        {[
          [1, "اليوم"],
          [7, "آخر ٧ أيام"],
          [30, "آخر ٣٠ يوم"],
          [90, "آخر ٣ شهور"],
        ].map(([d, label]) => (
          <button key={d} className="chip" aria-pressed={days === d} onClick={() => setDays(d)}>
            {label}
          </button>
        ))}
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        {cards.map(([label, value, tint, note]) => (
          <div key={label} className="panel !rounded-[20px] p-4" style={{ background: tint }}>
            <p className="m-0 text-[14px] font-bold text-ink-soft">{label}</p>
            <p className="m-0 mt-1 text-[28px] font-extrabold leading-tight tabular-nums">{value}</p>
            {note && <p className="m-0 mt-1 text-[13px] text-ink-soft">{note}</p>}
          </div>
        ))}
      </div>

      {empty && <p className="lead m-0">ما فيه زيارات مسجّلة في هذي الفترة. العدّاد يبدأ يسجّل من أول زيارة بعد التحديث، وزياراتك أنت من الجهاز المسجّل ما تنحسب.</p>}

      <section className="panel p-5" aria-labelledby="vd">
        <h2 id="vd" className="m-0 mb-4 text-[20px] font-extrabold">
          الزوار يوميًا
        </h2>
        {(() => {
          const sel = data.daily.find((d) => d.day === pick) ?? data.daily.at(-1);
          const names = ["الأحد", "الاثنين", "الثلاثاء", "الأربعاء", "الخميس", "الجمعة", "السبت"];
          const dn = (day) => names[new Date(`${day}T12:00:00`).getDay()];
          const label = (day) => (day === data.daily.at(-1)?.day ? "اليوم" : dn(day));
          return (
            <>
              {sel && (
                <p className="m-0 mb-3 text-[16px]" aria-live="polite">
                  <b>{label(sel.day)}</b> <span dir="ltr" className="text-ink-soft">{sel.day}</span>: <b className="tabular-nums">{n(sel.visitors)}</b> زائر · <span className="tabular-nums">{n(sel.views)}</span> مشاهدة
                </p>
              )}
              <div className="flex items-end gap-[2px] h-40" dir="ltr">
                {data.daily.map((d) => (
                  <button
                    key={d.day}
                    type="button"
                    data-nostuck
                    onClick={() => setPick(d.day)}
                    aria-label={`${d.day}: ${n(d.visitors)} زائر`}
                    className="flex-1 min-w-0 h-full flex flex-col justify-end items-center gap-0.5 bg-transparent border-0 p-0 cursor-pointer"
                  >
                    {data.daily.length <= 14 && <span className="text-[11px] font-bold tabular-nums leading-none">{d.visitors || ""}</span>}
                    <div className={`w-full rounded-t-[4px] ${sel?.day === d.day ? "bg-ink" : "bg-leaf/80"}`} style={{ height: `${(d.visitors / max) * 85}%`, minHeight: d.visitors ? 3 : 0 }} />
                  </button>
                ))}
              </div>
              <div className="flex justify-between text-[12px] text-ink-soft mt-1" dir="ltr">
                <span>{data.daily[0]?.day}</span>
                <span>{data.daily.at(-1)?.day}</span>
              </div>
              <ul className="list-none p-0 m-0 mt-4 grid gap-1.5">
                {[...data.daily].slice(-7).reverse().map((d) => (
                  <li key={d.day} className="flex justify-between gap-3 text-[15px] border-t border-ink/10 pt-1.5 first:border-0 first:pt-0">
                    <span>
                      {label(d.day)} <span dir="ltr" className="text-[13px] text-ink-soft">{d.day.slice(5)}</span>
                    </span>
                    <b className="tabular-nums">
                      {n(d.visitors)} زائر <span className="font-normal text-ink-soft">· {n(d.views)} مشاهدة</span>
                    </b>
                  </li>
                ))}
              </ul>
            </>
          );
        })()}
      </section>

      <div className="grid gap-6 lg:grid-cols-2 lg:items-start">
        <section className="panel p-5 grid gap-4" aria-labelledby="vs">
          <h2 id="vs" className="m-0 text-[20px] font-extrabold">
            من وين جاو؟
          </h2>
          {data.sources.length === 0 ? (
            <p className="m-0 text-ink-soft">ما فيه بيانات بعد.</p>
          ) : (
            <Bars rows={data.sources} label={(r) => `${r.source ?? "مباشر"} (${total ? Math.round((r.sessions / total) * 100) : 0}٪)`} value={(r) => r.sessions} unit="زيارة" />
          )}
          {data.referrers.length > 0 && (
            <p className="m-0 text-[14px] text-ink-soft">
              «مواقع أخرى» من: <span dir="ltr">{data.referrers.map((r) => `${r.host} (${r.sessions})`).join(" · ")}</span>
            </p>
          )}
          <p className="m-0 text-[14px] text-ink-soft">«مباشر» = كتب الرابط أو فتحه من تطبيق ما يرسل المصدر. عشان تعرف مصدر إعلان بالضبط، حط في رابطه <b dir="ltr">?utm_source=tiktok&amp;utm_campaign=اسم-الحملة</b>.</p>
        </section>

        <section className="panel p-5 grid gap-4" aria-labelledby="vp">
          <h2 id="vp" className="m-0 text-[20px] font-extrabold">
            أكثر الصفحات زيارة
          </h2>
          {data.pages.length === 0 ? <p className="m-0 text-ink-soft">ما فيه بيانات بعد.</p> : <Bars rows={data.pages} label={(r) => pageName(r.path)} value={(r) => r.views} unit="مشاهدة" />}
        </section>

        <section className="panel p-5 grid gap-4" aria-labelledby="vv">
          <h2 id="vv" className="m-0 text-[20px] font-extrabold">
            الأجهزة
          </h2>
          {data.devices.length === 0 ? <p className="m-0 text-ink-soft">ما فيه بيانات بعد.</p> : <Bars rows={data.devices} label={(r) => DEVICES[r.device] ?? r.device} value={(r) => r.visitors} unit="زائر" />}
        </section>

        {data.campaigns.length > 0 && (
          <section className="panel p-5 grid gap-4" aria-labelledby="vc">
            <h2 id="vc" className="m-0 text-[20px] font-extrabold">
              الحملات
            </h2>
            <Bars rows={data.campaigns} label={(r) => `${r.campaign} · ${r.source}`} value={(r) => r.sessions} unit="زيارة" />
          </section>
        )}
      </div>

      <p className="m-0 text-[14px] text-ink-soft">
        العدّاد داخلي: ما نحفظ عنوان الإنترنت ولا أي بيانات شخصية، بس رقم عشوائي في المتصفح يميّز الزائر المتكرر. الدولة والمدينة غير متاحة (تحتاج خدمة تحديد موقع بالـIP).
      </p>
    </div>
  );
}
