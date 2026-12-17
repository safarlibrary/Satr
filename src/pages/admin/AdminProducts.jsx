import { ChevronDown, ChevronUp, ChevronsDown, ChevronsUp } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { api } from "../../lib/api";
import { formatPrice } from "../../lib/format";
import { resolveProductThumb } from "../../lib/product-images";
import { SelectField } from "../../components/Field";
import { ProductForm } from "./ProductForm";
import { useAdminData } from "./useAdminData";

export function AdminProducts({ token: c }) {
  const [r, o] = useState(0);
  const { data: f, error: g } = useAdminData("/api/admin/products", c, r);
  const [adding, setAdding] = useState(false);
  // المنتجات المفتوحة للتعديل: كل واحد ينفتح تحت بطاقته مباشرة، وتقدر تفتح أكثر من واحد
  const [openIds, setOpenIds] = useState([]);
  // فلتر القسم: لما تختار قسم، أزرار الترتيب تحرّك المنتج بين منتجات القسم بس
  const [cat, setCat] = useState("");
  if (g) {
    return (
      <p role="alert" className="font-bold text-[#b0354f]">
        {g}
      </p>
    );
  }
  if (!f) {
    return <p className="lead">جاري التحميل…</p>;
  }
  const shown = cat ? f.products.filter((p) => p.category === cat) : f.products;
  const closeEdit = (id) => setOpenIds((l) => l.filter((x) => x !== id));
  const toggleEdit = (id) => setOpenIds((l) => (l.includes(id) ? l.filter((x) => x !== id) : [...l, id]));
  return (
    <div className="grid gap-6">
      {adding ? (
        <ProductForm
          token={c}
          categories={f.categories}
          onDone={() => {
            setAdding(false);
            o((y) => y + 1);
          }}
          onCancel={() => setAdding(false)}
        />
      ) : (
        <button className="btn justify-self-start" onClick={() => setAdding(true)}>
          منتج جديد
        </button>
      )}
      <div className="max-w-[320px]">
        <SelectField id="p-filter" label="عرض قسم معيّن (وترتيبه)" value={cat} onChange={setCat}>
          <option value="">كل المنتجات</option>
          {f.categories.map((k) => (
            <option key={k.id} value={k.id}>
              {k.name}
            </option>
          ))}
        </SelectField>
      </div>
      <div className="grid gap-3">
        {shown.map((y, idx) => (
          <div key={y.id} className="grid gap-3 min-w-0">
            <AdminProductRow
              product={y}
              token={c}
              category={cat}
              isFirst={idx === 0}
              isLast={idx === shown.length - 1}
              editing={openIds.includes(y.id)}
              onEdit={() => toggleEdit(y.id)}
              onChanged={() => o((h) => h + 1)}
            />
            {openIds.includes(y.id) && (
              <EditSlot>
                <ProductForm
                  token={c}
                  categories={f.categories}
                  product={y}
                  onDone={() => {
                    closeEdit(y.id);
                    o((h) => h + 1);
                  }}
                  onCancel={() => closeEdit(y.id)}
                />
              </EditSlot>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}

// يمرّر الصفحة لنموذج التعديل أول ما ينفتح عشان يكون قدام عين المسؤول
function EditSlot({ children }) {
  const ref = useRef(null);
  useEffect(() => {
    ref.current?.scrollIntoView({ block: "nearest", behavior: "smooth" });
  }, []);
  return <div ref={ref} className="min-w-0">{children}</div>;
}

function AdminProductRow({ product: c, token: r, category, isFirst, isLast, editing, onEdit: o, onChanged: f }) {
  const [g, m] = useState(false);
  const [b, S] = useState("");
  const y = async () => {
    m(true);
    S("");
    try {
      await api(`/api/admin/products/${c.id}/active`, {
        method: "POST",
        json: {
          active: !(c.active ?? true),
        },
        token: r,
      });
      f();
    } catch (E) {
      S(E instanceof Error ? E.message : "صار خطأ");
    } finally {
      m(false);
    }
  };
  const move = async (to) => {
    m(true);
    S("");
    try {
      await api(`/api/admin/products/${c.id}/move`, { method: "POST", json: { to, category }, token: r });
      f();
    } catch (E) {
      S(E instanceof Error ? E.message : "صار خطأ");
    } finally {
      m(false);
    }
  };
  const h = c.active === false;
  return (
    <article
      className={`panel p-4 flex flex-wrap items-center gap-3 ${h ? "opacity-60" : ""}`}
    >
      {(() => {
        const thumb = c.image ? resolveProductThumb(c.image) : null;
        return thumb ? (
          <img
            src={thumb}
            alt=""
            loading="lazy"
            decoding="async"
            className="w-12 h-12 rounded-xl border-2 border-ink shrink-0 object-cover bg-card"
          />
        ) : (
          <span className="w-12 h-12 rounded-xl border-2 border-ink shrink-0" style={{ background: c.tint }} aria-hidden="true" />
        );
      })()}
      <div className="flex-1 min-w-[180px]">
        <p className="m-0 font-bold">{c.name}</p>
        <p className="m-0 text-[14px] text-ink-soft">
          {formatPrice(c.price)}
          {" · المخزون "}
          {c.stock.toLocaleString("ar-SA")}
          {h && " · مخفي"}
        </p>
        {b && <p className="m-0 text-[14px] font-bold text-[#b0354f]">{b}</p>}
      </div>
      <div className="flex gap-1" role="group" aria-label="ترتيب المنتج">
        {[
          ["top", "لأول القائمة", ChevronsUp, isFirst],
          ["up", "خطوة للأعلى", ChevronUp, isFirst],
          ["down", "خطوة للأسفل", ChevronDown, isLast],
          ["bottom", "لآخر القائمة", ChevronsDown, isLast],
        ].map(([to, label, Icon, off]) => (
          <button key={to} className="btn btn-sm btn-paper !px-2" disabled={g || off} onClick={() => move(to)} aria-label={label} title={label}>
            <Icon size={18} aria-hidden="true" />
          </button>
        ))}
      </div>
      <button className="btn btn-sm btn-paper" onClick={o} aria-expanded={editing}>
        {editing ? "إغلاق" : "تعديل"}
      </button>
      <button className="btn btn-sm" disabled={g} onClick={y}>
        {h ? "إظهار" : "إخفاء"}
      </button>
    </article>
  );
}
