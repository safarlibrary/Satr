import { noteToolError } from "../../lib/toolEvents";
import { useState } from "react";
import { useHandoff } from "./handoff";
import { Eye, EyeOff } from "lucide-react";
import { PDF_HUB, PDF_TOOLS } from "../../../shared/tools";
import { ToolShell } from "./ToolShell";
import { baseName, downloadBlob, formatBytes, isPdf, MAX_TOTAL_BYTES } from "./pdf/engine";
import { ErrorNote, FileDrop, ProgressPanel, ResultCard } from "./pdf/ui";
import { translate as t } from "../../lib/i18n";

// ملف واحد بدون pdf-lib (لأن الملف المقفول ما ينفتح فيه)
function useRawPdf() {
  const [file, setFile] = useState(null);
  const [error, setError] = useState("");
  const choose = async ([f]) => {
    setError("");
    if (!isPdf(f)) return setError(t("اختر ملف PDF."));
    if (f.size > MAX_TOTAL_BYTES) return setError(t("الملف أكبر من {v0}.", { v0: formatBytes(MAX_TOTAL_BYTES) }));
    setFile({ name: f.name, size: f.size, bytes: new Uint8Array(await f.arrayBuffer()) });
  };
  return { file, error, setError, choose, reset: () => (setFile(null), setError("")) };
}

function PasswordField({ id, label, value, onChange, autoComplete }) {
  const [show, setShow] = useState(false);
  return (
    <div className="grid gap-1.5">
      <label htmlFor={id} className="label">{label}</label>
      <div className="flex gap-2">
        <input id={id} className="field flex-1 min-w-0" dir="ltr" type={show ? "text" : "password"} autoComplete={autoComplete} value={value} onChange={(e) => onChange(e.target.value)} />
        <button type="button" className="btn btn-sm btn-paper" aria-label={show ? t("إخفاء كلمة السر") : t("إظهار كلمة السر")} aria-pressed={show} onClick={() => setShow(!show)}>
          {show ? <EyeOff size={18} aria-hidden="true" /> : <Eye size={18} aria-hidden="true" />}
        </button>
      </div>
    </div>
  );
}

function LockTool({ mode }) {
  const protect = mode === "protect";
  const META = PDF_TOOLS.find((t) => t.slug === mode);
  const { file, error, setError, choose, reset } = useRawPdf();
  useHandoff(choose);
  const [pass, setPass] = useState("");
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState(null);

  const start = () => {
    reset();
    setPass("");
    setResult(null);
  };

  const run = async () => {
    setError("");
    setResult(null);
    if (protect && pass.length < 4) return setError(t("اكتب كلمة سر من ٤ خانات أو أكثر."));
    setBusy(true);
    const q = await import("./pdf/qpdf");
    try {
      const locked = q.isEncrypted(file.bytes);
      if (protect && locked) return setError(t("الملف عليه كلمة سر أصلًا. افكّها أول من أداة «فك كلمة سر PDF»."));
      if (!protect && !locked) return setError(t("الملف هذا ما عليه كلمة سر، تقدر تفتحه عادي."));
      const out = protect ? await q.protectPdf(file.bytes, pass) : await q.unlockPdf(file.bytes, pass);
      setResult({ blob: new Blob([out], { type: "application/pdf" }), name: `${baseName(file.name)}${protect ? t("-مقفول") : t("-مفتوح")}.pdf` });
    } catch (e) {
      noteToolError(e);
      setError(e instanceof q.PdfPasswordError ? t("كلمة السر غلط. تأكد منها وجرّب مرة ثانية.") : t("ما قدرنا نعالج الملف. ممكن يكون تالف أو بتشفير غير مدعوم."));
    } finally {
      setBusy(false);
    }
  };

  return (
    <ToolShell meta={META} parent={PDF_HUB}>
      <div className="grid gap-5">
        {!file ? (
          <FileDrop accept="application/pdf,.pdf" onFiles={(f) => { setResult(null); choose(f); }} title={t("اضغط واختر ملف PDF (أو اسحبه هنا)")} hint={t("ملف واحد · لين {v0}", { v0: formatBytes(MAX_TOTAL_BYTES) })} />
        ) : (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-[16px] border-2 border-ink bg-card p-3">
            <span className="min-w-0">
              <span className="block truncate font-bold" dir="auto">{file.name}</span>
              <span className="text-[14px] text-ink-soft">{formatBytes(file.size)}</span>
            </span>
            <button type="button" className="btn btn-sm btn-paper" disabled={busy} onClick={start}>{t("غيّر الملف")}</button>
          </div>
        )}
        <ErrorNote>{error}</ErrorNote>

        {file && !result && (
          <form className="grid gap-4" onSubmit={(e) => { e.preventDefault(); run(); }}>
            <PasswordField id="pdf-pass" label={protect ? t("كلمة السر الجديدة") : t("كلمة سر الملف (لو الملف ينفتح عندك بدون كلمة سر اتركها فاضية)")} value={pass} onChange={setPass} autoComplete={protect ? "new-password" : "current-password"} />
            {protect && <p className="m-0 text-[14px] text-ink-soft">{t("احفظها زين: لو نسيتها ما فيه طريقة نرجّع الملف. التشفير AES-256.")}</p>}
            {busy ? (
              <ProgressPanel label={protect ? t("جاري قفل الملف…") : t("جاري فك القفل…")} value={0.5} />
            ) : (
              <div>
                <button type="submit" className="btn btn-pink">{protect ? t("اقفل الملف") : t("فك كلمة السر")}</button>
              </div>
            )}
          </form>
        )}

        {result && (
          <ResultCard title={protect ? t("قفلناه!") : t("انفتح!")} onDownload={() => downloadBlob(result.blob, result.name)} onReset={start}>
            <p className="m-0">{protect ? t("الملف ما ينفتح إلا بكلمة السر") : t("الملف الحين ينفتح بدون كلمة سر")}</p>
            <p className="m-0 text-[14px] text-ink-soft">{t("الحجم: {size}", { size: formatBytes(result.blob.size) })}</p>
          </ResultCard>
        )}
      </div>
    </ToolShell>
  );
}

export const PdfProtect = () => <LockTool mode="protect" />;
export const PdfUnlock = () => <LockTool mode="unlock" />;
