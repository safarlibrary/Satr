import { useState } from "react";
import { api } from "../../lib/api";
import { useAdminData } from "./useAdminData";
import { ago, count, pageName, Problems } from "./AdminBehavior";

const n = (v) => Number(v ?? 0).toLocaleString("ar-SA");
const pct = (a, b) => (b ? `${Math.round((a / b) * 100).toLocaleString("ar-SA")}٪` : "—");
const size = (b) => (b == null ? "—" : b < 1048576 ? `${n(Math.max(1, Math.round(b / 1024)))} ك.ب` : `${Number((b / 1048576).toFixed(1)).toLocaleString("ar-SA")} م.ب`);
const secs = (ms) => (ms == null ? "—" : ms < 1000 ? "أقل من ثانية" : ms < 60000 ? `${n(Math.round(ms / 1000))} ث` : `${n(Math.round(ms / 60000))} د`);
const when = (iso) => new Date(iso).toLocaleString("ar-SA-u-nu-latn", { dateStyle: "short", timeStyle: "short" });
const TYPE = { "application/pdf": "PDF", "image/jpeg": "JPG", "image/png": "PNG", "image/heic": "HEIC", "image/webp": "WebP", "application/vnd.openxmlformats-officedocument.wordprocessingml.document": "Word", "application/msword": "Word قديم", "application/vnd.openxmlformats-officedocument.presentationml.presentation": "PowerPoint" };
const typeName = (t) => (t ? TYPE[t] ?? t.split("/").pop() : null);

// كل تشغيل للأداة: كم بدأ، كم كمّل، كم فشل، وكم تركها بدون نتيجة
function ToolsTable({ list }) {
  return (
    <section className="panel !rounded-[22px] p-4 sm:p-5 grid gap-4 min-w-0 [&>*]:min-w-0" aria-labelledby="e-tools">
      <div>
        <h2 id="e-tools" className="m-0 text-[22px] font-extrabold">الأدوات: كمّل أو فشل أو ترك</h2>
        <p className="m-0 text-[14px] text-ink-soft">«ترك» = اختار ملف أو بدأ وطلع بدون نتيجة وبدون خطأ (غالبًا الأداة محيّرة أو بطيئة). «ما فرق» = الناتج قريب من حجم الأصل أو أكبر.</p>
      </div>
      {list.length === 0 ? (
        <p className="m-0 font-bold text-leaf">ما فيه استخدام مسجّل في الفترة هذي.</p>
      ) : (
        <div className="overflow-x-auto -mx-1">
          <table className="w-full text-[14px] border-separate border-spacing-y-1.5 min-w-[640px]">
            <thead>
              <tr className="text-ink-soft text-start">
                {["الأداة", "بدأ", "كمّل", "فشل", "ترك", "متوسط الوقت", "الحجم قبل ← بعد", "ما فرق"].map((h) => (
                  <th key={h} className="font-bold text-start px-2">{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {list.map((t) => (
                <tr key={t.path} className="bg-card">
                  <td className="px-2 py-2 font-bold rounded-s-[12px] border-y-2 border-s-2 border-ink">{t.name}</td>
                  <td className="px-2 border-y-2 border-ink">{n(t.started)}</td>
                  <td className="px-2 border-y-2 border-ink text-leaf font-bold">{n(t.done)} <span className="text-ink-soft font-normal">({pct(t.done, t.started)})</span></td>
                  <td className={`px-2 border-y-2 border-ink ${t.failed ? "text-[#b0354f] font-bold" : ""}`}>{n(t.failed)}</td>
                  <td className="px-2 border-y-2 border-ink">{n(t.left)}</td>
                  <td className="px-2 border-y-2 border-ink">{secs(t.avgMs)}</td>
                  <td className="px-2 border-y-2 border-ink" dir="ltr">{t.sized ? `${size(t.inTotal / t.sized)} → ${size(t.outTotal / t.sized)}` : "—"}</td>
                  <td className={`px-2 rounded-e-[12px] border-y-2 border-e-2 border-ink ${t.noGain ? "text-[#b0354f] font-bold" : ""}`}>{t.sized ? `${n(t.noGain)} من ${n(t.sized)}` : "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

// الأخطاء: كل رسالة خطأ ظهرت للعميل أو صارت في السيرفر، مجمّعة، ومعها آخر المرات بالتفاصيل
function ErrorList({ title, hint, list, token, onSolved }) {
  const [open, setOpen] = useState("");
  const [busy, setBusy] = useState("");
  const [err, setErr] = useState("");
  const solve = async (e) => {
    const key = e.source + e.path + e.message;
    setBusy(key);
    setErr("");
    try {
      await api("/api/admin/errors/solve", { method: "POST", json: { source: e.source, path: e.path, message: e.message }, token });
      onSolved();
    } catch (x) {
      setErr(x instanceof Error ? x.message : "صار خطأ");
    } finally {
      setBusy("");
    }
  };
  return (
    <section className="panel !rounded-[22px] p-4 sm:p-5 grid gap-4 min-w-0 [&>*]:min-w-0">
      <div>
        <h2 className="m-0 text-[22px] font-extrabold">{title}</h2>
        <p className="m-0 text-[14px] text-ink-soft">{hint}</p>
        {err && <p role="alert" data-noreport className="m-0 font-bold text-[#b0354f]">{err}</p>}
      </div>
      {list.length === 0 ? (
        <p className="m-0 font-bold text-leaf">ما فيه أخطاء مسجّلة في الفترة هذي.</p>
      ) : (
        <ul className="list-none p-0 m-0 grid gap-2.5">
          {list.map((e) => {
            const key = e.source + e.path + e.message;
            const codes = [...new Set(e.samples.map((s) => s.code).filter(Boolean))];
            return (
              <li key={key} className="rounded-[16px] border-2 border-ink bg-card p-3 grid gap-1.5 min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="tag !text-[12px] !py-0.5 !bg-pink">{e.name ?? pageName(e.path)}</span>
                  {e.name && <span className="text-[13px] text-ink-soft" dir="ltr">{e.path}</span>}
                </div>
                <b className="break-words" dir="auto">{e.message}</b>
                {codes.length > 0 && (
                  <code className="block text-[12px] bg-paper rounded-[10px] border-2 border-ink/20 px-2 py-1 break-words" dir="auto">
                    {codes.slice(0, 2).join(" · ")}
                  </code>
                )}
                <p className="m-0 text-[14px] text-ink-soft">
                  {count(e.visitors, "شخص واحد", "شخصين", "أشخاص", "شخص")}، {count(e.n, "مرة وحدة", "مرتين", "مرات", "مرة")}
                  {e.mobile != null && e.n ? `، ${e.mobile >= e.n / 2 ? "أغلبها من الجوال" : "أغلبها من الكمبيوتر"}` : ""}، آخر مرة {ago(e.last)}
                </p>
                <div className="flex flex-wrap gap-2">
                  <button type="button" className="btn btn-sm btn-paper" aria-expanded={open === key} onClick={() => setOpen(open === key ? "" : key)}>
                    {open === key ? "اخفِ التفاصيل" : "التفاصيل"}
                  </button>
                  <button type="button" className="btn btn-sm btn-paper" disabled={busy === key} onClick={() => solve(e)}>
                    تم الحل، أخفِها
                  </button>
                </div>
                {open === key && (
                  <ul className="list-none p-0 m-0 grid gap-1.5 text-[13px]">
                    {e.samples.map((s, i) => (
                      <li key={i} className="rounded-[12px] bg-paper border-2 border-ink/15 px-2.5 py-1.5 grid gap-0.5">
                        <span className="font-bold">{when(s.at)} · {s.browser ?? (s.device === "mobile" ? "جوال" : "كمبيوتر")}</span>
                        <span className="text-ink-soft">
                          {[typeName(s.fileType) && `ملف ${typeName(s.fileType)}`, s.fileSize != null && size(s.fileSize), s.files > 1 && `${n(s.files)} ملفات`, s.pages && `${n(s.pages)} صفحة`].filter(Boolean).join(" · ") || "بدون ملف"}
                        </span>
                        {s.code && <code className="break-words" dir="auto">{s.code}</code>}
                      </li>
                    ))}
                  </ul>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}

// صفحة الأخطاء: أخطاء الأدوات والخدمات، أخطاء السيرفر، ومشاكل صفحات الموقع
export function AdminErrors({ token }) {
  const [days, setDays] = useState(7);
  const [refresh, setRefresh] = useState(0);
  const { data, error } = useAdminData(`/api/admin/errors?days=${days}`, token, refresh);
  if (error) return <p role="alert" className="font-bold text-[#b0354f]">{error}</p>;
  if (!data) return <p className="lead">جاري التحميل…</p>;
  const reload = () => setRefresh((r) => r + 1);
  const toolErrors = data.errors.filter((e) => e.source === "tool");
  const serverErrors = data.errors.filter((e) => e.source === "server");
  return (
    <div className="grid gap-8 min-w-0 [&>*]:min-w-0">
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
      <ErrorList
        title="أخطاء ظهرت للعملاء"
        hint="أي رسالة خطأ طلعت في الأدوات أو الخدمات (ضغط، تحويل، سيرة، توقيع…) أو في المتجر، ومعها الخطأ التقني ونوع الملف وحجمه والجهاز. ما نحفظ الملفات. لو تكرر نفس الخطأ عند ٣ أشخاص في يوم يوصلك تنبيه."
        list={toolErrors}
        token={token}
        onSolved={reload}
      />
      <ToolsTable list={data.tools} />
      <ErrorList title="أخطاء السيرفر" hint="ردود ٥xx من السيرفر وفشل تحويل Word/PowerPoint إلى PDF (مع رسالة LibreOffice)." list={serverErrors} token={token} onSolved={reload} />
      <Problems list={data.problems ?? []} token={token} onSolved={reload} />
    </div>
  );
}
