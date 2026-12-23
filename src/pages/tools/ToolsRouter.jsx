import { Suspense, lazy } from "react";
import NotFound from "./NotFoundTool";
import { translate as t } from "../../lib/i18n";

// كل أداة تنحمّل لحالها، فمكتباتها (pdf-lib وpdf.js وغيرها) ما تبطّئ المتجر
const ToolsHome = lazy(() => import("./ToolsHome"));
const CoverMaker = lazy(() => import("./CoverMaker"));
const CvMaker = lazy(() => import("./CvMaker"));
const ReportMaker = lazy(() => import("./ReportMaker"));
const ImageTool = lazy(() => import("./ImageTool"));
const SignatureTool = lazy(() => import("./SignatureTool"));
const WordSign = lazy(() => import("./WordSign"));
const SvgTool = lazy(() => import("./SvgTool"));
const WordCount = lazy(() => import("./WordCount"));
const QrTool = lazy(() => import("./QrTool"));
const PdfHub = lazy(() => import("./PdfHub"));
const PdfImages = lazy(() => import("./PdfImages"));
const PdfMerge = lazy(() => import("./PdfMerge"));
const PdfSplit = lazy(() => import("./PdfSplit"));
const PdfCompress = lazy(() => import("./PdfCompress"));
const PdfOffice = lazy(() => import("./PdfOffice"));
const PdfToImages = lazy(() => import("./PdfToImages"));
const PdfRotate = lazy(() => import("./PdfPages").then((m) => ({ default: m.PdfRotate })));
const PdfDelete = lazy(() => import("./PdfPages").then((m) => ({ default: m.PdfDelete })));
const PdfOrganize = lazy(() => import("./PdfPages").then((m) => ({ default: m.PdfOrganize })));
const PdfNumbers = lazy(() => import("./PdfStamp").then((m) => ({ default: m.PdfNumbers })));
const PdfWatermark = lazy(() => import("./PdfStamp").then((m) => ({ default: m.PdfWatermark })));
const PdfSign = lazy(() => import("./PdfSign"));
const PdfProtect = lazy(() => import("./PdfLock").then((m) => ({ default: m.PdfProtect })));
const PdfUnlock = lazy(() => import("./PdfLock").then((m) => ({ default: m.PdfUnlock })));

const PAGES = {
  "/tools": ToolsHome,
  "/tools/cover": CoverMaker,
  "/tools/cv": CvMaker,
  "/tools/report": ReportMaker,
  "/tools/image": ImageTool,
  "/tools/signature": SignatureTool,
  "/tools/svg": SvgTool,
  "/tools/words": WordCount,
  "/tools/qr": QrTool,
  "/tools/pdf": PdfHub,
  "/tools/pdf/images": PdfImages,
  "/tools/pdf/merge": PdfMerge,
  "/tools/pdf/split": PdfSplit,
  "/tools/pdf/compress": PdfCompress,
  "/tools/pdf/office": PdfOffice,
  "/tools/pdf/to-images": PdfToImages,
  "/tools/pdf/rotate": PdfRotate,
  "/tools/pdf/delete": PdfDelete,
  "/tools/pdf/organize": PdfOrganize,
  "/tools/pdf/page-numbers": PdfNumbers,
  "/tools/pdf/watermark": PdfWatermark,
  "/tools/pdf/sign": PdfSign,
  "/tools/pdf/sign-word": WordSign,
  "/tools/pdf/protect": PdfProtect,
  "/tools/pdf/unlock": PdfUnlock,
};

export default function ToolsRouter({ path }) {
  const Page = PAGES[path.replace(/\/+$/, "")] ?? NotFound;
  return (
    <Suspense fallback={<div className="min-h-[100svh] grid place-items-start justify-items-center pt-24"><p className="lead m-0">{t("جاري تحميل الأداة…")}</p></div>}>
      <Page />
    </Suspense>
  );
}
