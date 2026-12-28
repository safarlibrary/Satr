import { useEffect, useRef, useState } from "react";
import { api } from "../../lib/api";
import { isToolsPath } from "../../lib/router";
import { useAdminData } from "./useAdminData";

const n = (v) => Number(v ?? 0).toLocaleString("ar-SA");
const pct = (a, b) => (b ? `${Math.round((a / b) * 100).toLocaleString("ar-SA")}٪` : "—");
const PAGE_NAMES = { "/": "الرئيسية", "/shop": "المتجر", "/checkout": "إتمام الطلب", "/school-list": "قائمة المدرسة", "/track": "تتبع الطلب", "/account": "حسابي", "/print": "الطباعة", "/tools": "أدوات الطالب" };
let NAMES = {};
export const pageName = (p) => PAGE_NAMES[p] ?? (p.startsWith("/product/") ? `منتج: ${NAMES[decodeURIComponent(p.slice(9))] ?? decodeURIComponent(p.slice(9))}` : p);

// ألوان الحرارة: أزرق (قليل) ← أخضر ← أصفر ← أحمر (كثير)
const RAMP = [
  [0, [59, 130, 246]],
  [0.35, [34, 197, 94]],
  [0.65, [250, 204, 21]],
  [1, [239, 68, 68]],
];
function rampColor(t) {
  for (let i = 1; i < RAMP.length; i++) {
    if (t <= RAMP[i][0]) {
      const [a, ca] = RAMP[i - 1];
      const [b, cb] = RAMP[i];
      const k = (t - a) / (b - a);
      return ca.map((v, j) => Math.round(v + (cb[j] - v) * k));
    }
  }
  return RAMP.at(-1)[1];
}

function drawHeat(canvas, points, W, H) {
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext("2d");
  ctx.clearRect(0, 0, W, H);
  if (!points.length) return;
  const r = W < 600 ? 26 : 34;
  const alpha = Math.min(0.5, Math.max(0.06, 6 / points.length));
  for (const p of points) {
    const x = p.x * W;
    const y = p.y * H;
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, `rgba(0,0,0,${alpha})`);
    g.addColorStop(1, "rgba(0,0,0,0)");
    ctx.fillStyle = g;
    ctx.fillRect(x - r, y - r, r * 2, r * 2);
  }
  const img = ctx.getImageData(0, 0, W, H);
  const d = img.data;
  let max = 0;
  for (let i = 3; i < d.length; i += 4) if (d[i] > max) max = d[i];
  for (let i = 0; i < d.length; i += 4) {
    const a = d[i + 3];
    if (!a) continue;
    const t = a / max;
    const [cr, cg, cb] = rampColor(t);
    d[i] = cr;
    d[i + 1] = cg;
    d[i + 2] = cb;
    d[i + 3] = Math.round(70 + t * 150);
  }
  ctx.putImageData(img, 0, 0);
}

// الصفحة الحقيقية داخل إطار، وفوقها الحرارة
function Heatmap({ token, days, path, device }) {
  const { data } = useAdminData(`/api/admin/heatmap?days=${days}&path=${encodeURIComponent(path)}&device=${device}`, token);
  const frame = useRef(null);
  const canvas = useRef(null);
  const box = useRef(null);
  const [size, setSize] = useState(null);
  const [boxW, setBoxW] = useState(390);
  const W = device === "desktop" ? 1280 : 390;
  const src = isToolsPath(path) ? path : `/#${path}`;

  useEffect(() => {
    const ro = new ResizeObserver(([e]) => setBoxW(e.contentRect.width));
    ro.observe(box.current);
    return () => ro.disconnect();
  }, []);

  useEffect(() => setSize(null), [src, W]);

  const measure = () => {
    // ننتظر الصور والخطوط شوي، بعدين نقيس طول الصفحة
    setTimeout(() => {
      try {
        const doc = frame.current.contentDocument.documentElement;
        setSize({ w: W, h: Math.min(9000, doc.scrollHeight) });
      } catch {
        setSize({ w: W, h: 2400 });
      }
    }, 2500);
  };

  useEffect(() => {
    if (size && data) drawHeat(canvas.current, data.points, size.w, size.h);
  }, [size, data]);

  const scale = Math.min(1, boxW / W);
  const h = size?.h ?? 1600;
  const hits = data?.points.length ?? 0;
  const dead = data?.points.filter((p) => !p.hit).length ?? 0;
  return (
    <div className="grid gap-3">
      <p className="m-0 text-[14px] text-ink-soft">
        {data ? `${n(hits)} نقرة${dead ? `، منها ${n(dead)} على شي مو زر` : ""}.` : "جاري التحميل…"} الأحمر = أكثر مكان ينضغط.
      </p>
      <div ref={box} className="w-full">
        <div className="relative mx-auto overflow-hidden rounded-[14px] border-2 border-ink bg-white" style={{ width: W * scale, height: h * scale }}>
          <div className="absolute top-0 right-0 origin-top-right" style={{ width: W, height: h, transform: `scale(${scale})` }}>
            <iframe ref={frame} key={src + W} src={src} title={`معاينة ${pageName(path)}`} onLoad={measure} scrolling="no" tabIndex={-1} className="absolute inset-0 border-0 pointer-events-none" style={{ width: W, height: h }} />
            <canvas ref={canvas} className="absolute inset-0 pointer-events-none" style={{ width: W, height: h }} />
          </div>
          {!size && <div className="absolute inset-0 grid place-items-center bg-white/70 font-bold">جاري تجهيز الصفحة…</div>}
        </div>
      </div>
    </div>
  );
}

const PROBLEM = {
  stuck: { name: "ضغطوه وما صار شي", tint: "!bg-butter", hint: "الزر ما استجاب خلال ثانية ونص. غالبًا خلل أو بطء." },
  rage: { name: "ضغطوه كذا مرة ورا بعض", tint: "!bg-pink", hint: "ضغط متكرر بعصبية وما صار شي. هذا أوضح علامة على خلل." },
  error: { name: "خطأ في الصفحة", tint: "!bg-pink", hint: "خطأ برمجي ظهر عند العميل. أرسل النص للمطوّر." },
  fail: { name: "طلب للسيرفر فشل", tint: "!bg-lilac", hint: "السيرفر ما رد أو رد بخطأ من عنده." },
};
// العدد بالعربي: ١ و٢ لهم كلمة، ومن ٣ لـ ١٠ جمع، وفوقها مفرد
export const count = (v, one, two, few, many) => (v === 1 ? one : v === 2 ? two : `${n(v)} ${v <= 10 ? few : many}`);
export const ago = (iso) => {
  const m = Math.max(1, Math.round((Date.now() - new Date(iso).getTime()) / 60000));
  if (m < 60) return `قبل ${count(m, "دقيقة", "دقيقتين", "دقائق", "دقيقة")}`;
  const h = Math.round(m / 60);
  if (m < 1440) return `قبل ${count(h, "ساعة", "ساعتين", "ساعات", "ساعة")}`;
  return `قبل ${count(Math.round(m / 1440), "يوم", "يومين", "أيام", "يوم")}`;
};

// المشاكل اللي واجهها العملاء: نرتّبها بعدد الناس
export function Problems({ list, token, onSolved }) {
  const [busy, setBusy] = useState("");
  const [err, setErr] = useState("");
  const solve = async (p) => {
    const key = p.kind + p.path + p.label;
    setBusy(key);
    setErr("");
    try {
      await api("/api/admin/behavior/solve", { method: "POST", json: { kind: p.kind, path: p.path, label: p.label }, token });
      onSolved();
    } catch (e) {
      setErr(e instanceof Error ? e.message : "صار خطأ");
    } finally {
      setBusy("");
    }
  };
  return (
    <section className="panel !rounded-[22px] p-4 sm:p-5 grid gap-4 min-w-0 [&>*]:min-w-0" aria-labelledby="b-problems">
      <div>
        <h2 id="b-problems" className="m-0 text-[22px] font-extrabold">مشاكل في صفحات الموقع</h2>
        <p className="m-0 text-[14px] text-ink-soft">زر ضغطوه وما فتح، ضغط متكرر، أخطاء في الصفحة، أو اتصال فشل. إذا واجه نفس المشكلة ٣ أشخاص في يوم يوصلك تنبيه (تيليجرام أو الإيميل لو مفعّلين). لما تنحل اضغط «تم الحل» وتختفي، وما ترجع إلا لو صارت من جديد.</p>
        {err && <p role="alert" className="m-0 font-bold text-[#b0354f]">{err}</p>}
      </div>
      {list.length === 0 ? (
        <p className="m-0 font-bold text-leaf">ما فيه مشاكل مسجّلة في الفترة هذي.</p>
      ) : (
        <ul className="list-none p-0 m-0 grid gap-2.5">
          {list.map((p) => {
            const k = PROBLEM[p.kind] ?? { name: p.kind, tint: "" };
            return (
              <li key={p.kind + p.path + p.label} className="rounded-[16px] border-2 border-ink bg-card p-3 grid gap-1.5">
                <div className="flex flex-wrap items-center gap-2">
                  <span className={`tag !text-[12px] !py-0.5 ${k.tint}`}>{k.name}</span>
                  <span className="text-[13px] text-ink-soft">في {pageName(p.path)}</span>
                </div>
                {p.label && (
                  <b className="break-words" dir="auto">
                    {p.kind === "stuck" || p.kind === "rage" ? `«${p.label}»` : p.label}
                  </b>
                )}
                <p className="m-0 text-[14px] text-ink-soft">
                  {count(p.visitors, "شخص واحد", "شخصين", "أشخاص", "شخص")}، {count(p.n, "مرة وحدة", "مرتين", "مرات", "مرة")}، {p.mobile >= p.n / 2 ? "أغلبها من الجوال" : "أغلبها من الكمبيوتر"}، آخر مرة {ago(p.last)}
                </p>
                {k.hint && <p className="m-0 text-[13px] text-ink-soft">{k.hint}</p>}
                <button type="button" className="btn btn-sm btn-paper justify-self-start" disabled={busy === p.kind + p.path + p.label} onClick={() => solve(p)}>
                  تم الحل، أخفِها
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}

// أدوات الطالب المجانية: مين فتح الأداة، مين بدأ يستخدمها، ومين كمّل لين نزّل الناتج
function Tools({ list }) {
  return (
    <section className="panel !rounded-[22px] p-4 sm:p-5 grid gap-4 min-w-0 [&>*]:min-w-0" aria-labelledby="b-tools">
      <div>
        <h2 id="b-tools" className="m-0 text-[22px] font-extrabold">الأدوات المجانية: مين كمّل</h2>
        <p className="m-0 text-[14px] text-ink-soft">«فتحوها» = دخلوا صفحة الأداة. «بدؤوا» = اختاروا ملف أو كتبوا فيها. «كمّلوا» = نزّلوا الناتج (في عدّاد الكلمات: عدّوا نص). السيرة بقالب ATS تنحسب لما تنفتح نافذة الطباعة، وما نقدر نعرف إذا حفظوها فعلًا. اللي فتح وما بدأ غالبًا شاف وطلع (أو روبوت).</p>
      </div>
      {list.length === 0 ? (
        <p className="m-0 text-ink-soft">ما فيه بيانات للفترة هذي لسه. البدء والإكمال ينحسبون من اليوم.</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-[15px] border-collapse">
            <thead>
              <tr className="text-right text-[13px] text-ink-soft">
                <th className="py-2 pl-3 font-bold">الأداة</th>
                <th className="py-2 px-2 font-bold whitespace-nowrap">فتحوها</th>
                <th className="py-2 px-2 font-bold whitespace-nowrap">بدؤوا</th>
                <th className="py-2 px-2 font-bold whitespace-nowrap">كمّلوا</th>
                <th className="py-2 px-2 font-bold whitespace-nowrap">النسبة</th>
              </tr>
            </thead>
            <tbody>
              {list.map((r) => (
                <tr key={r.path} className="border-t-2 border-ink/10 align-top">
                  <td className="py-2.5 pl-3 min-w-[130px]">
                    <b className="block">{r.name}</b>
                    {(r.desktop > 0 || r.downloads > r.done) && (
                      <span className="block text-[12px] text-ink-soft">
                        {[r.desktop > 0 && `من الكمبيوتر: فتح ${n(r.desktop)}، كمّل ${n(r.doneDesktop)}`, r.downloads > r.done && `${n(r.downloads)} تنزيل`].filter(Boolean).join(" · ")}
                      </span>
                    )}
                  </td>
                  <td className="py-2.5 px-2 tabular-nums">{n(r.visitors)}</td>
                  <td className="py-2.5 px-2 tabular-nums">{n(r.started)}</td>
                  <td className="py-2.5 px-2 tabular-nums font-bold">{n(r.done)}</td>
                  <td className="py-2.5 px-2 tabular-nums">{pct(r.done, Math.max(r.visitors, r.started))}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

// سلوك العملاء: وش اختاروا، ووين ضغطوا، ووين تعطّلوا
export function AdminBehavior({ token }) {
  const [days, setDays] = useState(30);
  const [page, setPage] = useState(null);
  const [device, setDevice] = useState("mobile");
  const { data, error } = useAdminData(`/api/admin/behavior?days=${days}`, token);
  if (error) return <p role="alert" className="font-bold text-[#b0354f]">{error}</p>;
  if (!data) return <p className="lead">جاري التحميل…</p>;
  NAMES = data.names ?? {};
  const pages = data.pages.length ? data.pages : [{ path: "/", n: 0, mobile: 0 }];
  const current = page ?? pages[0].path;
  const maxClick = Math.max(1, ...data.clicks.map((c) => c.n));
  // منتج يشوفونه كثير وما يضيفونه: يستاهل نظرة (السعر؟ الصور؟)
  const watch = data.products.filter((p) => p.views >= 10 && p.adds / p.views < 0.05).slice(0, 3);

  return (
    <div className="grid gap-8 min-w-0 [&>*]:min-w-0">
      <div className="flex flex-wrap gap-2" role="group" aria-label="الفترة">
        {[
          [7, "آخر ٧ أيام"],
          [30, "آخر ٣٠ يوم"],
          [90, "آخر ٣ شهور"],
        ].map(([d, label]) => (
          <button key={d} className="chip" aria-pressed={days === d} onClick={() => setDays(d)}>
            {label}
          </button>
        ))}
      </div>

      <p className="m-0 text-[14px] text-ink-soft">مشاكل الموقع (أزرار ما تستجيب، أخطاء، اتصال فشل) صارت في تبويب «الأخطاء».</p>

      <Tools list={data.tools ?? []} />

      <section className="panel !rounded-[22px] p-4 sm:p-5 grid gap-4 min-w-0 [&>*]:min-w-0" aria-labelledby="b-products">
        <div>
          <h2 id="b-products" className="m-0 text-[22px] font-extrabold">وش اختار العملاء</h2>
          <p className="m-0 text-[14px] text-ink-soft">لكل منتج: كم شخص فتح صفحته، كم واحد أضافه للسلة، وكم قطعة انباعت (بدون الملغية).</p>
        </div>
        {watch.length > 0 && (
          <p className="m-0 rounded-[14px] border-2 border-ink bg-butter px-4 py-2.5 text-[15px]">
            <b>يشوفونه وما يضيفونه:</b> {watch.map((p) => p.name).join("، ")}. يمكن السعر أو الصور أو الوصف.
          </p>
        )}
        {data.products.length === 0 ? (
          <p className="m-0 text-ink-soft">ما فيه بيانات للفترة هذي لسه. النقرات والإضافة للسلة تنحسب من اليوم.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-[15px] border-collapse">
              <thead>
                <tr className="text-right text-[13px] text-ink-soft">
                  <th className="py-2 pl-3 font-bold">المنتج</th>
                  <th className="py-2 px-2 font-bold whitespace-nowrap">فتحوه</th>
                  <th className="py-2 px-2 font-bold whitespace-nowrap">للسلة</th>
                  <th className="py-2 px-2 font-bold whitespace-nowrap">انباع</th>
                  <th className="py-2 px-2 font-bold whitespace-nowrap">نسبة السلة</th>
                </tr>
              </thead>
              <tbody>
                {data.products.slice(0, 30).map((p) => (
                  <tr key={p.id} className="border-t-2 border-ink/10 align-top">
                    <td className="py-2.5 pl-3 min-w-[160px]">
                      <b className="block">{p.name}</b>
                      {p.colors.length > 0 && (
                        <span className="flex flex-wrap gap-1 mt-1">
                          {p.colors.slice(0, 6).map((c) => (
                            <span key={c.color} className="tag !text-[12px] !py-0.5">
                              {c.color}: {n(c.sold)} انباع · {n(c.added)} للسلة
                            </span>
                          ))}
                        </span>
                      )}
                    </td>
                    <td className="py-2.5 px-2 tabular-nums">{n(p.views)}</td>
                    <td className="py-2.5 px-2 tabular-nums">{n(p.adds)}</td>
                    <td className="py-2.5 px-2 tabular-nums font-bold">{n(p.sold)}</td>
                    <td className="py-2.5 px-2 tabular-nums">{pct(p.adds, p.views)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section className="panel !rounded-[22px] p-4 sm:p-5 grid gap-4 min-w-0 [&>*]:min-w-0" aria-labelledby="b-clicks">
        <h2 id="b-clicks" className="m-0 text-[22px] font-extrabold">أكثر الأزرار اللي ضغطوها</h2>
        {data.clicks.length === 0 ? (
          <p className="m-0 text-ink-soft">ما فيه نقرات مسجّلة للفترة هذي لسه.</p>
        ) : (
          <ul className="list-none p-0 m-0 grid gap-2.5">
            {data.clicks.map((c) => (
              <li key={c.label + c.path} className="grid gap-1">
                <div className="flex justify-between gap-3 text-[15px]">
                  <span className="min-w-0 break-words">
                    <b>{c.label}</b> <span className="text-ink-soft text-[13px]">في {pageName(c.path)}</span>
                  </span>
                  <b className="shrink-0 tabular-nums">{n(c.n)}</b>
                </div>
                <div className="h-2.5 rounded-full bg-ink/10 overflow-hidden">
                  <div className="h-full rounded-full bg-leaf/80" style={{ width: `${(c.n / maxClick) * 100}%` }} />
                </div>
              </li>
            ))}
          </ul>
        )}
        {data.dead.length > 0 && (
          <p className="m-0 text-[14px] text-ink-soft">
            نقرات على أشياء مو أزرار (يمكن الناس يظنونها رابط): {data.dead.map((d) => `${pageName(d.path)} (${n(d.n)})`).join("، ")}.
          </p>
        )}
      </section>

      <section className="panel !rounded-[22px] p-4 sm:p-5 grid gap-4 min-w-0 [&>*]:min-w-0" aria-labelledby="b-heat">
        <div>
          <h2 id="b-heat" className="m-0 text-[22px] font-extrabold">خريطة النقرات</h2>
          <p className="m-0 text-[14px] text-ink-soft">الصفحة الحقيقية وفوقها أماكن النقر. المكان تقريبي لأن طول الصفحة يختلف شوي بين الأجهزة.</p>
        </div>
        <div className="flex flex-wrap gap-3 items-end">
          <label className="grid gap-1 font-bold text-[15px] min-w-0 max-w-full">
            الصفحة
            <select className="field !py-2 max-w-full" value={current} onChange={(e) => setPage(e.target.value)}>
              {pages.map((p) => (
                <option key={p.path} value={p.path}>
                  {pageName(p.path)} ({n(p.n)})
                </option>
              ))}
            </select>
          </label>
          <div className="flex gap-2" role="group" aria-label="الجهاز">
            <button className="chip" aria-pressed={device === "mobile"} onClick={() => setDevice("mobile")}>جوال</button>
            <button className="chip" aria-pressed={device === "desktop"} onClick={() => setDevice("desktop")}>كمبيوتر</button>
          </div>
        </div>
        <Heatmap token={token} days={days} path={current} device={device} />
      </section>
    </div>
  );
}
