import { Squiggle } from "../../components/Decor";
import { PDF_TOOLS, TOOLS_HOME, TOOL_GROUPS } from "../../../shared/tools";
import { linkTo } from "../../lib/router";
import { useSeo } from "../../lib/seo";
import { PrivacyPill } from "./ToolShell";
import { ToolCards } from "./ToolCards";
import { SuggestedProducts } from "./SuggestedProducts";
import { DropAnyFile } from "./DropAnyFile";
import { translate as t } from "../../lib/i18n";

// صفحة /tools: كل أدوات الطالب المجانية
export default function ToolsHome() {
  useSeo(TOOLS_HOME);
  return (
    <section className="wrap pt-10 pb-4 max-w-[980px]">
      <div className="text-center">
        <h1 className="section-title !text-[32px] sm:!text-[40px]">{t("أدوات الطالب المجانية")}</h1>
        <Squiggle />
        <p className="lead mt-2 mb-3 mx-auto max-w-[52ch]">{t("أدوات تساعدك في واجباتك وملفاتك، مجانية وبدون تسجيل.")}</p>
        <div className="flex flex-wrap justify-center gap-2">
          <PrivacyPill />
          <span className="tag !bg-butter">{t("مجاني · بدون تسجيل")}</span>
        </div>
      </div>
      <div className="mt-8">
        <DropAnyFile />
      </div>
      {TOOL_GROUPS.map((g) => (
        <section key={g.id} className="mt-10" aria-labelledby={`g-${g.id}`}>
          <h2 id={`g-${g.id}`} className="m-0 text-[24px] font-extrabold">
            {t(g.title)}
          </h2>
          <p className="m-0 mb-4 text-ink-soft">{t(g.note)}</p>
          <ToolCards tools={g.tools} cols={g.tools.length > 1 ? "sm:grid-cols-2" : "sm:grid-cols-1 sm:max-w-[480px]"} />
          {g.id === "pdf" && (
            <ul className="list-none p-0 mt-4 mb-0 flex flex-wrap gap-2.5">
              {PDF_TOOLS.map((tool) => (
                <li key={tool.path}>
                  <a href={linkTo(tool.path)} className="chip no-underline text-ink">
                    {t(tool.name)}
                  </a>
                </li>
              ))}
            </ul>
          )}
        </section>
      ))}


      <SuggestedProducts />
    </section>
  );
}
