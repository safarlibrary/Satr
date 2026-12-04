import { useState } from "react";
import { useAdminData } from "./useAdminData";

const GB = 1024 ** 3;
const nf = (v, d = 2) => Number(v).toLocaleString("ar-SA", { maximumFractionDigits: d });
function size(b) {
  if (b >= GB) return `${nf(b / GB)} ق.ب`;
  if (b >= 1024 ** 2) return `${nf(b / 1024 ** 2, 1)} م.ب`;
  return `${nf(b / 1024, 0)} ك.ب`;
}
const read = () => {
  try {
    return Number(localStorage.getItem("satr-usage-limit")) || 4;
  } catch {
    return 4;
  }
};

// عدّاد البيانات: كم استهلك الموقع هذا الشهر مقارنة بالحد (٤ ق.ب افتراضيًا)
export function AdminUsage({ token }) {
  const { data, error } = useAdminData("/api/admin/usage", token);
  const [limit, setLimit] = useState(read);
  if (error) return <p role="alert" className="font-bold text-[#b0354f]">{error}</p>;
  if (!data) return <p className="lead">جاري التحميل…</p>;
  if (data.preview) return <p className="lead">العدّاد يشتغل على السيرفر الحقيقي فقط (النسخة التجريبية ما فيها سيرفر).</p>;
  const cap = limit * GB;
  const pct = Math.min(100, (data.monthOut / cap) * 100);
  const willPass = data.projectedOut > cap;
  const color = pct >= 90 ? "#b0354f" : pct >= 70 ? "var(--color-butter)" : "var(--color-leaf)";
  const max = Math.max(1, ...data.daily.map((d) => d.out));
  const changeLimit = (v) => {
    const x = Math.max(0.1, Number(v) || 4);
    setLimit(x);
    try {
      localStorage.setItem("satr-usage-limit", String(x));
    } catch {}
  };
  return (
    <div className="grid gap-6">
      <section className="panel p-5 grid gap-3" aria-labelledby="usage-h">
        <h2 id="usage-h" className="m-0 text-[20px] font-extrabold">استهلاك البيانات هذا الشهر</h2>
        <p className="m-0 text-[28px] font-extrabold leading-tight">
          {size(data.monthOut)} <span className="text-[16px] text-ink-soft">من {nf(limit, 1)} ق.ب</span>
        </p>
        <div className="h-5 rounded-full border-2 border-ink bg-white overflow-hidden" role="progressbar" aria-valuenow={Math.round(pct)} aria-valuemin={0} aria-valuemax={100}>
          <div className="h-full" style={{ width: `${pct}%`, background: color }} />
        </div>
        <p className={`m-0 font-bold ${willPass ? "text-[#b0354f]" : ""}`}>
          {willPass
            ? `بالمعدل الحالي بتوصل ${size(data.projectedOut)} نهاية الشهر، يعني بتتجاوز ${nf(limit, 1)} ق.ب.`
            : `بالمعدل الحالي بتوصل ${size(data.projectedOut)} نهاية الشهر، يعني ما بتوصل ${nf(limit, 1)} ق.ب.`}
        </p>
        <label className="flex items-center gap-2 font-bold">
          الحد (ق.ب)
          <input type="number" min="0.1" step="0.5" dir="ltr" className="w-24 border-2 border-ink rounded-xl px-2 py-1" value={limit} onChange={(e) => changeLimit(e.target.value)} />
        </label>
        <p className="m-0 text-[14px] text-ink-soft">
          الرقم يحسب اللي يرسله السيرفر قبل الضغط، فغالبًا يطلع أعلى شوي من اللي تحسبه الاستضافة. العدّاد بدأ من {data.since ?? "اليوم"}، وما يحسب اللي قبل تركيبه.
        </p>
      </section>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        {[
          ["الصادر هذا الشهر", size(data.monthOut)],
          ["الوارد هذا الشهر", size(data.monthIn)],
          ["الطلبات للسيرفر", nf(data.monthRequests, 0)],
          ["المتبقي من الشهر", `${nf(data.daysLeft, 0)} يوم`],
          ["قاعدة البيانات", size(data.storage.db)],
          ["الصور المرفوعة", size(data.storage.uploads)],
          ...(data.storage.disk ? [["مساحة القرص الفاضية", size(data.storage.disk.free)]] : []),
        ].map(([l, v]) => (
          <div key={l} className="panel !rounded-[20px] p-4">
            <p className="m-0 text-[14px] font-bold text-ink-soft">{l}</p>
            <p className="m-0 mt-1 text-[22px] font-extrabold leading-tight">{v}</p>
          </div>
        ))}
      </div>

      <section className="panel p-5" aria-labelledby="usage-daily">
        <h2 id="usage-daily" className="m-0 mb-4 text-[18px] font-extrabold">الصادر يوميًا (آخر ٦٠ يوم)</h2>
        {data.daily.length ? (
          <div className="flex items-end gap-[2px] h-32" dir="ltr">
            {data.daily.map((d) => (
              <div key={d.day} title={`${d.day}: ${size(d.out)}`} className="flex-1 min-w-[2px] rounded-t bg-[var(--color-leaf)]" style={{ height: `${Math.max(2, (d.out / max) * 100)}%` }} />
            ))}
          </div>
        ) : (
          <p className="m-0 text-ink-soft">ما فيه بيانات للحين.</p>
        )}
      </section>
    </div>
  );
}
