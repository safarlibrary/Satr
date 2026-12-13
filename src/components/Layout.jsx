import { CartDrawer, MenuDrawer } from "./Drawers";
import { WhatsAppButton } from "./WhatsAppButton";
import { Footer } from "./Footer";
import { Header } from "./Header";
import { TopLoader } from "./TopLoader";
import { useStore } from "../lib/store";
import { translate as t } from "../lib/i18n";

export function Layout({ route: c, children: r }) {
  const { panel: o, catalog } = useStore();
  // لين يوصل الكتالوج نحجز ارتفاع الشاشة عشان الفوتر ما يقفز من الأعلى للأسفل لما يظهر المحتوى
  const loading = catalog?.status !== "ready";
  return (
    <>
      <div
        style={{
          display: "contents",
        }}
        inert={o !== null}
      >
        <a
          href="#main"
          onClick={(f) => {
            f.preventDefault();
            document.getElementById("main")?.focus();
          }}
          className="sr-only focus:not-sr-only focus:absolute focus:top-2 focus:right-2 z-[70] btn btn-sm"
        >
          {t("تخطَّ إلى المحتوى")}
        </a>
        <Header route={c} />
        <main id="main" tabIndex={-1} className={`outline-none${loading ? " min-h-[100svh]" : ""}`}>
          <TopLoader route={c} />
          {r}
        </main>
        <Footer />
        <WhatsAppButton />
      </div>
      <MenuDrawer route={c} />
      <CartDrawer />
    </>
  );
}
