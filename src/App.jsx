import { useEffect } from "react";
import { Layout } from "./components/Layout";
import { track } from "./lib/tracking";
import { recordVisit } from "./lib/visits";
import { startBehavior } from "./lib/behavior";
import { Suspense, lazy } from "react";
import { isToolsPath, useRoute } from "./lib/router";
import { useStore } from "./lib/store";
import { translate, useLang } from "./lib/i18n";
import { HomePage } from "./pages/Home";
import { ProductPage } from "./pages/Product";
import { ShopPage } from "./pages/Shop";

export function App() {
  const c = useRoute();
  const { lang, t } = useLang();
  const [r, o = ""] = c.split("?");
  useEffect(() => {
    track("page_view");
    recordVisit(r);
  }, [r]);
  useEffect(() => startBehavior(), []);
  return (
    <Layout key={lang} route={r}>
      <Suspense fallback={<Loading />}>
        <Routes key={lang} path={r} query={new URLSearchParams(o)} />
      </Suspense>
    </Layout>
  );
}

const CheckoutPage = lazy(() => import("./pages/Checkout").then((m) => ({ default: m.CheckoutPage })));
const NotFoundPage = lazy(() => import("./pages/NotFound").then((m) => ({ default: m.NotFoundPage })));
const ContactPage = lazy(() => import("./pages/Info").then((m) => ({ default: m.ContactPage })));
const ReturnsPage = lazy(() => import("./pages/Info").then((m) => ({ default: m.ReturnsPage })));
const AccountPage = lazy(() => import("./pages/Account").then((m) => ({ default: m.AccountPage })));
const PayPage = lazy(() => import("./pages/Pay").then((m) => ({ default: m.PayPage })));
const ReceiptDemo = lazy(() => import("./pages/ReceiptDemo").then((m) => ({ default: m.ReceiptDemo })));
const DemoPayPage = lazy(() => import("./pages/DemoPay").then((m) => ({ default: m.DemoPayPage })));
const PrintPage = lazy(() => import("./pages/Print").then((m) => ({ default: m.PrintPage })));
const AdminPage = lazy(() => import("./pages/admin/AdminPage").then((m) => ({ default: m.AdminPage })));
const TrackPage = lazy(() => import("./pages/Track").then((m) => ({ default: m.TrackPage })));
const SchoolListPage = lazy(() => import("./pages/SchoolList").then((m) => ({ default: m.SchoolListPage })));
const OrderPage = lazy(() => import("./pages/Order").then((m) => ({ default: m.OrderPage })));
const ToolsRouter = lazy(() => import("./pages/tools/ToolsRouter"));

// مكان الانتظار يحجز ارتفاع الشاشة عشان الفوتر ما يقفز لما توصل الصفحة
function Loading() {
  return (
    <div className="min-h-[100svh] grid place-items-start justify-items-center pt-24">
      <p className="lead m-0">{translate("جاري التحميل…")}</p>
    </div>
  );
}

function Routes({ path: c, query: r }) {
  const { categories: o } = useStore();
  // أدوات الطالب: تنحمّل بس لما يفتحها الطالب
  if (isToolsPath(c)) {
    return (
      <Suspense fallback={<Loading />}>
        <ToolsRouter path={c} />
      </Suspense>
    );
  }
  if (c === "/") {
    return <HomePage />;
  }
  if (c === "/shop" || c.startsWith("/shop/")) {
    const f = c === "/shop" ? r.get("c") : decodeURIComponent(c.slice(6));
    const g = o.some((m) => m.id === f) ? f : null;
    return <ShopPage key={g ?? "all"} initialCategory={g} />;
  }
  if (c.startsWith("/product/")) {
    return <ProductPage id={decodeURIComponent(c.slice(9))} />;
  } else if (c === "/school-list") {
    return <SchoolListPage />;
  } else if (c === "/checkout") {
    return <CheckoutPage />;
  } else if (c === "/track" || c.startsWith("/track/")) {
    const number = decodeURIComponent(c.slice(7));
    return <TrackPage key={number} prefill={number} />;
  } else if (c.startsWith("/order/")) {
    return <OrderPage number={decodeURIComponent(c.slice(7))} />;
  } else if (c === "/print") {
    return <PrintPage />;
  } else if (c.startsWith("/pay/")) {
    return <PayPage code={decodeURIComponent(c.slice(5))} />;
  } else if (c === "/demo-pay") {
    return <DemoPayPage />;
  } else if (c === "/receipt") {
    return <ReceiptDemo />;
  } else if (c === "/account") {
    return <AccountPage />;
  } else if (c === "/returns") {
    return <ReturnsPage />;
  } else if (c === "/contact") {
    return <ContactPage />;
  } else if (c === "/admin") {
    return <AdminPage />;
  } else {
    return <NotFoundPage />;
  }
}
