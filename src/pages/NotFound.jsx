import { SleepingCat } from "../components/Cat";
import { translate as t } from "../lib/i18n";

export function NotFoundPage() {
  return (
    <section className="wrap py-16 text-center">
      <SleepingCat className="w-32 mx-auto" />
      <h1 className="text-[30px] font-extrabold mt-4 mb-1">
        {t("الصفحة هذي مو موجودة")}
      </h1>
      <p className="lead m-0">{t("يمكن الرابط قديم. ارجع للمتجر وكمّل تسوّقك.")}</p>
      <a href="#/shop" className="btn mt-6">
        {t("روح للمتجر")}
      </a>
    </section>
  );
}
