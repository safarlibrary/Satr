import whatsapp from "../assets/brand/whatsapp.webp";
import { useRoute } from "../lib/router";
import { useStore } from "../lib/store";
import { translate as t } from "../lib/i18n";

// زر واتساب العائم — يظهر فقط إذا حطيت رقم واتساب بزنس في لوحة التحكم ← الإعدادات
export function WhatsAppButton() {
  const { store, panel, catalog } = useStore();
  const route = useRoute().split("?")[0];
  const number = String(store.supportWhatsapp ?? "").replace(/\D/g, "").replace(/^05/, "9665");
  // صفحات الدفع والطلب: الزر العائم يغطي المبالغ والأزرار فنخفيه فيها
  if (!number || panel || /^\/(checkout|order|pay)(\/|$)/.test(route)) return null;
  // الرسالة الجاهزة (من الإعدادات)، ولو العميل في صفحة منتج نضيف اسم المنتج
  const productId = route.startsWith("/product/") ? decodeURIComponent(route.slice(9)) : "";
  const product = productId ? catalog?.products?.find((p) => p.id === productId) : null;
  const base = String(store.whatsappMessage ?? "").trim();
  const text = [base, product && !base.endsWith(product.name) ? product.name : ""].filter(Boolean).join(" ").trim();
  return (
    <a
      href={`https://wa.me/${number}${text ? `?text=${encodeURIComponent(text)}` : ""}`}
      target="_blank"
      rel="noopener noreferrer"
      aria-label={t("تواصل معنا على واتساب")}
      className="fixed bottom-5 left-5 z-40 grid place-items-center w-14 h-14 rounded-full bg-card border-2 border-ink shadow-[4px_4px_0_var(--color-ink)] transition-transform hover:-translate-y-0.5"
    >
      <img src={whatsapp} alt="" aria-hidden="true" draggable={false} className="w-9 h-9 block" />
    </a>
  );
}
