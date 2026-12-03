import { useState } from "react";
import { Field } from "../../components/Field";
import { api } from "../../lib/api";
import { formatPrice } from "../../lib/format";
import { useAdminData } from "./useAdminData";

const STATUS = { open: "بانتظار الدفع", received: "استلمه العميل", paid: "مدفوع", cancelled: "ملغي" };
const TONE = { open: "var(--color-butter)", received: "var(--color-lilac)", paid: "var(--color-mint)", cancelled: "var(--color-card)" };
const when = (iso) => new Date(iso).toLocaleDateString("ar-SA", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
const waLink = (r) => {
  const phone = String(r.phone).replace(/^05/, "9665");
  const text = `هلا ${r.name || ""}! طلبك «${r.title}» جاهز، والمبلغ ${formatPrice(r.total ?? r.amount)}.\nادفع من هنا (تسجّل برقم جوالك وتشوف طلبك):\n${r.link}`.trim();
  return `https://wa.me/${phone}?text=${encodeURIComponent(text)}`;
};

// روابط الدفع: تحدد المبلغ لعميل برقم جواله وترسل له الرابط على الواتساب، وهو يدفع بميسّر أو بعد الاستلام
export function AdminPayRequests({ token }) {
  const [version, setVersion] = useState(0);
  const { data, error } = useAdminData("/api/admin/pay-requests", token, version);
  const [form, setForm] = useState({ phone: "", name: "", title: "", amount: "", note: "", allowAfter: true });
  const [msg, setMsg] = useState({ ok: true, text: "" });
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(null);
  const reload = () => setVersion((v) => v + 1);

  if (error) return <p role="alert" className="font-bold text-[#b0354f]">{error}</p>;
  if (!data) return <p className="lead">جاري التحميل…</p>;

  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }));
  const create = async (e) => {
    e.preventDefault();
    setBusy(true);
    setMsg({ ok: true, text: "" });
    try {
      const r = await api("/api/admin/pay-requests", { method: "POST", json: form, token });
      setForm({ phone: "", name: "", title: "", amount: "", note: "", allowAfter: true });
      setMsg({ ok: true, text: "انسوّى الرابط ✓ أرسله للعميل من القائمة تحت" });
      window.open(waLink(r), "_blank", "noopener");
      reload();
    } catch (err) {
      setMsg({ ok: false, text: err.message });
    } finally {
      setBusy(false);
    }
  };
  const act = async (path, method = "POST") => {
    try {
      await api(path, { method, token });
      reload();
    } catch (err) {
      setMsg({ ok: false, text: err.message });
    }
  };
  const copy = async (r) => {
    try {
      await navigator.clipboard.writeText(r.link);
      setCopied(r.id);
      setTimeout(() => setCopied(null), 2000);
    } catch {
      window.prompt("انسخ الرابط", r.link);
    }
  };

  return (
    <div className="grid gap-8 max-w-[860px]">
      {!data.onlineAvailable && <p className="panel p-4 m-0 font-bold">الدفع الإلكتروني (ميسّر) غير مفعّل. فعّله من التكاملات عشان العميل يقدر يدفع من الرابط.</p>}
      <form className="panel p-5 sm:p-6 grid gap-4 sm:grid-cols-2" onSubmit={create} noValidate>
        <h2 className="m-0 sm:col-span-2 text-[20px] font-extrabold">رابط دفع جديد</h2>
        <Field id="pr-phone" label="جوال العميل" dir="ltr" inputMode="tel" placeholder="05xxxxxxxx" value={form.phone} onChange={set("phone")} />
        <Field id="pr-name" label="اسم العميل (اختياري)" value={form.name} onChange={set("name")} />
        <div className="sm:col-span-2">
          <Field id="pr-title" label="وصف الطلب" placeholder="طباعة بحث ٤٠ ورقة وتجليد" value={form.title} onChange={set("title")} />
        </div>
        <Field id="pr-amount" label="المبلغ (ر.س)" dir="ltr" inputMode="decimal" placeholder="47.5" value={form.amount} onChange={set("amount")} />
        <Field id="pr-note" label="ملاحظة للعميل (اختياري)" value={form.note} onChange={set("note")} />
        <label className="sm:col-span-2 flex items-center gap-3 font-bold">
          <input type="checkbox" className="w-5 h-5 accent-[var(--color-leaf)]" checked={form.allowAfter} onChange={(e) => setForm((f) => ({ ...f, allowAfter: e.target.checked }))} />
          اسمح بـ«استلام يد بيد والدفع بعد الاستلام» (للرياض فقط، وألغِه لعملاء خارج الرياض)
        </label>
        {msg.text && <p role="alert" className={`m-0 sm:col-span-2 font-bold ${msg.ok ? "text-leaf" : "text-[#b0354f]"}`}>{msg.text}</p>}
        <div className="sm:col-span-2">
          <button className="btn btn-pink" disabled={busy}>
            {busy ? "لحظة…" : "أنشئ الرابط وأرسله بالواتساب"}
          </button>
        </div>
      </form>

      <section className="grid gap-3" aria-labelledby="pr-list">
        <h2 id="pr-list" className="m-0 text-[20px] font-extrabold">
          الروابط ({data.requests.length.toLocaleString("ar-SA")})
        </h2>
        {data.requests.length === 0 && <p className="lead m-0">ما فيه روابط دفع بعد.</p>}
        {data.requests.map((r) => (
          <article key={r.id} className="panel p-4 grid gap-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <b>{r.title}</b>
              <span className="tag !text-[13px]" style={{ background: TONE[r.status] }}>
                {STATUS[r.status]}
                {r.status === "paid" && r.paidVia === "cash" ? " (كاش)" : ""}
              </span>
            </div>
            <p className="m-0 text-[15px] text-ink-soft">
              <span dir="ltr">{r.phone}</span>
              {r.name ? ` · ${r.name}` : ""} · <b className="text-ink">{formatPrice(r.total ?? r.amount)}</b>{r.vat > 0 ? ` (شامل ضريبة ${formatPrice(r.vat)})` : ""} · {when(r.createdAt)}
              {r.mode === "after" && r.status !== "paid" ? " · اختار الدفع بعد الاستلام" : ""}
            </p>
            <div className="flex flex-wrap gap-2">
              {r.status !== "paid" && r.status !== "cancelled" && (
                <>
                  <a className="btn btn-sm" href={waLink(r)} target="_blank" rel="noopener noreferrer">
                    أرسل بالواتساب
                  </a>
                  <button className="btn btn-sm btn-paper" onClick={() => copy(r)}>
                    {copied === r.id ? "انسخ ✓" : "انسخ الرابط"}
                  </button>
                  <button className="btn btn-sm btn-butter" onClick={() => window.confirm("تأكد إنك استلمت المبلغ كاش/تحويل") && act(`/api/admin/pay-requests/${r.id}/paid`)}>
                    استلمت المبلغ (كاش)
                  </button>
                  <button className="btn btn-sm btn-paper" onClick={() => act(`/api/admin/pay-requests/${r.id}/cancel`)}>
                    إلغاء
                  </button>
                </>
              )}
              <button className="btn btn-sm btn-paper !text-[#b0354f]" onClick={() => window.confirm("تحذف هذا السجل؟") && act(`/api/admin/pay-requests/${r.id}`, "DELETE")}>
                حذف
              </button>
            </div>
          </article>
        ))}
      </section>
    </div>
  );
}
