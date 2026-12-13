import { useMemo, useRef, useState } from "react";
import { Copy, FileUp, MessageCircle, Printer, ShieldCheck, Truck, Wallet } from "lucide-react";
import { Squiggle } from "../components/Decor";
import { Field } from "../components/Field";
import { MapPicker } from "../components/MapPicker";
import { formatPrice } from "../lib/format";
import { useStore } from "../lib/store";
import { useSeo } from "../lib/seo";
import { PRINT_SEO, SEO_EN } from "../../shared/seo";
import { getLang, loc, translate as t } from "../lib/i18n";

// صفحة «نسخ وطباعة»: العميل يضغط ويعبّي خانات، وتتولّد رسالة واتساب جاهزة. الملفات والكتب (الشي الثقيل) تنرسل بالواتساب مباشرة.
const parse = (text) =>
  String(text ?? "")
    .split("\n")
    .map((l) => l.split("|").map((x) => x.trim()))
    .filter((p) => p[0])
    .map(([name, price, note]) => ({ name, price, note }));

const STEPS = [
  [FileUp, "عبّي طلبك وأرسله", "اختر الخدمة والخيارات، ويفتح لك واتساب برسالة جاهزة. أرسل بعدها الملف أو صور الكتاب."],
  [Wallet, "نحدد السعر", "نراجع الملف ونرد عليك بالسعر النهائي قبل ما نبدأ."],
  [Printer, "نطبع ونجهّز", "نطبعه ونجلّده ونراجعه عشان يوصلك جاهز."],
  [Truck, "نوصّله ونحاسبك", "الرياض: نوصّله بنفس اليوم وتستلمه عند الباب، وتدفع برابط آمن أو بعد الاستلام. خارج الرياض: نشحنه لك والدفع إلكتروني قبل الشحن."],
];

const COLORS = ["أبيض وأسود", "ألوان"];
const SIZES = ["A4", "A3", "A5"];
const SIDES = ["وجه واحد", "وجهين"];
const BINDING = ["بدون تجليد", "سلك", "تجليد حراري", "دبّاسة"];

const FAQ = [
  ["كيف أرسل الملف؟", "تعبّي الطلب وتضغط «أرسل طلبي بالواتساب»، وبعدها ترسل الملف في نفس المحادثة. الأفضل يكون PDF عشان الشكل ما يتغيّر."],
  ["متى أعرف السعر النهائي؟", "نراجع الملف ونرد عليك بالسعر قبل ما نبدأ الطباعة. التقدير اللي يظهر لك في الصفحة تقريبي."],
  ["متى يوصل طلب الطباعة؟", "داخل الرياض نوصّله بنفس اليوم ونسلّمك إياه عند الباب. خارج الرياض نشحنه لك، ونخبرك بالمدة مع السعر."],
  ["كيف أدفع؟", "داخل الرياض: نرسل لك رابط دفع آمن (مدى أو بطاقة)، أو تستلم يد بيد وتدفع بعد الاستلام. خارج الرياض: شحن والدفع إلكتروني قبل الشحن."],
  ["أقدر أعدّل أو ألغي؟", "إي، قبل ما نبدأ الطباعة. كلّمنا على الواتساب."],
  ["ملفاتي وين تنحفظ؟", "ما نخزّن ملفاتك في الموقع، تنرسل لنا مباشرة على الواتساب."],
];

const num = (v) => {
  const n = Number(String(v ?? "").trim());
  return v !== "" && v != null && Number.isFinite(n) ? n : null;
};

// تقدير السعر: يشتغل بس لو حددت الأسعار من الإعدادات، وللمقاس A4
function estimate(store, f) {
  const pages = Number(f.pages);
  const copies = Number(f.copies) || 1;
  if (!pages || f.size !== "A4") return null;
  const key = f.color === "ألوان" ? (f.sides === "وجهين" ? "printColorDouble" : "printColorSingle") : f.sides === "وجهين" ? "printBwDouble" : "printBwSingle";
  const page = num(store[key]);
  if (page === null) return null;
  const bindKey = { "سلك": "printBindWire", "تجليد حراري": "printBindThermal", "دبّاسة": "printBindStaple" }[f.binding];
  const bind = bindKey ? num(store[bindKey]) : 0;
  if (bindKey && bind === null) return null;
  const sheets = f.sides === "وجهين" ? Math.ceil(pages / 2) : pages;
  return { total: Math.round((sheets * page * copies + bind * copies) * 100) / 100 };
}

function Chips({ label, options, value, onChange }) {
  return (
    <div role="group" aria-label={label} className="grid gap-2">
      <span className="label !mb-0">{label}</span>
      <div className="flex flex-wrap gap-2">
        {options.map((o) => (
          <button key={o} type="button" className="chip !min-h-11" aria-pressed={value === o} onClick={() => onChange(o)}>
            {t(o)}
          </button>
        ))}
      </div>
    </div>
  );
}

export function PrintPage() {
  useSeo(getLang() === "en" ? SEO_EN.print : PRINT_SEO, { full: true });
  const { store, shipping } = useStore();
  const services = parse(store.printServices);
  const number = String(store.supportWhatsapp ?? "").replace(/\D/g, "").replace(/^05/, "9665");
  const formRef = useRef(null);
  const [f, setF] = useState({ service: "", color: "أبيض وأسود", size: "A4", sides: "وجه واحد", binding: "بدون تجليد", pages: "", copies: "1", city: "", location: null, name: "", note: "" });
  const set = (k) => (v) => setF((x) => ({ ...x, [k]: v?.target ? v.target.value : v }));
  const service = f.service || services[0]?.name || "طباعة";

  const est = estimate(store, f);
  const message = useMemo(() => {
    const lines = [
      "هلا! أبغى أطلب من نسخ وطباعة 📄",
      `الخدمة: ${service}`,
      `اللون: ${f.color} · المقاس: ${f.size} · ${f.sides}`,
      `التجليد: ${f.binding}`,
      f.pages && `عدد الصفحات: ${f.pages}`,
      `عدد النسخ: ${f.copies || 1}`,
      f.city && `المدينة / الحي: ${f.city}`,
      f.location && `📍 الموقع: https://maps.google.com/?q=${f.location.lat},${f.location.lng}`,
      f.name && `الاسم: ${f.name}`,
      f.note && `ملاحظات: ${f.note}`,
      est && `التقدير من الموقع: ${est.total} ر.س (تقريبي)`,
      "",
      "بأرسل لكم الملف الحين 📎",
    ];
    return lines.filter((l) => l !== "" && l !== false && l !== undefined).join("\n").replace("بأرسل", "\nبأرسل");
  }, [f, service, est?.total]);
  const link = (text) => (number ? `https://wa.me/${number}?text=${encodeURIComponent(text)}` : null);
  const heavy = link("هلا! عندي ملف كبير أو كتاب أبغى أطبعه، وأحتاج مساعدة 📚");

  const choose = (name) => {
    setF((x) => ({ ...x, service: name }));
    formRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  };

  return (
    <section className="wrap pt-10 max-w-[860px]">
      <div className="text-center">
        <h1 className="section-title !text-[34px] sm:!text-[42px]">{t("نسخ وطباعة")}</h1>
        <Squiggle />
        <p className="lead mt-2 mb-6 mx-auto max-w-[50ch]">{t("ارسل ملفك واتساب، ونجهزه لك ونوصله لباب بيتك بالرياض. نطبع، ننسخ، ونجلّد.")}</p>
      </div>

      <ul className="list-none p-0 m-0 mb-2 flex flex-wrap justify-center gap-2" aria-label={t("ليش تطلب عندنا")}>
        {[
          t("السعر قبل ما نبدأ"),
          t("توصيل بنفس اليوم داخل الرياض"),
          t("خارج الرياض: شحن ودفع إلكتروني"),
          shipping.freeMin > 0 ? t("شحن مجاني فوق {v0}", { v0: formatPrice(shipping.freeMin) }) : null,
          store.freelanceNumber ? t("وثيقة العمل الحر {freelanceNumber}", { freelanceNumber: store.freelanceNumber }) : null,
        ]
          .filter(Boolean)
          .map((tag) => (
            <li key={tag} className="tag !bg-mint inline-flex items-center gap-1.5">
              <ShieldCheck size={15} aria-hidden="true" /> {tag}
            </li>
          ))}
        {store.printGuarantee && (
          <li className="tag !bg-butter inline-flex items-center gap-1.5">
            <ShieldCheck size={15} aria-hidden="true" /> {store.printGuarantee}
          </li>
        )}
      </ul>

      <h2 className="m-0 mt-8 mb-4 text-[24px] font-extrabold">{t("وش نقدّم")}</h2>
      <ul className="list-none p-0 m-0 grid gap-4 sm:grid-cols-2">
        {services.map((s, i) => (
          <li key={s.name}>
            <button
              type="button"
              onClick={() => choose(s.name)}
              aria-pressed={service === s.name}
              className="panel !rounded-[22px] w-full h-full p-5 grid gap-1.5 text-start text-ink cursor-pointer transition-transform hover:-translate-y-0.5"
              style={{ background: ["var(--color-mint)", "var(--color-butter)", "var(--color-pink)", "var(--color-lilac)"][i % 4] }}
            >
              <span className="text-[20px] font-extrabold flex items-center gap-2">
                <Copy size={20} aria-hidden="true" /> {t(s.name)}
              </span>
              {s.note && <span className="text-[16px]">{t(s.note)}</span>}
              <span className="font-bold text-[16px]">{s.price ? t(s.price) : t("السعر حسب الملف")}</span>
              <span className="text-[14px] underline">{service === s.name ? t("تم الاختيار ✓") : t("اختار هذي الخدمة")}</span>
            </button>
          </li>
        ))}
      </ul>

      <div ref={formRef} className="scroll-mt-24" />
      <form className="panel stitched !rounded-[26px] p-5 sm:p-7 mt-10 grid gap-5" onSubmit={(e) => e.preventDefault()} noValidate aria-labelledby="print-form">
        <h2 id="print-form" className="relative m-0 text-[24px] font-extrabold">
          {t("عبّي طلبك")}
        </h2>
        <div className="relative grid gap-5">
          {services.length > 0 && <Chips label={t("الخدمة")} options={services.map((s) => s.name)} value={service} onChange={set("service")} />}
          <Chips label={t("اللون")} options={COLORS} value={f.color} onChange={set("color")} />
          <div className="grid gap-5 sm:grid-cols-2">
            <Chips label={t("المقاس")} options={SIZES} value={f.size} onChange={set("size")} />
            <Chips label={t("الطباعة")} options={SIDES} value={f.sides} onChange={set("sides")} />
          </div>
          <Chips label={t("التجليد")} options={BINDING} value={f.binding} onChange={set("binding")} />
          <div className="grid gap-4 sm:grid-cols-2">
            <Field id="pr-pages" label={t("عدد الصفحات (تقريبي)")} inputMode="numeric" dir="ltr" value={f.pages} onChange={(e) => set("pages")(e.target.value.replace(/\D/g, ""))} />
            <Field id="pr-copies" label={t("عدد النسخ")} inputMode="numeric" dir="ltr" value={f.copies} onChange={(e) => set("copies")(e.target.value.replace(/\D/g, ""))} />
            <Field id="pr-city" label={t("المدينة والحي (التوصيل بنفس اليوم للرياض فقط)")} value={f.city} onChange={set("city")} />
            <Field id="pr-name" label={t("اسمك (اختياري)")} autoComplete="name" value={f.name} onChange={set("name")} />
          </div>
          <MapPicker
            city="الرياض"
            value={f.location}
            onPick={(pick) =>
              setF((x) => ({
                ...x,
                location: { lat: pick.lat, lng: pick.lng },
                city: pick.district ? `الرياض، ${pick.district}` : x.city,
              }))
            }
          />
          <div>
            <label className="label" htmlFor="pr-note">
              {t("ملاحظات")}
            </label>
            <textarea id="pr-note" className="field min-h-24 resize-y leading-relaxed" value={f.note} onChange={set("note")} placeholder={t("مثلًا: من صفحة ٥ إلى ٣٠ ألوان، والباقي أبيض وأسود")} />
          </div>

          {est && (
            <div className="rounded-2xl border-2 border-ink bg-mint p-4 text-center" aria-live="polite">
              <p className="m-0 text-[14px] font-bold text-ink-soft">{t("تقدير السعر")}</p>
              <p className="m-0 text-[32px] font-extrabold leading-tight">{formatPrice(est.total)}</p>
              <p className="m-0 text-[13px] text-ink-soft">{t("تقريبي، والسعر النهائي نؤكده لك بعد مراجعة الملف")}</p>
            </div>
          )}
          <div className="rounded-2xl border-2 border-dashed border-ink/30 bg-card p-4">
            <p className="m-0 mb-2 font-bold text-[15px] text-ink-soft">{t("هذي الرسالة اللي توصلنا (بالعربي):")}</p>
            <p className="m-0 whitespace-pre-line text-[15px] leading-relaxed">{message}</p>
          </div>

          {number ? (
            <div className="grid gap-3">
              <a href={link(message)} target="_blank" rel="noopener noreferrer" className="btn btn-pink justify-center">
                <MessageCircle size={20} aria-hidden="true" /> {t("أرسل طلبي بالواتساب")}
              </a>
              <p className="m-0 text-center text-[14px] text-ink-soft">{t("بعد ما يفتح واتساب، أرسل لنا الملف في نفس المحادثة. ما نخزّن ملفاتك في الموقع.")}</p>
            </div>
          ) : (
            <p className="m-0 text-center font-bold">{t("قريبًا: رقم الواتساب لاستقبال الطلبات.")}</p>
          )}
        </div>
      </form>

      {heavy && (
        <div className="panel !bg-butter p-5 mt-6 grid gap-3 text-center">
          <p className="m-0 font-extrabold text-[18px]">{t("كتاب أو ملف كبير أو طلب خاص؟")}</p>
          <p className="m-0 text-[15px]">{t("لا تتعب نفسك بالخانات، تواصل معنا مباشرة وإحنا نرتّبه معك.")}</p>
          <a href={heavy} target="_blank" rel="noopener noreferrer" className="btn btn-paper justify-self-center">
            <MessageCircle size={20} aria-hidden="true" /> {t("تواصل معنا بالواتساب")}
          </a>
        </div>
      )}

      <h2 className="m-0 mt-12 mb-4 text-[24px] font-extrabold">{t("كيف تشتغل؟")}</h2>
      <ol className="list-none p-0 m-0 grid gap-3">
        {STEPS.map(([Icon, title, body], i) => (
          <li key={title} className="panel !rounded-[20px] p-4 flex gap-4 items-start">
            <span className="shrink-0 w-12 h-12 rounded-2xl border-2 border-ink bg-card grid place-items-center">
              <Icon size={24} aria-hidden="true" />
            </span>
            <div>
              <p className="m-0 font-extrabold text-[18px]">
                {(i + 1).toLocaleString(loc())}. {t(title)}
              </p>
              <p className="m-0 text-[16px] text-ink-soft">{t(body)}</p>
            </div>
          </li>
        ))}
      </ol>
      <h2 className="m-0 mt-12 mb-4 text-[24px] font-extrabold">{t("أسئلة شائعة")}</h2>
      <div className="grid gap-3 mb-4">
        {FAQ.map(([q, a]) => (
          <details key={q} className="panel !rounded-[18px] p-4">
            <summary className="cursor-pointer font-bold text-[17px]">{t(q)}</summary>
            <p className="m-0 mt-2 text-[16px] text-ink-soft">{t(a)}</p>
          </details>
        ))}
      </div>
    </section>
  );
}
