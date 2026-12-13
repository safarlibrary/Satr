import { loc } from "../lib/i18n";
import { BrandMark } from "./Brand";
import { WavyEdge } from "./Decor";
import { paymentMethods } from "../lib/format";
import { linkTo } from "../lib/router";
import { useStore } from "../lib/store";
import { translate as t } from "../lib/i18n";

const SOCIAL = [
  ["instagram", "إنستقرام"],
  ["tiktok", "تيك توك"],
  ["snapchat", "سناب شات"],
  ["x", "إكس"],
  ["linkedin", "لينكدإن"],
];

export function Footer() {
  const storeState = useStore();
  const { store } = storeState;
  const social = SOCIAL.filter(([key]) => store[key]);
  const legalInfo = storeState.legal ?? {};
  const freelance = legalInfo.freelanceNumber || store.freelanceNumber;
  const businessCenter = legalInfo.businessCenterNumber || store.businessCenterNumber;
  const hasContact = social.length > 0 || store.officialEmail;
  return (
    <footer className="mt-20">
      <WavyEdge fill="var(--color-mint)" />
      <div className="bg-mint -mt-px">
        <div className="wrap py-12 grid gap-10 md:grid-cols-[1.4fr_1fr_1fr_1.4fr]">
          <div>
            <BrandMark size="lg" />
            <p className="m-0 mt-2 text-ink-soft max-w-[34ch]">
              {t("قرطاسية وأدوات مدرسية نختارها بعناية، ونوصلها لباب بيتك في الرياض ونشحنها لباقي المدن.")}
            </p>
          </div>
          <FooterLinks
            title={t("المتجر")}
            links={[
              [t("كل المنتجات"), linkTo("/shop")],
              [t("قائمة المدرسة"), "#/school-list"],
              [t("نسخ وطباعة"), linkTo("/print")],
              [t("أدوات الطالب المجانية"), linkTo("/tools")],
            ]}
          />
          <FooterLinks
            title={t("مساعدة")}
            links={[
              [t("تتبع طلبك"), "#/track"],
              [t("الاسترجاع والاستبدال"), "#/returns"],
              [t("تواصل معنا"), "#/contact"],
            ]}
          />
          <div>
            <p className="font-extrabold text-[20px] m-0 mb-3">{t("ندفع بـ")}</p>
            <ul className="flex flex-wrap gap-2 list-none p-0 m-0">
              {paymentMethods(storeState).map((c) => (
                <li key={c} className="chip !min-h-9 !text-[14px] !bg-card">
                  {c}
                </li>
              ))}
            </ul>
          </div>
        </div>
        {hasContact && (
          <div className="wrap pb-6 flex flex-wrap items-center gap-x-5 gap-y-2 text-[15px]">
            {social.map(([key, label]) => (
              <a key={key} href={store[key]} target="_blank" rel="noopener noreferrer" className="font-bold text-ink no-underline hover:underline">
                {t(label)}
              </a>
            ))}
            {store.officialEmail && (
              <a href={`mailto:${store.officialEmail}`} className="text-ink no-underline hover:underline" dir="ltr">
                {store.officialEmail}
              </a>
            )}
          </div>
        )}
        <div className="wrap pb-8">
          <div className="border-t-2 border-dashed border-ink/25 pt-6 grid gap-4 justify-items-center text-center sm:justify-items-start sm:text-start sm:grid-cols-[auto_1fr] sm:items-center sm:gap-6">
            <BrandMark />
            <div className="grid gap-1 text-[14px] text-ink-soft">
              {freelance && (
                <p className="m-0">
                  <span>{t("وثيقة العمل الحر:")} </span>
                  {legalInfo.freelanceUrl ? (
                    <a href={legalInfo.freelanceUrl} target="_blank" rel="noopener noreferrer" className="font-bold text-ink" dir="ltr">
                      {freelance}
                    </a>
                  ) : (
                    <b className="text-ink" dir="ltr">
                      {freelance}
                    </b>
                  )}
                </p>
              )}
              {businessCenter && (
                <p className="m-0">
                  <span>{t("السجل / مركز الأعمال:")} </span>
                  <b className="text-ink" dir="ltr">
                    {businessCenter}
                  </b>
                </p>
              )}
              <p className="m-0">
                {"© "}
                {new Date().getFullYear().toLocaleString(loc(), { useGrouping: false })}
                {t(" سفر. جميع الحقوق محفوظة.")}
              </p>
            </div>
          </div>
        </div>
      </div>
    </footer>
  );
}

function FooterLinks({ title: c, links: r }) {
  return (
    <div>
      <p className="font-extrabold text-[20px] m-0 mb-3">{c}</p>
      <ul className="list-none p-0 m-0 flex flex-col gap-2">
        {r.map(([o, f]) => (
          <li key={f}>
            <a href={f} className="text-ink no-underline hover:underline">
              {o}
            </a>
          </li>
        ))}
      </ul>
    </div>
  );
}
