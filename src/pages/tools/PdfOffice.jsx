import { useEffect, useState } from "react";
import { useHandoff } from "./handoff";
import { PDF_HUB, PDF_TOOLS } from "../../../shared/tools";
import { ToolShell } from "./ToolShell";
import { baseName, downloadBlob, formatBytes } from "./pdf/engine";
import { ErrorNote, FileDrop, ResultCard } from "./pdf/ui";
import { translate as t } from "../../lib/i18n";

const META = PDF_TOOLS.find((t) => t.slug === "office");
const MAX_BYTES = 25 * 1024 * 1024;
const ACCEPT = ".doc,.docx,.ppt,.pptx,.xls,.xlsx,.odt,.odp,.ods,.rtf";
const EXT = /\.(docx?|pptx?|xlsx?|odt|odp|ods|rtf)$/i;

// Word / PowerPoint / Excel إلى PDF. الوحيدة بين أدوات PDF اللي ترفع الملف للسيرفر (يُمسح بعد التحويل)
export default function PdfOffice() {
  const [available, setAvailable] = useState(null);
  const [file, setFile] = useState(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState(null);

  useEffect(() => {
    fetch("/api/convert/status")
      .then((r) => r.json())
      .then((d) => setAvailable(Boolean(d.available)))
      .catch(() => setAvailable(false));
  }, []);

  const choose = ([f]) => {
    setError("");
    setResult(null);
    if (!EXT.test(f.name)) return setError(t("اختر ملف Word أو PowerPoint أو Excel."));
    if (f.size > MAX_BYTES) return setError(t("الملف أكبر من {v0}.", { v0: formatBytes(MAX_BYTES) }));
    setFile(f);
  };

  const run = async () => {
    setError("");
    setResult(null);
    setBusy(true);
    try {
      const res = await fetch("/api/convert/to-pdf", {
        method: "POST",
        headers: { "Content-Type": "application/octet-stream", "X-File-Name": encodeURIComponent(file.name) },
        body: file,
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data.error || t("ما قدرنا نحوّل الملف، جرّب مرة ثانية."));
      }
      setResult(await res.blob());
    } catch (e) {
      setError(e.message || t("صار خطأ، جرّب مرة ثانية."));
    } finally {
      setBusy(false);
    }
  };

  useHandoff(choose);
  return (
    <ToolShell meta={META} parent={PDF_HUB} privacy="upload">
      <div className="grid gap-5">
        <p className="panel !rounded-[18px] p-4 m-0 text-[15px]" role="note">
          <b>{t("تنبيه خصوصية:")}</b> {t("هذي الأداة الوحيدة اللي ترفع ملفك لسيرفرنا عشان يتحوّل. يُمسح فور ما يخلص التحويل، وما نحفظه ولا نقرأه. لو ملفك حساس، استخدم برنامج في جهازك.")}
        </p>
        {available === false && <ErrorNote>{t("أداة التحويل غير متاحة حاليًا. جرّب بعد شوي، أو تواصل معنا ونحوّل لك الملف.")}</ErrorNote>}
        {available !== false && (
          <>
            {!file ? (
              <FileDrop accept={ACCEPT} onFiles={choose} title={t("اضغط واختر ملف Word أو PowerPoint أو Excel")} hint={t("ملف واحد · لين {v0}", { v0: formatBytes(MAX_BYTES) })} />
            ) : (
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-[16px] border-2 border-ink bg-card p-3">
                <span className="min-w-0">
                  <span className="block truncate font-bold" dir="auto">{file.name}</span>
                  <span className="text-[14px] text-ink-soft">{formatBytes(file.size)}</span>
                </span>
                <button type="button" className="btn btn-sm btn-paper" disabled={busy} onClick={() => { setFile(null); setResult(null); setError(""); }}>
                  {t("غيّر الملف")}
                </button>
              </div>
            )}
            <ErrorNote>{error}</ErrorNote>
            {file && busy && <p className="panel !rounded-[18px] !shadow-none p-4 m-0 font-bold" role="status">{t("جاري التحويل… ممكن ياخذ نصف دقيقة")}</p>}
            {file && !busy && !result && (
              <div>
                <button type="button" className="btn btn-pink" onClick={run}>
                  {t("حوّل إلى PDF")}
                </button>
              </div>
            )}
            {result && (
              <ResultCard title={t("تم التحويل")} onDownload={() => downloadBlob(result, `${baseName(file.name)}.pdf`)} downloadLabel={t("نزّل الملف")} onReset={() => { setFile(null); setResult(null); }}>
                <p className="m-0">{t("الحجم: {size}. افتحه وتأكد من الخطوط والجداول قبل الطباعة.", { size: formatBytes(result.size) })}</p>
              </ResultCard>
            )}
          </>
        )}
      </div>
    </ToolShell>
  );
}
