import { Copy, FileUp, MessageCircle, Printer, Truck, Wallet } from "lucide-react";
import { Squiggle } from "../components/Decor";
import { useStore } from "../lib/store";

// صفحة «نسخ وطباعة»: العميل يتواصل معك بالواتساب ويرسل ملفه (ما نخزّن ملفات في الموقع)، وأنت تحدد السعر وترسل له رابط دفع
const parse = (text) =>
  String(text ?? "")
    .split("\n")
    .map((l) => l.split("|").map((x) => x.trim()))
    .filter((p) => p[0])
    .map(([name, price, note]) => ({ name, price, note }));

const STEPS = [
  [FileUp, "أرسل ملفك", "أرسل الملف (أو صور الكتاب) على الواتساب، واكتب وش تبغى: كم نسخة، ألوان أو أبيض وأسود، تجليد؟"],
  [Wallet, "نحدد السعر", "نراجع الملف ونرد عليك بالسعر النهائي قبل ما نبدأ."],
  [Printer, "نطبع ونجهّز", "نطبعه ونجلّده ونراجعه عشان يوصلك جاهز."],
  [Truck, "نوصّله ونحاسبك", "تدفع برابط دفع آمن (مدى أو بطاقة)، أو تدفع بعد ما يوصلك وتستلمه يد بيد."],
];

export function PrintPage() {
  const { store } = useStore();
  const services = parse(store.printServices);
  const number = String(store.supportWhatsapp ?? "").replace(/\D/g, "").replace(/^05/, "9665");
  const text = "هلا! أبغى أطبع ملف 📄\nنوع الطباعة:\nعدد الصفحات:\nعدد النسخ:\nتجليد؟";
  const wa = number ? `https://wa.me/${number}?text=${encodeURIComponent(text)}` : null;
  return (
    <section className="wrap pt-10 max-w-[860px]">
      <div className="text-center">
        <h1 className="section-title !text-[34px] sm:!text-[42px]">نسخ وطباعة</h1>
        <Squiggle />
        <p className="lead mt-2 mb-6 mx-auto max-w-[50ch]">أبحاثك وكتبك وأوراقك نطبعها ونجلّدها ونوصلها لك. أرسل ملفك على الواتساب وإحنا نكمل.</p>
        {wa ? (
          <a href={wa} target="_blank" rel="noopener noreferrer" className="btn btn-pink">
            <MessageCircle size={20} aria-hidden="true" /> أرسل ملفك على الواتساب
          </a>
        ) : (
          <p className="m-0 font-bold">قريبًا: رقم الواتساب لاستقبال الملفات.</p>
        )}
      </div>

      <h2 className="m-0 mt-12 mb-4 text-[24px] font-extrabold">وش نقدّم</h2>
      <ul className="list-none p-0 m-0 grid gap-4 sm:grid-cols-2">
        {services.map((s, i) => (
          <li key={s.name} className="panel !rounded-[22px] p-5 grid gap-1.5" style={{ background: ["var(--color-mint)", "var(--color-butter)", "var(--color-pink)", "var(--color-lilac)"][i % 4] }}>
            <p className="m-0 text-[20px] font-extrabold flex items-center gap-2">
              <Copy size={20} aria-hidden="true" /> {s.name}
            </p>
            {s.note && <p className="m-0 text-[16px]">{s.note}</p>}
            <p className="m-0 font-bold text-[16px]">{s.price || "السعر حسب الملف"}</p>
          </li>
        ))}
      </ul>

      <h2 className="m-0 mt-12 mb-4 text-[24px] font-extrabold">كيف تشتغل؟</h2>
      <ol className="list-none p-0 m-0 grid gap-3">
        {STEPS.map(([Icon, title, body], i) => (
          <li key={title} className="panel !rounded-[20px] p-4 flex gap-4 items-start">
            <span className="shrink-0 w-12 h-12 rounded-2xl border-2 border-ink bg-card grid place-items-center">
              <Icon size={24} aria-hidden="true" />
            </span>
            <div>
              <p className="m-0 font-extrabold text-[18px]">
                {(i + 1).toLocaleString("ar-SA")}. {title}
              </p>
              <p className="m-0 text-[16px] text-ink-soft">{body}</p>
            </div>
          </li>
        ))}
      </ol>
      <p className="m-0 mt-6 text-[14px] text-ink-soft text-center">ما نخزّن ملفاتك في الموقع، تنرسل لنا مباشرة على الواتساب.</p>
    </section>
  );
}
