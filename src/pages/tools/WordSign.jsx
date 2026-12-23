import { useEffect, useRef, useState } from "react";
import { PDF_HUB, PDF_TOOLS } from "../../../shared/tools";
import { ToolShell } from "./ToolShell";
import { setHandoff, setSignatureHandoff, useHandoff } from "./handoff";
import { SignatureInput } from "./pdf/SignatureInput";
import { baseName, downloadBlob, formatBytes, num } from "./pdf/engine";
import { ErrorNote, FileDrop, ResultCard } from "./pdf/ui";
import { isDocx, openDocx, signDocxAt } from "./word/docxSign";
import { WordPreview } from "./word/WordPreview";
import { navigate } from "../../lib/router";
import { translate as t } from "../../lib/i18n";

const META = PDF_TOOLS.find((x) => x.slug === "sign-word");
const MAX_BYTES = 25 * 1024 * 1024;
const SUGGESTED = ["التوقيع", "توقيع", "Signature", "Signed"];

// توقيع ملف Word: نسخة Word تنعمل داخل الجهاز (يشوف الملف ويسحب التوقيع لمكانه)،
// ونسخة PDF تتحوّل في السيرفر (يُمسح الملف فورًا) وبعدها يحط التوقيع بالسحب في «توقيع PDF».
export default function WordSign() {
  const [file, setFile] = useState(null);
  const [opened, setOpened] = useState(null);
  const [output, setOutput] = useState("word");
  const [sig, setSig] = useState(null);
  const [widthCm, setWidthCm] = useState(4);
  const [pos, setPos] = useState(null);
  const [word, setWord] = useState("التوقيع");
  const [near, setNear] = useState("below");
  const [hits, setHits] = useState(null);
  const [hitNo, setHitNo] = useState(0);
  const preview = useRef(null);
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
      setPos(null);
      setHits(null);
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

  useEffect(() => setResult(null), [output, sig, pos, widthCm]);

  // أول ما يجهز التوقيع: نحطه تحت كلمة «التوقيع» لو موجودة، وإلا تحت آخر صفحة. بعدها يسحبه لمكانه.
  useEffect(() => {
    if (!sig || pos || output !== "word") return;
    let tries = 0;
    const id = setInterval(() => {
      const api = preview.current;
      tries++;
      if (!api || tries > 40) return clearInterval(id);
      for (const w of SUGGESTED) {
        const found = api.find(w);
        if (found.length) {
          clearInterval(id);
          setWord(w);
          setHits(found);
          setHitNo(0);
          return api.placeAt(found[0], "below");
        }
      }
      const d = api.defaultPos();
      if (d) {
        clearInterval(id);
        setPos(d);
      }
    }, 250);
    return () => clearInterval(id);
  }, [sig, pos, output]);

  const search = () => {
    const found = preview.current?.find(word) ?? [];
    setHits(found);
    setHitNo(0);
    if (found[0]) preview.current.placeAt(found[0], near);
  };

  const signWord = () => {
    setError("");
    if (!sig) return setError(t("ارسم توقيعك أول."));
    const at = pos && preview.current?.anchor();
    if (!at) return setError(t("حط التوقيع على الصفحة أول (اضغط مكانه في المعاينة)."));
    try {
      const bytes = signDocxAt(opened, { ...at, png: sig.bytes });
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
                  ? t("يبقى ملف Word تقدر تعدّل عليه. تشوف ملفك وتحط التوقيع بإيدك في أي مكان. كله داخل جهازك بدون رفع.")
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
                <p className="m-0 label">{t("٣. حط التوقيع مكانه: اضغط على الصفحة أو اسحب التوقيع")}</p>
                {!sig && <p className="m-0 text-[14px] text-ink-soft">{t("ارسم توقيعك فوق، وبعدها يطلع على الصفحة وتسحبه لمكانه.")}</p>}
                <div className="rounded-[16px] border-2 border-ink bg-card p-3 grid gap-2">
                  <label htmlFor="ws-word" className="font-bold">{t("أو حطه عند كلمة في الملف")}</label>
                  <div className="flex flex-wrap gap-2">
                    <input id="ws-word" className="field flex-1 min-w-[140px]" dir="auto" value={word} onChange={(e) => setWord(e.target.value)} onKeyDown={(e) => e.key === "Enter" && search()} placeholder={t("مثل: التوقيع أو Signature")} />
                    <button type="button" className="btn btn-sm btn-paper !min-h-10" disabled={!word.trim() || !sig} onClick={search}>{t("حطه عندها")}</button>
                  </div>
                  <div role="group" aria-label={t("مكان التوقيع من الكلمة")} className="flex flex-wrap gap-2">
                    <button type="button" className="chip" aria-pressed={near === "below"} onClick={() => { setNear("below"); hits?.[hitNo] && preview.current.placeAt(hits[hitNo], "below"); }}>{t("تحتها")}</button>
                    <button type="button" className="chip" aria-pressed={near === "beside"} onClick={() => { setNear("beside"); hits?.[hitNo] && preview.current.placeAt(hits[hitNo], "beside"); }}>{t("جنبها")}</button>
                  </div>
                  {hits && hits.length === 0 && <p className="m-0 text-[14px] text-[#b0354f]" role="status">{t("ما لقينا الكلمة في الملف. اكتبها مثل ما هي، أو اضغط مكان التوقيع في الصفحة.")}</p>}
                  {hits && hits.length > 1 && (
                    <div className="flex flex-wrap items-center gap-2 text-[14px]" role="status">
                      <span>{t("لقيناها {v0} مرات، هذي رقم {v1}.", { v0: num(hits.length), v1: num(hitNo + 1) })}</span>
                      <button type="button" className="btn btn-sm btn-paper !min-h-9" onClick={() => { const k = (hitNo + 1) % hits.length; setHitNo(k); preview.current.placeAt(hits[k], near); }}>{t("المكان اللي بعده")}</button>
                    </div>
                  )}
                </div>
                <WordPreview opened={opened} sig={sig} widthCm={widthCm} pos={pos ?? { x: -9999, y: -9999 }} onPos={setPos} apiRef={preview} />
                <label className="grid gap-1.5 font-bold">
                  {t("عرض التوقيع: {v0} سم", { v0: num(widthCm) })}
                  <input type="range" min={2} max={9} step={0.5} value={widthCm} onChange={(e) => setWidthCm(Number(e.target.value))} className="w-full accent-[var(--color-leaf)]" />
                </label>
                <p className="m-0 text-[13px] text-ink-soft">{t("المعاينة قريبة من شكل الوورد بس مو مطابقة ١٠٠٪ (الخطوط وتقسيم الأسطر ممكن يختلفون شوي). التوقيع ينربط بالفقرة اللي حطيته عندها، فيبقى عند نفس الكلام.")}</p>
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
                  <button type="button" className="btn btn-pink" disabled={!sig || !pos} onClick={signWord}>{t("وقّع الملف")}</button>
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
