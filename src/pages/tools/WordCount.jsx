import { useEffect, useMemo, useRef, useState } from "react";
import { WORDS_TOOL } from "../../../shared/tools";
import { takeHandoff } from "./handoff";
import { ToolShell } from "./ToolShell";
import { isPdf, loadPdfJs, num } from "./pdf/engine";
import { ErrorNote, FileDrop } from "./pdf/ui";
import { translate as t, getLang } from "../../lib/i18n";
import { toolStep as trackTool, noteToolError } from "../../lib/toolEvents";

const KEY = "satr-words-v1";
// كلمات شائعة ما نحسبها في «أكثر الكلمات تكرارًا»
const STOP = new Set("في من على إلى الى عن أن ان إن مع هذا هذه ذلك التي الذي الذين و او أو ثم كان كانت قد لا ما لم لن هو هي هم كل بعد قبل بين عند حتى إذا اذا كما أي اي هناك تم يتم وهو وهي فيه فيها به بها له لها منه منها عليه عليها the a an of to and in is are was were for on with as by at that this it be or from".split(" "));

const strip = (w) => w.replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, "");
const norm = (w) => w.replace(/[ً-ْـ]/g, "").replace(/[أإآ]/g, "ا").replace(/ة$/, "ه").replace(/ى$/, "ي").toLowerCase();

export function countText(text) {
  const words = text.split(/\s+/).map(strip).filter((w) => /[\p{L}\p{N}]/u.test(w));
  const arabic = words.filter((w) => /[؀-ۿ]/.test(w)).length;
  const sentences = text.split(/[.!?؟…]+|\n{2,}/).filter((s) => /[\p{L}\p{N}]/u.test(s)).length;
  const paragraphs = text.split(/\n\s*\n|\n/).filter((p) => /[\p{L}\p{N}]/u.test(p)).length;
  const freq = new Map();
  for (const w of words) {
    const k = norm(w);
    if (k.length < 3 || STOP.has(k) || STOP.has(w.toLowerCase())) continue;
    const e = freq.get(k) ?? { word: w, n: 0 };
    e.n += 1;
    freq.set(k, e);
  }
  const top = [...freq.values()].filter((e) => e.n > 1).sort((a, b) => b.n - a.n).slice(0, 8);
  return {
    words: words.length,
    chars: [...text].length,
    charsNoSpace: [...text.replace(/\s/g, "")].length,
    sentences,
    paragraphs,
    arabic,
    // القراءة الصامتة ~١٨٠ كلمة بالدقيقة للعربي و٢٢٠ للإنجليزي، والإلقاء ~١٣٠
    readMin: arabic / 180 + (words.length - arabic) / 220,
    speakMin: words.length / 130,
    top,
  };
}

const minutes = (m) => {
  if (m === 0) return num(0);
  if (m < 1) return t("أقل من دقيقة");
  const r = Math.round(m);
  if (getLang() === "en") return t("{n} دقيقة", { n: num(r) });
  return r === 1 ? t("دقيقة") : r === 2 ? t("دقيقتين") : `${num(r)} ${r <= 10 ? t("دقائق") : t("دقيقة")}`;
};

async function readFileText(file) {
  if (isPdf(file)) {
    const pdfjs = await loadPdfJs();
    const task = pdfjs.getDocument({ data: new Uint8Array(await file.arrayBuffer()) });
    try {
      const doc = await task.promise;
      const parts = [];
      for (let i = 1; i <= doc.numPages; i++) {
        const tc = await (await doc.getPage(i)).getTextContent();
        parts.push(tc.items.map((it) => it.str + (it.hasEOL ? "\n" : " ")).join(""));
      }
      return parts.join("\n\n");
    } finally {
      task.destroy();
    }
  }
  if (/\.docx$/i.test(file.name)) {
    const { unzipSync, strFromU8 } = await import("fflate");
    const files = unzipSync(new Uint8Array(await file.arrayBuffer()), { filter: (f) => f.name === "word/document.xml" });
    const xml = strFromU8(files["word/document.xml"]);
    return xml
      .replace(/<w:tab\/>/g, " ")
      .replace(/<\/w:p>/g, "\n")
      .replace(/<[^>]+>/g, "")
      .replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, "&");
  }
  return file.text();
}

export const canCount = (f) => isPdf(f) || /\.(docx|txt|md)$/i.test(f.name) || f.type === "text/plain";

export default function WordCount() {
  const [text, setText] = useState(() => {
    try {
      return localStorage.getItem(KEY) ?? "";
    } catch {
      return "";
    }
  });
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const stats = useMemo(() => countText(text), [text]);
  const counted = useRef(false);

  useEffect(() => {
    try {
      localStorage.setItem(KEY, text.slice(0, 200000));
    } catch {
      /* التخزين مقفل */
    }
  }, [text]);

  const load = async (file) => {
    setError("");
    if (!canCount(file)) return setError(t("نقرأ ملفات Word (docx) وPDF والنص (txt)."));
    setLoading(true);
    try {
      const content = (await readFileText(file)).trim();
      if (!content) setError(t("الملف ما فيه نص نقدر نقرأه (ممكن يكون صور ممسوحة)."));
      else {
        setText(content);
        trackTool("done");
      }
    } catch (e) {
      noteToolError(e);
      setError(t("ما قدرنا نقرأ الملف."));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    const h = takeHandoff();
    if (h?.files[0]) load(h.files[0]);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const cards = [
    [t("كلمة"), num(stats.words)],
    [t("حرف"), num(stats.chars)],
    [t("حرف بدون مسافات"), num(stats.charsNoSpace)],
    [t("جملة"), num(stats.sentences)],
    [t("فقرة"), num(stats.paragraphs)],
    [t("وقت القراءة"), minutes(stats.readMin)],
    [t("وقت الإلقاء"), minutes(stats.speakMin)],
  ];

  return (
    <ToolShell meta={WORDS_TOOL}>
      <div className="grid gap-5">
        <div className="grid gap-1.5">
          <label htmlFor="wc-text" className="label">{t("الصق نصك هنا")}</label>
          <textarea id="wc-text" className="field min-h-[220px] leading-8" dir="auto" value={text} onChange={(e) => {
            setText(e.target.value);
            // عدّ نص مكتوب = استخدم الأداة فعلًا (مرة وحدة)
            if (!counted.current && countText(e.target.value).words >= 10) {
              counted.current = true;
              trackTool("done");
            }
          }} placeholder={t("اكتب أو الصق نص الواجب أو البحث…")} />
        </div>
        <div className="flex flex-wrap gap-3 items-center">
          <label className={`btn btn-sm btn-paper cursor-pointer ${loading ? "opacity-50 pointer-events-none" : ""}`}>
            {loading ? t("جاري القراءة…") : t("أو افتح ملف Word أو PDF")}
            <input type="file" className="sr-only" accept=".docx,.pdf,.txt,application/pdf,text/plain,application/vnd.openxmlformats-officedocument.wordprocessingml.document" onChange={(e) => { const f = e.target.files[0]; e.target.value = ""; if (f) load(f); }} />
          </label>
          {text && <button type="button" className="btn btn-sm btn-paper" onClick={() => setText("")}>{t("امسح النص")}</button>}
        </div>
        <ErrorNote>{error}</ErrorNote>

        <dl className="m-0 grid grid-cols-2 sm:grid-cols-4 gap-3" aria-live="polite">
          {cards.map(([label, value], i) => (
            <div key={label} className={`rounded-[16px] border-2 border-ink p-3 text-center ${i === 0 ? "bg-mint col-span-2 sm:col-span-1" : "bg-card"}`}>
              <dt className="text-[14px] text-ink-soft">{label}</dt>
              <dd className={`m-0 font-extrabold ${i === 0 ? "text-[34px]" : "text-[22px]"}`}>{value}</dd>
            </div>
          ))}
        </dl>

        {stats.top.length > 0 && (
          <div className="grid gap-2">
            <p className="m-0 label">{t("أكثر الكلمات تكرارًا")}</p>
            <ul className="list-none p-0 m-0 flex flex-wrap gap-2">
              {stats.top.map((t) => (
                <li key={t.word} className="tag !bg-butter" dir="auto">{t.word} × {num(t.n)}</li>
              ))}
            </ul>
          </div>
        )}
        <p className="m-0 text-[14px] text-ink-soft">{t("العدّ تقريبي مثل Word: الكلمة = أي كلام بين مسافتين. النص ينحفظ في جهازك بس.")}</p>
      </div>
    </ToolShell>
  );
}
