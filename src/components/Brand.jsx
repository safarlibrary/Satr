import { translate as t } from "../lib/i18n";
import emblem from "../assets/brand/emblem.webp";

// كلمة «سفر» مرسومة بخط Noto Kufi Arabic (ثقيل): الحروف بالأخضر الداكن، ومكان نقطة الفاء شمس صغيرة مثل شمس الشعار
const WORD = {
  viewBox: "-36 -780 2222 1030",
  body: "M391 0V13Q391 83 361.5 136.5Q332 190 279.5 220Q227 250 156 250Q108 250 62 237Q16 224 -36 189L28 70Q55 86 79 93.5Q103 101 128 101Q169 101 194.5 72.5Q220 44 220 2V-499H391V-134H523Q528 -134 528 -130V-5Q528 0 523 0Z M1230 -134Q1235 -134 1235 -131V-6Q1235 0 1230 0H513Q508 0 508 -5V-130Q508 -135 513 -135H659Q642 -151 629 -171.5Q616 -192 608.5 -216Q601 -240 601 -266Q601 -337 637 -389.5Q673 -442 741 -470.5Q809 -499 905 -499H1098V-134ZM929 -135V-365H908Q866 -365 835 -352Q804 -339 787.5 -313.5Q771 -288 771 -249Q771 -213 788.5 -187Q806 -161 835.5 -148Q865 -135 903 -135Z M1958 0Q1916 0 1876.5 -20.5Q1837 -41 1802 -77Q1772 -38 1728.5 -19Q1685 0 1628 0H1220Q1215 0 1215 -5V-130Q1215 -134 1220 -134H1339V-421H1510V-134H1587Q1638 -134 1659.5 -160Q1681 -186 1681 -250V-421H1851V-236Q1851 -223 1850.5 -210.5Q1850 -198 1848 -187Q1873 -157 1895 -145.5Q1917 -134 1954 -134H2016V-499H2186V0Z",
};

export function Wordmark({ className = "" }) {
  return (
    <svg viewBox={WORD.viewBox} className={`block w-auto overflow-visible ${className}`} role="img" aria-label={t("سفر")}>
      <path d={WORD.body} fill="#042724" />
      {/* شمس صغيرة مكان نقطة الفاء: قرص بلون شمس الشعار وأشعة بالأخضر الداكن */}
      <path d="M691 -769L630 -804 M748 -827L714 -887 M828 -848L828 -918 M906 -827L942 -887 M964 -769L1025 -804" stroke="#042724" strokeWidth="40" strokeLinecap="round" fill="none" />
      <circle cx="827.5" cy="-690.0" r="122" fill="#F5AB1F" />
    </svg>
  );
}

// شعار مكتبة سفر: الأيقونة (كتاب وشمس) وبجنبها كلمة «سفر»
export function BrandMark({ className = "", size = "md" }) {
  const s = size === "lg" ? { img: "h-[68px]", word: "h-[40px]", gap: "gap-3" } : { img: "h-10 sm:h-11", word: "h-[27px] sm:h-[30px]", gap: "gap-2.5" };
  return (
    <span className={`inline-flex items-center ${s.gap} ${className}`}>
      <img src={emblem} alt="" aria-hidden="true" draggable={false} className={`${s.img} w-auto block`} />
      <Wordmark className={s.word} />
    </span>
  );
}
