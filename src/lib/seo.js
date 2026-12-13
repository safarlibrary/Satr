import { useEffect } from "react";
import { HOME_SEO } from "../../shared/seo";
import { useStore } from "./store";
import { translate } from "./i18n";

// نفس القيم في index.html، نرجّعها لما نطلع من صفحة أداة
const DEFAULT_TITLE = HOME_SEO.title;
const DEFAULT_DESCRIPTION = HOME_SEO.description;

// عنوان ووصف الصفحة (مهم لجوجل). السيرفر يحطهم قبل ما تنرسل الصفحة، وهذا يحدّثهم لما تتنقل بين الأدوات.
export function useSeo(meta, { full = false } = {}) {
  const { store } = useStore();
  const name = store?.storeName ?? "";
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
      document.title = DEFAULT_TITLE;
      tag.setAttribute("content", DEFAULT_DESCRIPTION);
    };
  }, [meta, name, full]);
}
