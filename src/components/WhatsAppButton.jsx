import whatsapp from "../assets/brand/whatsapp.webp";
import { useStore } from "../lib/store";

// زر واتساب العائم — يظهر فقط إذا حطيت رقم واتساب بزنس في لوحة التحكم ← الإعدادات
export function WhatsAppButton() {
  const { store, panel } = useStore();
  const number = String(store.supportWhatsapp ?? "").replace(/\D/g, "").replace(/^05/, "9665");
  if (!number || panel) return null;
  return (
    <a
      href={`https://wa.me/${number}`}
      target="_blank"
      rel="noopener noreferrer"
      aria-label="تواصل معنا على واتساب"
      className="fixed bottom-5 left-5 z-40 grid place-items-center w-14 h-14 rounded-full bg-card border-2 border-ink shadow-[4px_4px_0_var(--color-ink)] transition-transform hover:-translate-y-0.5"
    >
      <img src={whatsapp} alt="" aria-hidden="true" draggable={false} className="w-9 h-9 block" />
    </a>
  );
}
