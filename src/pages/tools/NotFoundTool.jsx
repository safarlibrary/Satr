import { linkTo } from "../../lib/router";
import { translate as t } from "../../lib/i18n";

export default function NotFoundTool() {
  return (
    <section className="wrap py-16 text-center">
      <h1 className="text-[30px] font-extrabold m-0">{t("الأداة هذي مو موجودة")}</h1>
      <p className="lead mt-2 mb-0">{t("يمكن الرابط قديم. شوف كل الأدوات من هنا.")}</p>
      <a href={linkTo("/tools")} className="btn mt-6">
        {t("أدوات الطالب")}
      </a>
    </section>
  );
}
