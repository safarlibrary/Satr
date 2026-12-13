import { useAdminData } from "./useAdminData";

const when = (t) => new Date(t).toLocaleString("ar-SA", { dateStyle: "short", timeStyle: "short" });

// مراقب الأمان: محاولات دخول فاشلة، فحص مسارات، ضغط طلبات (آخر ٧ أيام). ينبّهك تيليجرام/الإيميل عند التكرار.
export function AdminSecurity({ token }) {
  const { data, error } = useAdminData("/api/admin/security?days=7", token);
  if (error) return <p role="alert" className="font-bold text-[#b0354f]">{error}</p>;
  if (!data) return <p className="lead">جاري التحميل…</p>;
  if (data.preview) return <p className="lead">المراقب يشتغل على السيرفر الحقيقي فقط (النسخة التجريبية ما فيها سيرفر).</p>;
  const name = (k) => data.kinds[k] ?? k;
  const bad = data.byKind.filter((k) => k.kind !== "admin_login_ok").reduce((s, k) => s + k.n, 0);
  return (
    <div className="grid gap-6">
      <section className="panel p-5 grid gap-3" aria-labelledby="sec-h">
        <h2 id="sec-h" className="m-0 text-[22px]">الأمان: آخر {data.days} أيام</h2>
        <p className="m-0 font-bold">{bad ? `سُجّلت ${bad} محاولة مشبوهة.` : "ما سُجّلت أي محاولة مشبوهة."}</p>
        <p className="lead m-0">
          كل محاولة تنحفظ ٣٠ يوم. عند تكرار نفس النوع من نفس الـIP توصلك رسالة تيليجرام أو إيميل (مرة بالساعة كحد أقصى)، وأي دخول ناجح للوحة ينبّهك فورًا. ما فيه حظر آلي عشان ما يتأثر عملاء يشتركون بنفس الـIP.
        </p>
        {data.byKind.length > 0 && (
          <ul className="m-0 p-0 list-none grid gap-1.5">
            {data.byKind.map((k) => (
              <li key={k.kind} className="flex justify-between gap-3 font-bold">
                <span>{name(k.kind)}</span>
                <span>{k.n} مرة · {k.ips} IP</span>
              </li>
            ))}
          </ul>
        )}
      </section>
      {data.topIps.length > 0 && (
        <section className="panel p-5 grid gap-3" aria-labelledby="sec-ips">
          <h2 id="sec-ips" className="m-0 text-[20px]">أكثر العناوين نشاطًا مشبوهًا</h2>
          <ul className="m-0 p-0 list-none grid gap-2">
            {data.topIps.map((r) => (
              <li key={r.ip} className="grid gap-0.5">
                <b dir="ltr" className="text-start">{r.ip} — {r.n}</b>
                <span className="text-[14px]">{r.kinds.split(",").map(name).join("، ")} · آخرها {when(r.last)}</span>
              </li>
            ))}
          </ul>
        </section>
      )}
      <section className="panel p-5 grid gap-3" aria-labelledby="sec-log">
        <h2 id="sec-log" className="m-0 text-[20px]">آخر الأحداث</h2>
        {data.recent.length === 0 ? (
          <p className="lead m-0">ما فيه أحداث.</p>
        ) : (
          <ul className="m-0 p-0 list-none grid gap-2">
            {data.recent.map((e, i) => (
              <li key={i} className="grid gap-0.5 border-b border-ink/15 pb-2">
                <b>{name(e.kind)}</b>
                <span dir="ltr" className="text-start text-[13px]">{when(e.at)} · {e.ip}{e.detail ? ` · ${e.detail}` : ""}</span>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
