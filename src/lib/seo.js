import { useEffect } from "react";
import { HOME_SEO, SEO_EN } from "../../shared/seo";
import { useStore } from "./store";
import { getLang, translate } from "./i18n";

// نفس القيم في index.html، نرجّعها لما نطلع من صفحة أداة
const defaults = () => (getLang() === "en" ? SEO_EN.home : HOME_SEO);

// عنوان ووصف الصفحة (مهم لجوجل). السيرفر يحطهم قبل ما تنرسل الصفحة، وهذا يحدّثهم لما تتنقل بين الأدوات.
export function useSeo(meta, { full = false } = {}) {
  const { store } = useStore();
  const name = getLang() === "en" ? "Safar" : store?.storeName ?? "";
  useEffect(() => {
    if (!meta) return undefined;
    let tag = document.querySelector('meta[name="description"]');
    if (!tag) {
      tag = document.createElement("meta");
      tag.setAttribute("name", "description");
      document.head.appendChild(tag);
    }
    const title = translate(meta.title);
    document.title = name && !full ? `${title} | ${name}` : title;
    tag.setAttribute("content", translate(meta.description));
    return () => {
      document.title = defaults().title;
      tag.setAttribute("content", defaults().description);
    };
  }, [meta, name, full]);
}
