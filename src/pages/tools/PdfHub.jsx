import { PDF_HUB, PDF_TOOLS } from "../../../shared/tools";
import { ToolCards } from "./ToolCards";
import { ToolShell } from "./ToolShell";
import { translate as t } from "../../lib/i18n";

// /tools/pdf: الأدوات مقسّمة أقسام (تنظيم، تحويل، تحرير، تصغير)
const SECTIONS = [
  { title: "تنظيم الملف", slugs: ["merge", "split", "organize", "delete", "rotate"] },
  { title: "تحويل", slugs: ["images", "to-images", "office"] },
  { title: "تحرير", slugs: ["page-numbers", "watermark", "sign", "sign-word"] },
  { title: "تصغير الحجم", slugs: ["compress"] },
  { title: "الحماية", slugs: ["protect", "unlock"] },
];

export default function PdfHub() {
  return (
    <ToolShell meta={PDF_HUB}>
      <div className="grid gap-9">
        {SECTIONS.map((section) => (
          <section key={t(section.title)} aria-label={t(section.title)} className="grid gap-4">
            <h2 className="m-0 text-[24px] font-extrabold">{t(section.title)}</h2>
            <ToolCards tools={section.slugs.map((slug) => PDF_TOOLS.find((t) => t.slug === slug)).filter(Boolean)} />
          </section>
        ))}
      </div>
    </ToolShell>
  );
}
