import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { FileUp, Plus, Sparkles, Trash2 } from "lucide-react";
import "./fonts";
import { CV_TOOL } from "../../../shared/tools";
import { Field } from "../../components/Field";
import { ToolShell } from "./ToolShell";
import { CV_TEMPLATES, CvTemplate } from "./cv/CvTemplates";
import { PAGE_H, PAGE_W, exportPages, frames, safeName } from "./export";
import { aiPost, useAiStatus } from "./ai";
import { ErrorNote } from "./pdf/ui";
import { AtsTemplate } from "./cv/AtsTemplate";
import { parseCv, pdfToLines, textToLines } from "./cv/parse";
import { isPdf } from "./pdf/engine";
import { translate as t, loc } from "../../lib/i18n";
import { toolStep as trackTool, noteToolError } from "../../lib/toolEvents";

const STORAGE_KEY = "satr-cv-v1";
const blankJob = () => ({ title: "", company: "", period: "", details: "" });
const blankEdu = () => ({ degree: "", school: "", period: "" });
const EMPTY = { lang: "ar", name: "", title: "", phone: "", email: "", city: "", links: "", summary: "", skills: "", languages: "", projects: "", certs: "", experience: [blankJob()], education: [blankEdu()] };

function loadSaved() {
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? "null");
    if (saved && typeof saved === "object") return saved;
  } catch {}
  return null;
}


export default function CvMaker() {
  const saved = useRef(loadSaved()).current;
  const [d, setD] = useState({ ...EMPTY, ...(saved?.d ?? {}), experience: saved?.d?.experience?.length ? saved.d.experience : [blankJob()], education: saved?.d?.education?.length ? saved.d.education : [blankEdu()] });
  const [template, setTemplate] = useState(CV_TEMPLATES.some((t) => t.id === saved?.template) ? saved.template : "ats");
  const ats = template === "ats";
  const [pageH, setPageH] = useState(PAGE_H);
  const [tab, setTab] = useState("form");
  const [busy, setBusy] = useState(null);
  const [error, setError] = useState("");
  const [mounted, setMounted] = useState(false);
  const [scale, setScale] = useState(0.45);
  const [overflow, setOverflow] = useState(false);
  const [suggest, setSuggest] = useState(null);
  const [offerRewrite, setOfferRewrite] = useState(false);
  const aiRef = useRef(null);
  const ai = useAiStatus();
  const wrapRef = useRef(null);
  const pageRef = useRef(null);
  const exportRef = useRef(null);

  const set = (key) => (e) => setD((x) => ({ ...x, [key]: e.target.value }));
  const setRow = (key, i, field) => (e) => setD((x) => ({ ...x, [key]: x[key].map((r, k) => (k === i ? { ...r, [field]: e.target.value } : r)) }));
  const addRow = (key, blank) => setD((x) => ({ ...x, [key]: [...x[key], blank()] }));
  const removeRow = (key, i, blank) => setD((x) => ({ ...x, [key]: x[key].length > 1 ? x[key].filter((_, k) => k !== i) : [blank()] }));

  useEffect(() => {
    const t = setTimeout(() => {
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify({ d, template }));
      } catch {}
    }, 400);
    return () => clearTimeout(t);
  }, [d, template]);

  useLayoutEffect(() => {
    const el = wrapRef.current;
    if (!el) return undefined;
    const ro = new ResizeObserver(([entry]) => {
      const w = entry.contentRect.width;
      if (w > 0) setScale(Math.min(1, w / PAGE_W));
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // تنبيه لو المحتوى أطول من صفحة A4
  useLayoutEffect(() => {
    const el = pageRef.current?.firstElementChild;
    if (!el) return;
    if (ats) {
      // قالب ATS يطول حسب المحتوى وينقسم صفحات وقت الطباعة
      setPageH(Math.max(PAGE_H, el.scrollHeight));
      setOverflow(false);
      return;
    }
    setPageH(PAGE_H);
    const inner = [...el.children].some((c) => c.scrollHeight > c.clientHeight + 2 && c.clientHeight > 0 && c.scrollHeight > PAGE_H);
    setOverflow(el.scrollHeight > PAGE_H + 2 || inner);
  }, [d, template, ats]);

  const exportCv = async (kind) => {
    setError("");
    setBusy(kind);
    try {
      setMounted(true);
      await frames();
      const node = exportRef.current?.firstElementChild;
      if (!node) throw new Error("no node");
      await exportPages([node], kind, t("سيرة-{v0}", { v0: safeName(d.name) || t("ذاتية") }));
    } catch (e) {
      noteToolError(e);
      setError(t("ما قدرنا نجهّز الملف على جهازك. جرّب مرة ثانية، أو من جهاز أقوى."));
    } finally {
      setMounted(false);
      setBusy(null);
    }
  };

  // PDF نصي لقالب ATS: نطبع القالب بس، والمستخدم يختار «حفظ كـ PDF»
  const printAts = () => {
    setError("");
    const title = document.title;
    document.title = `CV-${safeName(d.name) || "resume"}`;
    document.body.classList.add("satr-printing");
    const done = () => {
      document.body.classList.remove("satr-printing");
      document.title = title;
      window.removeEventListener("afterprint", done);
    };
    window.addEventListener("afterprint", done);
    try {
      trackTool("done");
      window.print();
    } catch (e) {
      noteToolError(e);
      done();
      setError(t("المتصفح ما سمح بالطباعة. جرّب من Chrome أو Safari."));
    }
  };

  const [importMsg, setImportMsg] = useState("");
  const [pasteOpen, setPasteOpen] = useState(false);
  const [pasteText, setPasteText] = useState("");
  const applyImport = (parsed) => {
    const filled = Object.entries(parsed).filter(([k, v]) => k !== "lang" && (Array.isArray(v) ? v.length : String(v ?? "").trim())).length;
    if (filled < 2) {
      setImportMsg("");
      setError(t("ما قدرنا نقرأ أقسام السيرة. إذا الـ PDF صورة (مصوّر)، الصق النص بدلًا منه."));
      return;
    }
    setD((x) => ({ ...x, ...parsed, experience: parsed.experience ?? x.experience, education: parsed.education ?? x.education }));
    setSuggest(null);
    setPasteOpen(false);
    setImportMsg(t("عبّينا {v0} قسم من سيرتك. راجعها وعدّل اللي تحتاجه.", { v0: filled.toLocaleString(loc()) }));
    setOfferRewrite(true);
  };
  const importFile = async (file) => {
    if (!file) return;
    setError("");
    setImportMsg("");
    if (!isPdf(file)) return setError(t("ارفع السيرة بصيغة PDF، أو الصق نصها."));
    setBusy("import");
    try {
      applyImport(parseCv(await pdfToLines(file)));
    } catch (e) {
      noteToolError(e);
      setError(t("ما قدرنا نقرأ الملف. تأكد إنه PDF سليم، أو الصق النص."));
    } finally {
      setBusy(null);
    }
  };

  // instruction = طلب تعديل على آخر نسخة (مثلًا «خل الملخص أقصر»)
  const askAi = async (instruction = "") => {
    setError("");
    setBusy(instruction ? "revise" : "ai");
    setOfferRewrite(false);
    try {
      const body = instruction && suggest
        ? {
            lang: d.lang,
            instruction,
            draft: { ...suggest, experience: suggest.experience.map((e, i) => ({ job: [d.experience[i]?.title, d.experience[i]?.company].filter(Boolean).join(" | "), bullets: e.bullets })) },
          }
        : {
            lang: d.lang,
            title: d.title,
            summary: d.summary,
            skills: d.skills,
            experience: d.experience.map((j) => ({ title: j.title, company: j.company, period: j.period, details: j.details })),
            projects: d.projects,
            education: d.education,
            certs: d.certs,
          };
      const r = await aiPost("/api/ai/cv", body);
      setSuggest(r);
      requestAnimationFrame(() => aiRef.current?.scrollIntoView({ behavior: "smooth", block: "start" }));
      return true;
    } catch (e) {
      noteToolError(e);
      setError(e.message);
      return false;
    } finally {
      setBusy(null);
    }
  };

  const hasContent = Boolean(d.summary || d.title || d.skills || d.projects || d.experience.some((j) => j.details || j.title) || d.education.some((e) => e.degree));

  return (
    <ToolShell meta={CV_TOOL} privacy="ai">
      <div className="grid gap-6">
        <div role="group" aria-label={t("اختر القالب")} className="flex flex-wrap gap-2.5">
          {CV_TEMPLATES.map((tpl) => (
            <button key={tpl.id} type="button" className="chip" aria-pressed={template === tpl.id} onClick={() => setTemplate(tpl.id)}>
              {t(tpl.name)}
            </button>
          ))}
        </div>

        <div role="group" aria-label={t("لغة السيرة")} className="flex flex-wrap items-center gap-2.5">
          <span className="font-bold text-[15px]">{t("لغة السيرة:")}</span>
          <button type="button" className="chip" aria-pressed={d.lang !== "en"} onClick={() => setD((x) => ({ ...x, lang: "ar" }))}>
            {t("عربي")}
          </button>
          <button type="button" className="chip" aria-pressed={d.lang === "en"} onClick={() => setD((x) => ({ ...x, lang: "en" }))}>
            English
          </button>
        </div>

        <section className="panel p-5 sm:p-6 grid gap-3" aria-labelledby="cv-import">
          <h2 id="cv-import" className="m-0 text-[20px] font-extrabold flex items-center gap-2">
            <FileUp size={22} className="text-leaf" aria-hidden="true" /> {t("عندك سيرة جاهزة؟")}
          </h2>
          <p className="m-0 text-[15px] text-ink-soft">{t("ارفعها PDF أو الصق نصها، ونعبّي الخانات عنك. تنقرا داخل جهازك وما ترتفع لأي مكان.")}</p>
          <div className="flex flex-wrap gap-2">
            <label className="btn btn-sm cursor-pointer">
              {busy === "import" ? t("جاري القراءة…") : t("ارفع PDF")}
              <input type="file" accept="application/pdf,.pdf" className="sr-only" disabled={busy !== null} onChange={(e) => importFile(e.target.files?.[0]).finally?.(() => (e.target.value = ""))} />
            </label>
            <button type="button" className="btn btn-sm btn-paper" aria-expanded={pasteOpen} onClick={() => setPasteOpen((v) => !v)}>
              {t("الصق النص")}
            </button>
          </div>
          {pasteOpen && (
            <div className="grid gap-2">
              <label className="sr-only" htmlFor="cv-paste">{t("نص السيرة")}</label>
              <textarea id="cv-paste" className="field min-h-40 resize-y leading-relaxed" dir="auto" value={pasteText} onChange={(e) => setPasteText(e.target.value)} placeholder={t("الصق سيرتك كاملة هنا (من Word أو لينكدإن)")} />
              <button type="button" className="btn btn-sm justify-self-start" disabled={!pasteText.trim()} onClick={() => applyImport(parseCv(textToLines(pasteText)))}>
                {t("عبّي الخانات")}
              </button>
            </div>
          )}
          {importMsg && <p role="status" className="m-0 font-bold text-leaf text-[15px]">{importMsg}</p>}
          {offerRewrite && ai.available && (
            <div className="grid gap-2">
              <p className="m-0 text-[15px]">{t("تبي نعيد صياغتها ونرتّبها بأسلوب ATS، ولا تخليها مثل ما هي؟")}</p>
              <div className="flex flex-wrap gap-2">
                <button type="button" className="btn btn-sm btn-pink" disabled={busy !== null} onClick={() => askAi()}>
                  {busy === "ai" ? t("جاري الترتيب…") : t("أعد صياغتها")}
                </button>
                <button type="button" className="btn btn-sm btn-paper" onClick={() => setOfferRewrite(false)}>
                  {t("خلّها مثل ما هي")}
                </button>
              </div>
            </div>
          )}
        </section>

        <div className="flex gap-2 lg:hidden" role="tablist" aria-label={t("الأقسام")}>
          <button type="button" role="tab" aria-selected={tab === "form"} className="chip flex-1 justify-center" aria-pressed={tab === "form"} onClick={() => setTab("form")}>
            {t("تعبئة البيانات")}
          </button>
          <button type="button" role="tab" aria-selected={tab === "preview"} className="chip flex-1 justify-center" aria-pressed={tab === "preview"} onClick={() => setTab("preview")}>
            {t("معاينة وتحميل")}
          </button>
        </div>

        <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,400px)] lg:items-start">
          <form className={`grid gap-5 ${tab === "form" ? "" : "hidden"} lg:grid`} onSubmit={(e) => e.preventDefault()} noValidate>
            <fieldset className="panel p-5 sm:p-6 grid gap-4 sm:grid-cols-2 m-0">
              <legend className="sr-only">{t("البيانات الشخصية")}</legend>
              <h2 className="m-0 sm:col-span-2 text-[20px] font-extrabold">{t("بياناتك")}</h2>
              <Field id="cv-name" label={t("الاسم الكامل")} autoComplete="name" value={d.name} onChange={set("name")} />
              <Field id="cv-title" label={t("المسمى أو التخصص")} value={d.title} onChange={set("title")} placeholder={t("مثلًا: طالب نظم معلومات")} />
              <Field id="cv-phone" label={t("الجوال")} dir="ltr" inputMode="tel" value={d.phone} onChange={set("phone")} />
              <Field id="cv-email" label={t("البريد")} dir="ltr" type="email" value={d.email} onChange={set("email")} />
              <Field id="cv-city" label={t("المدينة")} value={d.city} onChange={set("city")} />
              <Field id="cv-links" label={t("رابط (لينكدإن أو موقعك)")} dir="ltr" value={d.links} onChange={set("links")} />
              <div className="sm:col-span-2">
                <label className="label" htmlFor="cv-summary">
                  {t("نبذة عنك")}
                </label>
                <textarea id="cv-summary" className="field min-h-24 resize-y leading-relaxed" value={d.summary} onChange={set("summary")} placeholder={t("جملتين عن تخصصك وهدفك")} />
              </div>
            </fieldset>

            <fieldset className="panel p-5 sm:p-6 grid gap-4 m-0">
              <legend className="sr-only">{t("الخبرات")}</legend>
              <h2 className="m-0 text-[20px] font-extrabold">{t("الخبرات والتدريب")}</h2>
              {d.experience.map((j, i) => (
                <div key={i} className="grid gap-3 sm:grid-cols-2 rounded-2xl border-2 border-dashed border-ink/20 p-4">
                  <Field id={`cv-jt-${i}`} label={t("المسمى")} value={j.title} onChange={setRow("experience", i, "title")} />
                  <Field id={`cv-jc-${i}`} label={t("الجهة")} value={j.company} onChange={setRow("experience", i, "company")} />
                  <Field id={`cv-jp-${i}`} label={t("الفترة")} value={j.period} onChange={setRow("experience", i, "period")} placeholder={t("٢٠٢٤ – ٢٠٢٥")} />
                  <div className="sm:col-span-2">
                    <label className="label" htmlFor={`cv-jd-${i}`}>
                      {t("وش سويت؟ (سطر لكل نقطة)")}
                    </label>
                    <p className="m-0 mb-1.5 text-[13px] text-ink-soft">{t("تقدر تبدأ النقطة بعنوان قصير ونقطتين (مثل «إدارة العملاء: …») ويطلع عريض، واللي بين ** ** يطلع عريض بعد.")}</p>
                    <textarea id={`cv-jd-${i}`} className="field min-h-24 resize-y leading-relaxed" value={j.details} onChange={setRow("experience", i, "details")} />
                  </div>
                  <button type="button" className="btn btn-sm btn-paper justify-self-start sm:col-span-2" onClick={() => removeRow("experience", i, blankJob)}>
                    <Trash2 size={16} aria-hidden="true" /> {t("احذف")}
                  </button>
                </div>
              ))}
              <button type="button" className="btn btn-sm btn-paper justify-self-start" onClick={() => addRow("experience", blankJob)}>
                <Plus size={16} aria-hidden="true" /> {t("أضف خبرة")}
              </button>
            </fieldset>

            <fieldset className="panel p-5 sm:p-6 grid gap-4 m-0">
              <legend className="sr-only">{t("التعليم")}</legend>
              <h2 className="m-0 text-[20px] font-extrabold">{t("التعليم")}</h2>
              {d.education.map((e, i) => (
                <div key={i} className="grid gap-3 sm:grid-cols-2 rounded-2xl border-2 border-dashed border-ink/20 p-4">
                  <Field id={`cv-ed-${i}`} label={t("الشهادة أو التخصص")} value={e.degree} onChange={setRow("education", i, "degree")} />
                  <Field id={`cv-es-${i}`} label={t("الجامعة أو المدرسة")} value={e.school} onChange={setRow("education", i, "school")} />
                  <Field id={`cv-ep-${i}`} label={t("الفترة")} value={e.period} onChange={setRow("education", i, "period")} />
                  <button type="button" className="btn btn-sm btn-paper justify-self-start self-end" onClick={() => removeRow("education", i, blankEdu)}>
                    <Trash2 size={16} aria-hidden="true" /> {t("احذف")}
                  </button>
                </div>
              ))}
              <button type="button" className="btn btn-sm btn-paper justify-self-start" onClick={() => addRow("education", blankEdu)}>
                <Plus size={16} aria-hidden="true" /> {t("أضف تعليم")}
              </button>
            </fieldset>

            {ats && (
              <fieldset className="panel p-5 sm:p-6 grid gap-4 sm:grid-cols-2 m-0">
                <legend className="sr-only">{t("أقسام إضافية")}</legend>
                <h2 className="m-0 sm:col-span-2 text-[20px] font-extrabold">{t("أقسام إضافية (اختيارية)")}</h2>
                <div>
                  <label className="label" htmlFor="cv-projects">
                    {t("المشاريع (سطر لكل مشروع)")}
                  </label>
                  <textarea id="cv-projects" className="field min-h-24 resize-y leading-relaxed" dir="auto" value={d.projects} onChange={set("projects")} placeholder={t("اسم المشروع: وش سويت فيه")} />
                </div>
                <div>
                  <label className="label" htmlFor="cv-certs">
                    {t("الشهادات والدورات (سطر لكل وحدة)")}
                  </label>
                  <textarea id="cv-certs" className="field min-h-24 resize-y leading-relaxed" dir="auto" value={d.certs} onChange={set("certs")} placeholder="PMP – PMI" />
                </div>
              </fieldset>
            )}

            <fieldset className="panel p-5 sm:p-6 grid gap-4 sm:grid-cols-2 m-0">
              <legend className="sr-only">{t("المهارات واللغات")}</legend>
              <div>
                <label className="label" htmlFor="cv-skills">
                  {t("المهارات (افصل بفاصلة أو سطر)")}
                </label>
                <textarea id="cv-skills" className="field min-h-24 resize-y" value={d.skills} onChange={set("skills")} placeholder={t("إكسل، تواصل، عمل جماعي")} />
              </div>
              <div>
                <label className="label" htmlFor="cv-langs">
                  {t("اللغات")}
                </label>
                <textarea id="cv-langs" className="field min-h-24 resize-y" value={d.languages} onChange={set("languages")} placeholder={t("العربية، الإنجليزية")} />
              </div>
            </fieldset>

            <section ref={aiRef} className="panel stitched !rounded-[24px] p-5 sm:p-6 grid gap-3 scroll-mt-24" aria-labelledby="cv-ai">
              <h2 id="cv-ai" className="relative m-0 text-[20px] font-extrabold flex items-center gap-2">
                <Sparkles size={22} className="text-leaf" aria-hidden="true" /> {t("اقتراحات بالذكاء الاصطناعي")}
              </h2>
              {ai.available ? (
                <>
                  <p className="relative m-0 text-[15px] text-ink-soft">
                    {t("اكتب باختصار: وش سويت في كل وظيفة، وأي رقم عندك (عدد، نسبة، مبلغ). الذكاء الاصطناعي يرتّبها بشكل سيرة ATS احترافية، بدون ما يضيف معلومات أو أرقام من عنده. ما نرسل اسمك ولا جوالك ولا بريدك، والنص يروح بس لما تضغط الزر.")}
                    {ai.dailyLimit ? t(" الحد اليومي {v0} مرات.", { v0: ai.dailyLimit.toLocaleString(loc()) }) : ""}
                  </p>
                  <div className="relative">
                    <button type="button" className="btn btn-pink" disabled={busy !== null || !hasContent} onClick={() => askAi()}>
                      {busy === "ai" ? t("جاري الترتيب…") : t("رتّب سيرتي")}
                    </button>
                  </div>
                </>
              ) : (
                <p className="relative m-0 text-[15px] text-ink-soft">{ai.ready ? t("الاقتراحات الذكية غير مفعّلة حاليًا. تقدر تكمل السيرة وتحمّلها بدونها.") : t("جاري التحقق…")}</p>
              )}
              {suggest && <Suggestions s={suggest} d={d} setD={setD} busy={busy} onRevise={askAi} onClose={() => setSuggest(null)} />}
            </section>

            <p className="m-0 text-[14px] text-ink-soft">
              {t("نحفظ ما كتبته في متصفحك فقط.")}{" "}
              <button
                type="button"
                className="bg-transparent border-0 p-0 text-leaf font-bold underline"
                onClick={() => {
                  setD({ ...EMPTY, experience: [blankJob()], education: [blankEdu()] });
                  setSuggest(null);
                  try {
                    localStorage.removeItem(STORAGE_KEY);
                  } catch {}
                }}
              >
                {t("امسح البيانات")}
              </button>
            </p>
          </form>

          <div className={`grid gap-4 ${tab === "preview" ? "" : "hidden"} lg:grid lg:sticky lg:top-24`}>
            <div ref={wrapRef} className="w-full">
              <div className="relative mx-auto bg-white border-2 border-ink shadow-[5px_5px_0_var(--color-ink)]" style={{ width: PAGE_W * scale, height: pageH * scale }} role="img" aria-label={t("معاينة السيرة الذاتية بحجم A4")}>
                <div ref={pageRef} className="absolute top-0 left-0" style={{ width: PAGE_W, height: pageH, transform: `scale(${scale})`, transformOrigin: "top left" }}>
                  <CvTemplate id={template} d={d} />
                </div>
              </div>
            </div>
            {overflow && (
              <p role="status" className="m-0 text-center font-bold text-[15px] text-[#a36a00]">
                {t("المحتوى أطول من صفحة A4. اختصر بعض النقاط عشان ما ينقص شي من الطباعة.")}
              </p>
            )}
            {ats && (
              <>
                <div className="flex flex-wrap gap-3 justify-center">
                  <button type="button" className="btn btn-pink" onClick={printAts}>
                    {t("حمّل PDF (ATS)")}
                  </button>
                </div>
                <p className="m-0 text-center text-[14px] text-ink-soft">{t("تنفتح نافذة الطباعة: اختر «حفظ كـ PDF». الملف يطلع نص حقيقي ينقرا في أنظمة التوظيف، ويتقسّم صفحات لحاله.")}</p>
              </>
            )}
            <div className={`flex flex-wrap gap-3 justify-center ${ats ? "hidden" : ""}`}>
              <button type="button" className="btn btn-pink" disabled={busy === "pdf" || busy === "png"} onClick={() => exportCv("pdf")}>
                {busy === "pdf" ? t("جاري التجهيز…") : t("حمّل PDF")}
              </button>
              <button type="button" className="btn btn-butter" disabled={busy === "pdf" || busy === "png"} onClick={() => exportCv("png")}>
                {busy === "png" ? t("جاري التجهيز…") : t("حمّل صورة PNG")}
              </button>
            </div>
            {!ats && <p className="m-0 text-center text-[14px] text-ink-soft">{t("بجودة طباعة عالية (A4). الـ PDF يكون صورة السيرة، فالنص ما ينحدد منه. للتقديم على الوظائف استخدم قالب ATS.")}</p>}
            <ErrorNote>{error}</ErrorNote>
          </div>
        </div>
      </div>

      {ats &&
        createPortal(
          <div id="satr-print" aria-hidden="true">
            <AtsTemplate d={d} ex />
          </div>,
          document.body,
        )}
      {mounted && (
        <div ref={exportRef} aria-hidden="true" style={{ position: "fixed", left: -30000, top: 0, width: PAGE_W, height: PAGE_H, pointerEvents: "none" }}>
          <CvTemplate id={template} d={d} ex />
        </div>
      )}
    </ToolShell>
  );
}

// نتائج الذكاء الاصطناعي: كل جزء له زر «استخدمه»، أو «استخدم الكل»، وأنت تقرر
function Suggestions({ s, d, setD, busy, onRevise, onClose }) {
  const [ask, setAsk] = useState("");
  const jobs = d.experience;
  const apply = {
    title: (x) => ({ ...x, title: s.title }),
    summary: (x) => ({ ...x, summary: s.summary }),
    skills: (x) => ({ ...x, skills: s.skills.join("\n") }),
    projects: (x) => ({ ...x, projects: s.projects.join("\n") }),
    job: (i) => (x) => ({ ...x, experience: x.experience.map((j, k) => (k === i && s.experience[i]?.bullets.length ? { ...j, details: s.experience[i].bullets.join("\n") } : j)) }),
  };
  const all = () =>
    setD((x) => {
      let y = x;
      if (s.title) y = apply.title(y);
      if (s.summary) y = apply.summary(y);
      if (s.skills.length) y = apply.skills(y);
      if (s.projects.length) y = apply.projects(y);
      s.experience.forEach((_, i) => (y = apply.job(i)(y)));
      return y;
    });
  const Use = ({ fn }) => (
    <button type="button" className="btn btn-sm justify-self-start" onClick={() => setD(fn)}>
      {t("استخدمها")}
    </button>
  );
  const plain = (x) => x.replace(/\*\*/g, "");
  return (
    <div className="relative grid gap-3 rounded-2xl border-2 border-ink bg-card p-4">
      <button type="button" className="btn btn-pink justify-self-start" onClick={all}>
        {t("استخدم الكل")}
      </button>
      {s.title && (
        <div className="grid gap-2">
          <b>{t("المسمى")}</b>
          <p className="m-0 text-[15px]" dir="auto">{s.title}</p>
          <Use fn={apply.title} />
        </div>
      )}
      {s.summary && (
        <div className="grid gap-2">
          <b>{t("نبذة مقترحة")}</b>
          <p className="m-0 text-[15px]" dir="auto">{plain(s.summary)}</p>
          <Use fn={apply.summary} />
        </div>
      )}
      {s.skills.length > 0 && (
        <div className="grid gap-2">
          <b>{t("المهارات")}</b>
          <ul className="m-0 ps-5 text-[15px]" dir="auto">
            {s.skills.map((x, k) => (
              <li key={k}>{plain(x)}</li>
            ))}
          </ul>
          <Use fn={apply.skills} />
        </div>
      )}
      {s.experience.map((e, i) =>
        e.bullets.length && jobs[i] ? (
          <div key={i} className="grid gap-2">
            <b>{t("نقاط مقترحة:")} {jobs[i].title || t("خبرة {v0}", { v0: (i + 1).toLocaleString(loc()) })}</b>
            <ul className="m-0 ps-5 text-[15px]" dir="auto">
              {e.bullets.map((b, k) => (
                <li key={k}>{plain(b)}</li>
              ))}
            </ul>
            <Use fn={apply.job(i)} />
          </div>
        ) : null,
      )}
      {s.projects.length > 0 && (
        <div className="grid gap-2">
          <b>{t("المشاريع")}</b>
          <ul className="m-0 ps-5 text-[15px]" dir="auto">
            {s.projects.map((x, k) => (
              <li key={k}>{plain(x)}</li>
            ))}
          </ul>
          <Use fn={apply.projects} />
        </div>
      )}
      <div className="grid gap-2 border-t-2 border-dashed border-ink/30 pt-3">
        <label className="label" htmlFor="cv-revise">
          {t("تبي تعديل؟ اكتب وش نغيّر")}
        </label>
        <textarea id="cv-revise" className="field min-h-20 resize-y" dir="auto" maxLength={400} value={ask} onChange={(e) => setAsk(e.target.value)} placeholder={t("مثلًا: خل الملخص أقصر، ركّز على خبرة المبيعات، غيّر صياغة أول نقطة")} />
        <button
          type="button"
          className="btn btn-sm justify-self-start"
          disabled={busy !== null || ask.trim().length < 3}
          onClick={async () => {
            if (await onRevise(ask.trim())) setAsk("");
          }}
        >
          {busy === "revise" ? t("جاري التعديل…") : t("عدّلها")}
        </button>
      </div>
      <button type="button" className="btn btn-sm btn-paper justify-self-start" onClick={onClose}>
        {t("إغلاق")}
      </button>
    </div>
  );
}
