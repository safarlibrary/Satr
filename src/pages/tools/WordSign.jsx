import { useEffect, useMemo, useState } from "react";
import { PDF_HUB, PDF_TOOLS } from "../../../shared/tools";
import { ToolShell } from "./ToolShell";
import { setHandoff, setSignatureHandoff, useHandoff } from "./handoff";
import { SignatureInput } from "./pdf/SignatureInput";
import { CHECKER } from "./SignatureTool";
import { baseName, downloadBlob, formatBytes, num } from "./pdf/engine";
import { ErrorNote, FileDrop, ResultCard } from "./pdf/ui";
import { findText, isDocx, openDocx, signDocx, SUGGESTED } from "./word/docxSign";
import { navigate } from "../../lib/router";
import { translate as t } from "../../lib/i18n";

const META = PDF_TOOLS.find((x) => x.slug === "sign-word");
const MAX_BYTES = 25 * 1024 * 1024;
const PLACES = [
  { id: "below", name: "تحت السطر" },
  { id: "beside", name: "جنب الكلمة" },
  { id: "replace", name: "مكان الكلمة" },
];
const ALIGNS = [
  { id: "auto", name: "نفس محاذاة السطر" },
  { id: "right", name: "يمين" },
  { id: "center", name: "وسط" },
  { id: "left", name: "يسار" },
];

// توقيع ملف Word: نسخة Word تنعمل داخل الجهاز (نحط التوقيع عند كلمة يختارها الطالب)،
// ونسخة PDF تتحوّل في السيرفر (يُمسح الملف فورًا) وبعدها يحط التوقيع بالسحب في «توقيع PDF».
export default function WordSign() {
  const [file, setFile] = useState(null);
  const [opened, setOpened] = useState(null);
  const [output, setOutput] = useState("word");
  const [sig, setSig] = useState(null);
  const [query, setQuery] = useState("");
  const [pick, setPick] = useState(0);
  const [place, setPlace] = useState("below");
  const [align, setAlign] = useState("auto");
  const [widthCm, setWidthCm] = useState(4.5);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState(null);
  const [convertOk, setConvertOk] = useState(null);

  const reset = () => {
    setFile(null);
    setOpened(null);
    setResult(null);
    setError("");
  };

  const choose = async ([f]) => {
    setError("");
    setResult(null);
    if (!/\.(docx?|rtf|odt)$/i.test(f.name)) return setError(t("اختر ملف Word (docx)."));
    if (f.size > MAX_BYTES) return setError(t("الملف أكبر من {v0}.", { v0: formatBytes(MAX_BYTES) }));
    setFile(f);
    setOpened(null);
    if (!isDocx(f)) {
      setOutput("pdf");
      return;
    }
    try {
      const o = openDocx(new Uint8Array(await f.arrayBuffer()));
      setOpened(o);
      const first = SUGGESTED.find((w) => findText(o, w, 1).length);
      setQuery(first ?? "");
      setPick(0);
    } catch {
      setOutput("pdf");
      setError(t("ما قدرنا نقرأ الملف كـ Word. تقدر تحوّله PDF وتوقّعه."));
    }
  };
  useHandoff(choose, (f) => /\.(docx?|rtf|odt)$/i.test(f.name));

  useEffect(() => {
    if (output !== "pdf" || convertOk !== null) return;
    fetch("/api/convert/status")
      .then((r) => r.json())
      .then((d) => setConvertOk(Boolean(d.available)))
      .catch(() => setConvertOk(false));
  }, [output, convertOk]);

  const matches = useMemo(() => (opened && query.trim() ? findText(opened, query) : []), [opened, query]);
  const match = matches[Math.min(pick, matches.length - 1)] ?? null;
  useEffect(() => setResult(null), [output, sig, query, pick, place, align, widthCm]);

  const signWord = () => {
    setError("");
    if (!sig) return setError(t("ارسم توقيعك أول."));
    if (!match) return setError(t("اكتب كلمة موجودة في الملف عشان نحط التوقيع عندها."));
    try {
      const bytes = signDocx(opened, { match, place, align, widthCm, png: sig.bytes, ratio: sig.ratio });
      setResult(new Blob([bytes], { type: "application/vnd.openxmlformats-officedocument.wordprocessingml.document" }));
    } catch {
      setError(t("ما قدرنا نحط التوقيع في هذا الملف. جرّب نسخة PDF."));
    }
  };

  const toPdf = async () => {
    setError("");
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
      const pdf = new File([await res.blob()], `${baseName(file.name)}.pdf`, { type: "application/pdf" });
      setHandoff([pdf]);
      if (sig) setSignatureHandoff({ bytes: sig.bytes, ratio: sig.ratio });
      navigate("/tools/pdf/sign");
    } catch (e) {
      setError(e.message || t("صار خطأ، جرّب مرة ثانية."));
      setBusy(false);
    }
  };

  // معاينة تقريبية: السطر اللي فيه الكلمة ومكان التوقيع منه (مو شكل الصفحة بالضبط)
  const sigImg = sig && <img src={sig.url} alt={t("توقيعك")} className="inline-block align-middle" style={{ width: `${Math.round(widthCm * 22)}px`, maxWidth: "100%" }} />;
  const preview = match && (
    <div className="rounded-[14px] border-2 border-ink bg-white p-3 text-[15px] leading-8 grid gap-1" dir="auto" aria-label={t("معاينة مكان التوقيع")}>
      <p className="m-0 break-words">
        {match.line.slice(0, match.start)}
        {place === "replace" ? sigImg ?? <mark className="bg-butter">{t("التوقيع هنا")}</mark> : <mark className="bg-butter px-0.5">{match.match}</mark>}
        {place === "beside" && (match.line.slice(match.end).match(/^[\s:：\-–]*/)?.[0] ?? "")}
        {place === "beside" && (sigImg ?? <mark className="bg-butter">{t("التوقيع هنا")}</mark>)}
        {place === "beside" ? match.line.slice(match.end).replace(/^[\s:：\-–]*/, "") : match.line.slice(match.end)}
      </p>
      {place === "below" && (
        <div style={{ textAlign: align === "auto" ? "start" : align }} dir={align === "auto" ? "auto" : "ltr"}>
          {sigImg ?? <mark className="bg-butter">{t("التوقيع هنا")}</mark>}
        </div>
      )}
    </div>
  );

  return (
    <ToolShell meta={META} parent={PDF_HUB}>
      <div className="grid gap-5">
        {!file ? (
          <FileDrop accept=".docx,.doc,.rtf,.odt" onFiles={choose} title={t("اضغط واختر ملف Word (أو اسحبه هنا)")} hint={t("ملف واحد · لين {v0}", { v0: formatBytes(MAX_BYTES) })} />
        ) : (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-[16px] border-2 border-ink bg-card p-3">
            <span className="min-w-0 break-all font-bold" dir="auto">{file.name}</span>
            <button type="button" className="btn btn-sm btn-paper !min-h-10" disabled={busy} onClick={reset}>{t("غيّر الملف")}</button>
          </div>
        )}
        <ErrorNote>{error}</ErrorNote>

        {file && (
          <>
            <fieldset className="border-0 p-0 m-0 grid gap-2">
              <legend className="label">{t("١. وش تبغى ينزل لك؟")}</legend>
              <div className="flex flex-wrap gap-2">
                <button type="button" className="chip" aria-pressed={output === "word"} disabled={!opened} onClick={() => setOutput("word")}>{t("ملف Word موقّع")}</button>
                <button type="button" className="chip" aria-pressed={output === "pdf"} onClick={() => setOutput("pdf")}>{t("ملف PDF موقّع")}</button>
              </div>
              <p className="m-0 text-[14px] text-ink-soft">
                {output === "word"
                  ? t("يبقى ملف Word تقدر تعدّل عليه، والتوقيع ينحط عند كلمة تختارها. كله داخل جهازك بدون رفع.")
                  : t("نحوّل الملف PDF، وبعدها تسحب التوقيع لأي مكان في الصفحة أو نحطه عند كلمة.")}
              </p>
              {!opened && output === "pdf" && <p className="m-0 text-[14px] text-ink-soft">{t("نسخة Word تحتاج ملف docx. الملفات القديمة (doc) تنفع PDF بس.")}</p>}
            </fieldset>

            <div className="grid gap-2">
              <p className="m-0 label">{t("٢. توقيعك")}</p>
              <SignatureInput sig={sig} onChange={setSig} />
            </div>

            {output === "word" && opened && (
              <div className="grid gap-3">
                <p className="m-0 label">{t("٣. وين التوقيع؟")}</p>
                <label className="grid gap-1.5 font-bold" htmlFor="ws-word">
                  {t("الكلمة اللي يجي عندها التوقيع")}
                  <input id="ws-word" className="field" dir="auto" value={query} onChange={(e) => { setQuery(e.target.value); setPick(0); }} placeholder={t("مثل: التوقيع أو Signature")} />
                </label>
                {query.trim() && matches.length === 0 && <p className="m-0 text-[14px] text-[#b0354f]" role="status">{t("ما لقينا الكلمة في الملف. اكتبها مثل ما هي مكتوبة فيه، أو اكتب في ملفك [توقيع] مكان ما تبغاه واختر «مكان الكلمة».")}</p>}
                {matches.length > 1 && (
                  <fieldset className="border-0 p-0 m-0 grid gap-2">
                    <legend className="text-[14px] font-bold">{t("لقيناها {v0} مرات، اختر وحدة:", { v0: num(matches.length) })}</legend>
                    <div className="grid gap-2 max-h-[240px] overflow-y-auto">
                      {matches.map((m, i) => (
                        <button key={`${m.pi}-${m.start}`} type="button" className="chip !justify-start !text-start !whitespace-normal !h-auto !py-2" aria-pressed={i === pick} onClick={() => setPick(i)} dir="auto">
                          <span className="break-words">…{m.before}<b className="bg-butter px-0.5">{m.match}</b>{m.after}…</span>
                        </button>
                      ))}
                    </div>
                  </fieldset>
                )}
                {match && (
                  <>
                    <div role="group" aria-label={t("مكان التوقيع من الكلمة")} className="flex flex-wrap gap-2">
                      {PLACES.map((p) => (
                        <button key={p.id} type="button" className="chip" aria-pressed={place === p.id} onClick={() => { setPlace(p.id); if (p.id !== "below" && widthCm > 4) setWidthCm(3.5); }}>{t(p.name)}</button>
                      ))}
                    </div>
                    {place === "below" && (
                      <div role="group" aria-label={t("محاذاة التوقيع")} className="flex flex-wrap gap-2">
                        {ALIGNS.map((a) => (
                          <button key={a.id} type="button" className="chip" aria-pressed={align === a.id} onClick={() => setAlign(a.id)}>{t(a.name)}</button>
                        ))}
                      </div>
                    )}
                    <label className="grid gap-1.5 font-bold">
                      {t("عرض التوقيع: {v0} سم", { v0: num(widthCm) })}
                      <input type="range" min={2} max={9} step={0.5} value={widthCm} onChange={(e) => setWidthCm(Number(e.target.value))} className="w-full accent-[var(--color-leaf)]" />
                    </label>
                    <div className="rounded-[16px] p-2" style={CHECKER}>{preview}</div>
                    <p className="m-0 text-[13px] text-ink-soft">{t("المعاينة توضّح مكان التوقيع من الكلمة، وشكل الصفحة الفعلي يطلع في الملف.")}</p>
                  </>
                )}
              </div>
            )}

            {output === "pdf" && (
              <div className="grid gap-3">
                <p className="panel !rounded-[18px] p-4 m-0 text-[15px]" role="note">
                  <b>{t("تنبيه خصوصية:")}</b> {t("عشان يتحوّل PDF، الملف يرتفع لسيرفرنا ويُمسح فور ما يخلص التحويل، وما نحفظه ولا نقرأه. لو ملفك حساس، اختر «ملف Word موقّع» (ما يرتفع).")}
                </p>
                {convertOk === false && <ErrorNote>{t("التحويل لـ PDF غير متاح حاليًا. اختر «ملف Word موقّع»، أو جرّب بعد شوي.")}</ErrorNote>}
              </div>
            )}

            {!result && (
              <div className="sticky bottom-3 z-10">
                {output === "word" ? (
                  <button type="button" className="btn btn-pink" disabled={!sig || !match} onClick={signWord}>{t("وقّع الملف")}</button>
                ) : (
                  <button type="button" className="btn btn-pink" disabled={busy || convertOk === false} onClick={toPdf}>{busy ? t("جاري التحويل…") : t("حوّله PDF وكمّل التوقيع")}</button>
                )}
              </div>
            )}
          </>
        )}

        {result && (
          <ResultCard title={t("تم التوقيع")} onDownload={() => downloadBlob(result, t("{v0}-موقّع.docx", { v0: baseName(file.name) }))} onReset={reset}>
            <p className="m-0">{formatBytes(result.size)}{t(". التوقيع صورة مرسومة وليس توقيعًا إلكترونيًا موثّقًا.")}</p>
          </ResultCard>
        )}
      </div>
    </ToolShell>
  );
}
