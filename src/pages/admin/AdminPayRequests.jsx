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
  const text = `هلا ${r.name || ""}! طلبك «${r.title}» جاهز، والمبلغ ${formatPrice(r.total ?? r.amount)}.\nادفع من هنا:\n${r.link}`.trim();
  return `https://wa.me/${phone}?text=${encodeURIComponent(text)}`;
};

// روابط الدفع: تحدد المبلغ لعميل برقم جواله وترسل له الرابط على الواتساب، وهو يدفع بميسّر أو بعد الاستلام
export function AdminPayRequests({ token }) {
  const [version, setVersion] = useState(0);
  const { data, error } = useAdminData("/api/admin/pay-requests", token, version);
  const { data: settings } = useAdminData("/api/admin/settings", token, 0);
  const EMPTY = { phone: "", name: "", note: "", allowAfter: true, addDelivery: true, items: [{ name: "", qty: "1", price: "" }] };
  const [form, setForm] = useState(EMPTY);
  const [msg, setMsg] = useState({ ok: true, text: "" });
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(null);
  const reload = () => setVersion((v) => v + 1);

  if (error) return <p role="alert" className="font-bold text-[#b0354f]">{error}</p>;
  if (!data) return <p className="lead">جاري التحميل…</p>;

  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }));
  const setItem = (i, k) => (e) => setForm((f) => ({ ...f, items: f.items.map((it, j) => (j === i ? { ...it, [k]: e.target.value } : it)) }));
  const addItem = () => setForm((f) => ({ ...f, items: [...f.items, { name: "", qty: "1", price: "" }] }));
  const removeItem = (i) => setForm((f) => ({ ...f, items: f.items.length > 1 ? f.items.filter((_, j) => j !== i) : f.items }));
  const sum = form.items.reduce((t, it) => t + (Number(it.qty) || 0) * (Number(it.price) || 0), 0);
  const fee = Number(settings?.shippingFee ?? 25);
  const freeMin = Number(settings?.freeShippingMin ?? 150);
  const delivery = form.addDelivery && sum > 0 && sum < freeMin ? fee : 0;
  const create = async (e) => {
    e.preventDefault();
    setBusy(true);
    setMsg({ ok: true, text: "" });
    try {
      const r = await api("/api/admin/pay-requests", { method: "POST", json: form, token });
      setForm(EMPTY);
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
        <fieldset className="sm:col-span-2 border-0 p-0 m-0 grid gap-3">
          <legend className="font-extrabold mb-1">بنود الفاتورة</legend>
          {form.items.map((it, i) => (
            <div key={i} className="grid grid-cols-[1fr_72px_96px_auto] gap-2 items-end">
              <div>
                <label className="label" htmlFor={`pr-item-${i}`}>{i === 0 ? "الخدمة" : ""}</label>
                <input id={`pr-item-${i}`} className="field" placeholder="مثلًا: تصوير ملون A4" value={it.name} onChange={setItem(i, "name")} />
              </div>
              <div>
                <label className="label" htmlFor={`pr-qty-${i}`}>{i === 0 ? "العدد" : ""}</label>
                <input id={`pr-qty-${i}`} className="field" dir="ltr" inputMode="numeric" value={it.qty} onChange={setItem(i, "qty")} aria-label="العدد" />
              </div>
              <div>
                <label className="label" htmlFor={`pr-price-${i}`}>{i === 0 ? "سعر الوحدة" : ""}</label>
                <input id={`pr-price-${i}`} className="field" dir="ltr" inputMode="decimal" placeholder="1.5" value={it.price} onChange={setItem(i, "price")} aria-label="سعر الوحدة" />
              </div>
              <button type="button" className="btn btn-sm btn-paper" onClick={() => removeItem(i)} disabled={form.items.length < 2} aria-label="احذف البند">
                ✕
              </button>
            </div>
          ))}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <button type="button" className="btn btn-sm btn-paper" onClick={addItem}>
              + أضف بند
            </button>
            <b>المجموع قبل الضريبة: {formatPrice(Math.round((sum + delivery) * 100) / 100)}{delivery > 0 && ` (مع التوصيل ${formatPrice(delivery)})`}</b>
          </div>
        </fieldset>
        <div className="sm:col-span-2">
          <Field id="pr-note" label="ملاحظة للعميل (اختياري)" value={form.note} onChange={set("note")} />
        </div>
        <label className="sm:col-span-2 flex items-center gap-3 font-bold">
          <input type="checkbox" className="w-5 h-5 accent-[var(--color-leaf)]" checked={form.addDelivery} onChange={(e) => setForm((f) => ({ ...f, addDelivery: e.target.checked }))} />
          أضف رسوم التوصيل ({formatPrice(fee)}) للطلب الأقل من {formatPrice(freeMin)}
        </label>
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
            {r.items?.length > 0 && (
              <ul className="list-none p-0 m-0 text-[15px] text-ink-soft grid gap-0.5">
                {r.items.map((it, i) => (
                  <li key={i}>
                    {it.name} × {it.qty} = {formatPrice(it.qty * it.price)}
                  </li>
                ))}
              </ul>
            )}
            {r.delivery && (
              <p className="m-0 text-[15px]">
                📍 {r.delivery.city} · {r.delivery.district} · {r.delivery.address}
                {r.delivery.location && (
                  <>
                    {" "}
                    <a href={`https://maps.google.com/?q=${r.delivery.location.lat},${r.delivery.location.lng}`} target="_blank" rel="noopener noreferrer">
                      الخريطة
                    </a>
                  </>
                )}
              </p>
            )}
            {!r.delivery && r.status !== "paid" && r.status !== "cancelled" && <p className="m-0 text-[14px] text-ink-soft">العميل ما عبّى بيانات التوصيل بعد.</p>}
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
