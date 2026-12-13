import { useState } from "react";
import { Download } from "lucide-react";
import { saveReceiptPdf } from "./savePdf";
import { translate as t } from "../../lib/i18n";

export function SavePdfButton({ name = "safarlibrary-invoice", className = "btn btn-sm btn-butter justify-center" }) {
  const [state, setState] = useState({ busy: false, error: "" });
  const save = async () => {
    setState({ busy: true, error: "" });
    try {
      await saveReceiptPdf(name);
      setState({ busy: false, error: "" });
    } catch {
      setState({ busy: false, error: t("ما قدرنا نحفظ الفاتورة، جرّب مرة ثانية.") });
    }
  };
  return (
    <>
      <button type="button" className={className} disabled={state.busy} onClick={save}>
        <Download size={18} aria-hidden="true" /> {state.busy ? t("جاري التجهيز…") : t("حفظ الفاتورة PDF")}
      </button>
      {state.error && (
        <p role="alert" className="m-0 text-center text-[14px] font-bold text-[#fff3b0] col-span-full">
          {state.error}
        </p>
      )}
    </>
  );
}
