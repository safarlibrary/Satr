import emblem from "../assets/brand/emblem.webp";

// شعار مكتبة سفر: الأيقونة (كتاب وشمس) وبجنبها كلمة «سفر» بنفس خط الموقع
export function BrandMark({ className = "", size = "md" }) {
  const s = size === "lg" ? { img: "h-[68px]", text: "text-[48px]", gap: "gap-3" } : { img: "h-10 sm:h-11", text: "text-[31px] sm:text-[34px]", gap: "gap-2.5" };
  return (
    <span className={`inline-flex items-center ${s.gap} ${className}`}>
      <img src={emblem} alt="" aria-hidden="true" draggable={false} className={`${s.img} w-auto block`} />
      <span className={`font-extrabold leading-none text-[#042724] ${s.text}`}>سفر</span>
    </span>
  );
}
