import { useState } from "react";
import { Stars } from "../../components/Stars";
import { api } from "../../lib/api";
import { formatPrice } from "../../lib/format";
import { useAdminData } from "./useAdminData";

const ago = (iso) => {
  const h = Math.round((Date.now() - Date.parse(iso)) / 3600000);
  return h < 24 ? `قبل ${h.toLocaleString("ar-SA")} ساعة` : `قبل ${Math.round(h / 24).toLocaleString("ar-SA")} يوم`;
};
const wa = (phone, text) => `https://wa.me/966${String(phone).replace(/^0/, "")}?text=${encodeURIComponent(text)}`;

function useAction(token, reload) {
  const [busy, setBusy] = useState(null);
  const [error, setError] = useState("");
  const run = async (key, path, method = "POST", json) => {
    setBusy(key);
    setError("");
    try {
      await api(path, { method, json, token });
      reload();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(null);
    }
  };
  return { busy, error, run };
}

// المرحلة اللي وقف عندها الزائر
const STAGE = { 1: "تركها في السلة", 2: "فتح صفحة الدفع وما كمّل", 3: "كتب بياناته وما كمّل", 4: "وصل للدفع الإلكتروني وما دفع" };

// السلات المتروكة: ناس حطوا منتجات وما كمّلوا الطلب (من ساعة وأكثر)
export function AdminCarts({ token }) {
  const [version, setVersion] = useState(0);
  const { data, error } = useAdminData("/api/admin/carts", token, version);
  const { busy, error: actionError, run } = useAction(token, () => setVersion((v) => v + 1));
  if (error) return <p role="alert" className="font-bold text-[#b0354f]">{error}</p>;
  if (!data) return <p className="lead">جاري التحميل…</p>;
  const withPhone = data.filter((c) => c.phone);
  return (
    <div className="grid gap-4">
      <p className="m-0 text-[15px] text-ink-soft">
        {data.length.toLocaleString("ar-SA")} سلة متروكة · {withPhone.length.toLocaleString("ar-SA")} منها فيها رقم جوال تقدر تذكّره · القيمة{" "}
        {formatPrice(data.reduce((s, c) => s + c.total, 0))}
      </p>
      {actionError && <p role="alert" className="m-0 font-bold text-[#b0354f]">{actionError}</p>}
      {data.length === 0 && <p className="lead m-0">ما فيه سلات متروكة 🎉</p>}
      {data.map((c) => (
        <article key={c.id} className="panel p-4 grid gap-2">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <b>
              {c.name || (c.phone ? "عميل" : "زائر بدون رقم")} <span className="tag !text-[13px] ms-1">{STAGE[c.stage] ?? STAGE[1]}</span>
            </b>
            <span className="text-[14px] text-ink-soft">
              {ago(c.updatedAt)} · <b className="text-ink">{formatPrice(c.total)}</b>
            </span>
          </div>
          {c.phone && (
            <span className="text-[14px] text-ink-soft" dir="ltr">
              {c.phone}
            </span>
          )}
          <ul className="list-none p-0 m-0 text-[15px]">
            {c.items.map((i) => (
              <li key={`${i.id}-${i.color ?? ""}`}>
                {i.name}
                {i.color && ` (${i.color})`} × {i.qty}
              </li>
            ))}
          </ul>
          <div className="flex flex-wrap items-center gap-2">
            {c.phone && (
              <a
                className="btn btn-sm"
                target="_blank"
                rel="noopener noreferrer"
                href={wa(c.phone, `هلا${c.name ? ` ${c.name}` : ""}، شفنا إنك تركت منتجات في سلتك في متجر سفر 🛍️ إذا تحتاج مساعدة نكمّل الطلب معك`)}
                onClick={() => run(c.id, `/api/admin/carts/${c.id}/reminded`)}
              >
                ذكّره بالواتساب
              </a>
            )}
            {c.phone && (
              <button className="btn btn-sm btn-paper" disabled={busy === c.id} onClick={() => run(c.id, `/api/admin/carts/${c.id}/sms`)}>
                رسالة SMS
              </button>
            )}
            <button className="btn btn-sm btn-paper" disabled={busy === c.id} onClick={() => run(c.id, `/api/admin/carts/${c.id}`, "DELETE")}>
              احذف
            </button>
            {c.remindedAt && <span className="text-[13px] text-leaf font-bold">ذكّرته {ago(c.remindedAt)}</span>}
          </div>
        </article>
      ))}
    </div>
  );
}

// نبّهني إذا توفّر: مين ينتظر أي منتج أو لون
export function AdminAlerts({ token }) {
  const [version, setVersion] = useState(0);
  const { data, error } = useAdminData("/api/admin/stock-alerts", token, version);
  const { busy, error: actionError, run } = useAction(token, () => setVersion((v) => v + 1));
  if (error) return <p role="alert" className="font-bold text-[#b0354f]">{error}</p>;
  if (!data) return <p className="lead">جاري التحميل…</p>;
  // نجمّعها حسب المنتج واللون
  const groups = new Map();
  for (const a of data) {
    const k = `${a.productId}|${a.color}`;
    groups.set(k, [...(groups.get(k) ?? []), a]);
  }
  return (
    <div className="grid gap-4">
      <p className="m-0 text-[15px] text-ink-soft">
        لما ترجّع الكمية من «المنتجات»، نرسل لهم SMS تلقائيًا إذا الرسائل مفعّلة. وإلا راسلهم بالواتساب من هنا.
      </p>
      {actionError && <p role="alert" className="m-0 font-bold text-[#b0354f]">{actionError}</p>}
      {data.length === 0 && <p className="lead m-0">ما فيه أحد ينتظر منتج.</p>}
      {[...groups.values()].map((list) => {
        const a0 = list[0];
        return (
          <article key={`${a0.productId}|${a0.color}`} className="panel p-4 grid gap-3">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <b>
                {a0.productName}
                {a0.color && ` — ${a0.color}`}
              </b>
              <span className={`text-[14px] font-bold ${a0.available > 0 ? "text-leaf" : "text-[#b0354f]"}`}>
                {a0.available > 0 ? `رجع متوفر (${a0.available.toLocaleString("ar-SA")})` : "ما زال خالص"} · {list.length.toLocaleString("ar-SA")} ينتظرون
              </span>
            </div>
            <ul className="list-none p-0 m-0 grid gap-2">
              {list.map((a) => (
                <li key={a.id} className="flex flex-wrap items-center gap-2 text-[15px]">
                  <span dir="ltr">{a.phone}</span>
                  <span className="text-[13px] text-ink-soft">{ago(a.createdAt)}</span>
                  <a
                    className="btn btn-sm !min-h-9"
                    target="_blank"
                    rel="noopener noreferrer"
                    href={wa(a.phone, `هلا! «${a.productName}»${a.color ? ` (${a.color})` : ""} رجع متوفر في متجر سفر 🎉`)}
                    onClick={() => run(a.id, `/api/admin/stock-alerts/${a.id}/notified`)}
                  >
                    بلّغه بالواتساب
                  </a>
                  <button className="btn btn-sm btn-paper !min-h-9" disabled={busy === a.id} onClick={() => run(a.id, `/api/admin/stock-alerts/${a.id}`, "DELETE")}>
                    احذف
                  </button>
                </li>
              ))}
            </ul>
          </article>
        );
      })}
    </div>
  );
}

const SOURCES = [
  ["whatsapp", "واتساب"],
  ["instagram", "انستقرام"],
  ["snapchat", "سناب شات"],
  ["tiktok", "تيك توك"],
  ["x", "إكس"],
  ["store", "المحل"],
  ["other", "تواصل مباشر"],
];
const SOURCE_NAME = Object.fromEntries(SOURCES);

// صورة الإثبات: نصغّرها JPG (أقصى ١٦٠٠ بكسل) قبل الرفع
async function shrinkImage(file) {
  const bmp = await createImageBitmap(file);
  const scale = Math.min(1, 1600 / Math.max(bmp.width, bmp.height));
  const c = document.createElement("canvas");
  c.width = Math.round(bmp.width * scale);
  c.height = Math.round(bmp.height * scale);
  c.getContext("2d").drawImage(bmp, 0, 0, c.width, c.height);
  bmp.close?.();
  return c.toDataURL("image/jpeg", 0.85);
}

// إضافة تقييم حقيقي وصل من برا الموقع
function AddReview({ token, onAdded }) {
  const { data } = useAdminData("/api/admin/products", token);
  const blank = { productId: "", name: "", rating: 5, comment: "", source: "whatsapp", date: "", proof: "" };
  const [form, setForm] = useState(blank);
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState({ ok: true, text: "" });
  const set = (k, v) => setForm((f) => ({ ...f, [k]: v }));
  const products = data?.products ?? [];
  if (!open)
    return (
      <div>
        <button className="btn btn-sm" onClick={() => setOpen(true)}>
          + أضف تقييم وصلك من عميل
        </button>
        {msg.text && <p role="status" className="m-0 mt-2 font-bold text-leaf">{msg.text}</p>}
      </div>
    );
  const save = async (e) => {
    e.preventDefault();
    setBusy(true);
    setMsg({ ok: true, text: "" });
    try {
      await api("/api/admin/reviews", { method: "POST", json: form, token });
      setForm(blank);
      setOpen(false);
      setMsg({ ok: true, text: "انضاف التقييم ✓" });
      onAdded();
    } catch (err) {
      setMsg({ ok: false, text: err.message });
    } finally {
      setBusy(false);
    }
  };
  return (
    <form className="panel p-4 grid gap-3" onSubmit={save} noValidate>
      <h2 className="m-0 text-[20px] font-extrabold">أضف تقييم وصلك من عميل</h2>
      <p className="m-0 text-[14px] text-ink-soft">للتقييمات الحقيقية اللي وصلتك برا الموقع. يظهر في صفحة المنتج باسم العميل الأول، وتحته من وين وصلنا (مثل «وصلنا عبر واتساب»).</p>
      <label className="grid gap-1 font-bold">
        المنتج
        <select className="field" value={form.productId} onChange={(e) => set("productId", e.target.value)}>
          <option value="">اختر المنتج</option>
          {products.map((p) => (
            <option key={p.id} value={p.id}>{p.name}</option>
          ))}
        </select>
      </label>
      <label className="grid gap-1 font-bold">
        اسم العميل
        <input className="field" value={form.name} maxLength={40} onChange={(e) => set("name", e.target.value)} placeholder="مثلًا: نورة" />
      </label>
      <div className="grid gap-1">
        <span className="font-bold">النجوم</span>
        <div className="flex flex-wrap gap-2" role="group" aria-label="النجوم">
          {[5, 4, 3, 2, 1].map((s) => (
            <button key={s} type="button" className="chip" aria-pressed={form.rating === s} onClick={() => set("rating", s)}>
              {"★".repeat(s)}
            </button>
          ))}
        </div>
      </div>
      <label className="grid gap-1 font-bold">
        التعليق (اختياري)
        <textarea className="field min-h-24 resize-y leading-relaxed" maxLength={1000} value={form.comment} onChange={(e) => set("comment", e.target.value)} placeholder="اكتب كلام العميل مثل ما قاله" />
      </label>
      <div className="grid gap-1">
        <span className="font-bold">وصلك من وين؟</span>
        <div className="flex flex-wrap gap-2" role="group" aria-label="المصدر">
          {SOURCES.map(([id, name]) => (
            <button key={id} type="button" className="chip" aria-pressed={form.source === id} onClick={() => set("source", id)}>
              {name}
            </button>
          ))}
        </div>
      </div>
      <label className="grid gap-1 font-bold">
        التاريخ (اختياري، الافتراضي اليوم)
        <input type="date" className="field" dir="ltr" value={form.date} max={new Date().toISOString().slice(0, 10)} onChange={(e) => set("date", e.target.value)} />
      </label>
      <label className="grid gap-1 font-bold">
        صورة المحادثة (اختياري، تشوفها أنت بس)
        <input
          type="file"
          accept="image/*"
          className="text-[14px] font-normal"
          onChange={async (e) => {
            const f = e.target.files?.[0];
            if (!f) return set("proof", "");
            try {
              set("proof", await shrinkImage(f));
            } catch {
              setMsg({ ok: false, text: "ما قدرنا نقرأ الصورة" });
            }
          }}
        />
      </label>
      {form.proof && <img src={form.proof} alt="صورة المحادثة" className="max-h-40 w-auto justify-self-start rounded-[12px] border-2 border-ink" />}
      {msg.text && !msg.ok && <p role="alert" className="m-0 font-bold text-[#b0354f]">{msg.text}</p>}
      <div className="flex flex-wrap gap-2">
        <button className="btn" disabled={busy}>{busy ? "جاري الحفظ…" : "أضف التقييم"}</button>
        <button type="button" className="btn btn-paper" onClick={() => setOpen(false)}>إلغاء</button>
      </div>
    </form>
  );
}

async function openProof(id, token) {
  const r = await fetch(`/api/admin/reviews/${id}/proof`, { headers: { Authorization: `Bearer ${token}` } });
  if (!r.ok) return;
  const url = URL.createObjectURL(await r.blob());
  window.open(url, "_blank", "noopener");
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

// التقييمات: تضيف تقييم وصلك من برا، وتقدر تخفي أي تقييم أو تحذفه
export function AdminReviews({ token }) {
  const [version, setVersion] = useState(0);
  const { data, error } = useAdminData("/api/admin/reviews", token, version);
  const { busy, error: actionError, run } = useAction(token, () => setVersion((v) => v + 1));
  if (error) return <p role="alert" className="font-bold text-[#b0354f]">{error}</p>;
  if (!data) return <p className="lead">جاري التحميل…</p>;
  return (
    <div className="grid gap-3">
      <AddReview token={token} onAdded={() => setVersion((v) => v + 1)} />
      {actionError && <p role="alert" className="m-0 font-bold text-[#b0354f]">{actionError}</p>}
      {data.length === 0 && <p className="lead m-0">ما فيه تقييمات لين الحين. العملاء يقيّمون من «حسابي» بعد ما يوصلهم الطلب، أو تضيف أنت تقييم وصلك منهم.</p>}
      {data.map((r) => (
        <article key={r.id} className={`panel p-4 grid gap-1.5 ${r.hidden ? "opacity-60" : ""}`}>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <b>{r.productName}</b>
            <Stars value={r.rating} />
          </div>
          {r.comment && <p className="m-0 text-[15px] whitespace-pre-line">{r.comment}</p>}
          <p className="m-0 text-[13px] text-ink-soft">
            {r.source ? (
              <>
                {r.name} · أضفته أنت (وصلك عبر {SOURCE_NAME[r.source] ?? r.source}) · {ago(r.createdAt)}
              </>
            ) : (
              <>
                {r.name} · <span dir="ltr">{r.phone}</span> · طلب <span dir="ltr">{r.orderNumber}</span> · {ago(r.createdAt)}
              </>
            )}
            {r.hidden && " · مخفي"}
          </p>
          <div className="flex gap-2">
            <button className="btn btn-sm btn-paper !min-h-9" disabled={busy === r.id} onClick={() => run(r.id, `/api/admin/reviews/${r.id}/hidden`, "POST", { hidden: !r.hidden })}>
              {r.hidden ? "إظهار" : "إخفاء"}
            </button>
            {r.proof && (
              <button className="btn btn-sm btn-paper !min-h-9" onClick={() => openProof(r.id, token)}>
                صورة المحادثة
              </button>
            )}
            <button className="btn btn-sm btn-paper !min-h-9 !text-[#b0354f]" disabled={busy === r.id} onClick={() => run(r.id, `/api/admin/reviews/${r.id}`, "DELETE")}>
              حذف
            </button>
          </div>
        </article>
      ))}
    </div>
  );
}
