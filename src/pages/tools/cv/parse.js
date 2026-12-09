// قراءة سيرة جاهزة (PDF نصي أو نص ملصوق) وتعبئة الخانات منها تلقائيًا. كل شي داخل المتصفح.
import { loadPdfJs } from "../pdf/engine";

const SECTIONS = [
  ["summary", /^(professional\s+)?(summary|profile|objective|about( me)?)$|^(النبذة|نبذة|نبذة عني|الملخص|الملخص المهني|ملخص|الهدف|الهدف الوظيفي)$/i],
  ["skills", /^(core\s+)?(skills|competenc(y|ies)|expertise|technical skills|key skills)$|^(المهارات|مهارات|الكفاءات|المهارات الأساسية)$/i],
  ["experience", /^(professional\s+|work\s+)?(experience|employment( history)?|work history|career history)$|^(الخبرات|الخبرة|الخبرات العملية|الخبرات المهنية|الخبرة العملية|الخبرات والتدريب)$/i],
  ["projects", /^(personal\s+|key\s+|academic\s+)?projects$|^(المشاريع|مشاريع|المشاريع الشخصية)$/i],
  ["education", /^(education|academic background|qualifications)$|^(التعليم|المؤهلات|المؤهل العلمي|المؤهلات العلمية)$/i],
  ["certs", /^(certifications?|licenses?|courses|training)( & (licenses|courses))?$|^(الشهادات|الدورات|الشهادات والدورات|الدورات التدريبية)$/i],
  ["langs", /^languages$|^(اللغات|لغات)$/i],
];

// عنوان يجمع أكثر من قسم، مثل «CERTIFICATIONS, EDUCATION & LANGUAGES»
const MIXED = /certific|education|language|الشهادات|التعليم|اللغات/i;

function sectionOf(line) {
  const t = line.replace(/[:：\s]+$/, "").trim();
  if (t.length > 48 || t.split(/\s+/).length > 6) return null;
  for (const [key, re] of SECTIONS) if (re.test(t)) return key;
  if (/[,&،و]/.test(t) && MIXED.test(t) && (t === t.toUpperCase() || /^[؀-ۿ\s،و&]+$/.test(t))) return "mixed";
  return null;
}

const MONTH = "(?:jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)[a-z]*\\.?";
const YEAR = "(?:19|20)\\d{2}|[١٢][٠-٩]{3}";
const END = `(?:${MONTH}\\s*)?(?:${YEAR})|present|current|now|today|الآن|حتى الآن|حاليًا|حاليا`;
const DATE_TAIL = new RegExp(`\\s*((?:${MONTH}\\s*)?(?:${YEAR})\\s*(?:[–—-]|to|إلى|الى)\\s*(?:${END})|(?:${MONTH}\\s*)?(?:${YEAR}))\\s*$`, "i");

const EMAIL = /[\w.+-]+@[\w-]+\.[\w.-]+/;
const PHONE = /(?:\+?\d[\d\s-]{7,}\d)/;
const LINK = /(?:https?:\/\/)?(?:www\.)?(?:linkedin\.com|github\.com|behance\.net)\/[^\s|,]+|https?:\/\/[^\s|,]+/i;

// نص PDF: نجمع الكلمات في أسطر حسب الارتفاع، ونعرف السطر الملفوف (يوصل لآخر الصفحة) عشان نكمّله مع اللي بعده
export async function pdfToLines(file) {
  const pdfjs = await loadPdfJs();
  const task = pdfjs.getDocument({ data: new Uint8Array(await file.arrayBuffer()) });
  const out = [];
  try {
    const doc = await task.promise;
    for (let p = 1; p <= Math.min(doc.numPages, 4); p++) {
      const page = await doc.getPage(p);
      const { items } = await page.getTextContent();
      const rows = [];
      for (const it of items) {
        if (!it.str?.trim()) continue;
        const y = it.transform[5];
        const x = it.transform[4];
        let row = rows.find((r) => Math.abs(r.y - y) < 2.5);
        if (!row) rows.push((row = { y, parts: [] }));
        row.parts.push({ x, w: it.width, s: it.str });
      }
      rows.sort((a, b) => b.y - a.y);
      const lefts = [];
      const rights = [];
      for (const r of rows) {
        r.parts.sort((a, b) => a.x - b.x);
        r.left = r.parts[0].x;
        r.right = Math.max(...r.parts.map((q) => q.x + q.w));
        lefts.push(r.left);
        rights.push(r.right);
        let text = "";
        let prevEnd = null;
        for (const q of r.parts) {
          if (prevEnd !== null && q.x - prevEnd > 1.5 && !text.endsWith(" ") && !q.s.startsWith(" ")) text += " ";
          text += q.s;
          prevEnd = q.x + q.w;
        }
        r.text = text.replace(/\s+/g, " ").trim();
      }
      const maxRight = Math.max(...rights);
      for (const r of rows) out.push({ text: r.text, full: r.right > maxRight - 18 });
    }
  } finally {
    task.destroy();
  }
  return out;
}

// نص ملصوق: ما عندنا مقاسات، فنكمّل السطر إذا ما انتهى بعلامة وكان اللي بعده يبدأ بحرف صغير
export function textToLines(text) {
  return String(text ?? "")
    .split(/\r?\n/)
    .map((t) => t.replace(/\s+/g, " ").trim())
    .filter(Boolean)
    .map((t, i, all) => ({ text: t, full: i + 1 < all.length && !/[.!?؟:]$/.test(t) && /^[a-z(]/.test(all[i + 1]) }));
}

const BULLET = /^[•\-–*▪●◦]\s*/;

function isJobHead(t) {
  const m = DATE_TAIL.exec(t);
  return Boolean(m) && t.length - m[0].length < 90 && !/[.:]$/.test(t.slice(0, m.index).trim());
}

// يدمج الأسطر الملفوفة في فقرة وحدة
function mergeWrapped(rows) {
  const merged = [];
  let carry = false;
  for (const r of rows) {
    const t = r.text;
    // سطر وظيفة (فيه تاريخ في آخره) يبدأ سطر جديد، وما نكمّل عليه حتى لو وصل لآخر الصفحة
    const jobHead = isJobHead(t);
    if (carry && merged.length && !jobHead && !BULLET.test(t) && !sectionOf(t)) {
      const prev = merged[merged.length - 1];
      merged[merged.length - 1] = /[A-Za-z]-$/.test(prev) ? prev + t : `${prev} ${t}`;
    } else merged.push(t);
    carry = r.full && !jobHead && !/[.!?؟]$/.test(t);
  }
  return merged.map((t) => t.replace(BULLET, "").trim());
}

export function parseCv(rows) {
  const groups = { head: [] };
  let cur = "head";
  const raw = [];
  for (const r of rows) {
    const key = sectionOf(r.text);
    if (key) {
      cur = key;
      groups[cur] ??= [];
      continue;
    }
    (groups[cur] ??= []).push(r);
    raw.push(r);
  }
  const d = {};
  const get = (k) => mergeWrapped(groups[k] ?? []);

  // الرأس: الاسم ثم المسمى ثم أسطر التواصل
  const head = (groups.head ?? []).map((r) => r.text);
  const contactBits = [];
  const titleLines = [];
  head.forEach((t, i) => {
    if (i === 0) return void (d.name = t.replace(/\s+/g, " "));
    if (EMAIL.test(t) || PHONE.test(t) || LINK.test(t)) contactBits.push(...t.split(/\s*[|•·]\s*/));
    else if (!titleLines.length) titleLines.push(t);
  });
  if (titleLines[0]) d.title = titleLines[0];
  for (const bit of contactBits.map((b) => b.trim()).filter(Boolean)) {
    if (EMAIL.test(bit)) d.email ??= bit.match(EMAIL)[0];
    else if (LINK.test(bit)) d.links ??= bit.match(LINK)[0];
    else if (PHONE.test(bit)) d.phone ??= bit.match(PHONE)[0].trim();
    else d.city ??= bit;
  }

  if (groups.summary) d.summary = get("summary").join(" ");
  if (groups.skills) d.skills = get("skills").join("\n");
  if (groups.projects) d.projects = get("projects").join("\n");

  // الخبرات: سطر فيه تاريخ في آخره = وظيفة جديدة، والباقي نقاطها
  if (groups.experience) {
    const jobs = [];
    for (const t of get("experience")) {
      const m = DATE_TAIL.exec(t);
      if (isJobHead(t)) {
        const left = t.slice(0, m.index).trim().replace(/[,،\s]+$/, "");
        const [title, ...rest] = left.split(/\s*[|]\s*|\s+[–—-]\s+|\s+at\s+|\s+في\s+/);
        jobs.push({ title: title ?? "", company: rest.join(" | "), period: m[1].trim(), details: "" });
      } else if (jobs.length) {
        jobs[jobs.length - 1].details += (jobs[jobs.length - 1].details ? "\n" : "") + t;
      } else {
        jobs.push({ title: "", company: "", period: "", details: t });
      }
    }
    if (jobs.length) d.experience = jobs;
  }

  // التعليم والشهادات واللغات (حتى لو كانت تحت عنوان واحد)
  const edu = [...get("education")];
  const certs = [...get("certs")];
  const langs = [...get("langs")];
  for (const t of get("mixed")) {
    if (/\b(native|fluent|proficien|intermediate|basic)\b|\(?(اللغة الأم|ممتاز|جيد|متوسط)\)?/i.test(t) && /arabic|english|french|العربية|الإنجليزية|الانجليزية/i.test(t)) langs.push(t);
    else if (/\b(b\.?a|b\.?sc|bachelor|master|m\.?sc|mba|phd|diploma|high school|university|college)\b|بكالوريوس|ماجستير|دبلوم|ثانوي|جامعة|كلية/i.test(t)) edu.push(t);
    else certs.push(t);
  }
  if (edu.length) {
    d.education = edu.map((t) => {
      const year = t.match(new RegExp(`\\(?((?:${YEAR})(?:\\s*[–-]\\s*(?:${YEAR}|present|الآن))?)\\)?\\s*$`, "i"));
      const body = year ? t.slice(0, year.index).trim() : t;
      const [degree, ...school] = body.split(/\s+[–—-]\s+|\s*[|,،]\s*/);
      return { degree: degree ?? body, school: school.join("، "), period: year ? year[1] : "" };
    });
  }
  if (certs.length) d.certs = certs.join("\n");
  if (langs.length) d.languages = langs.join(" | ").replace(/\s*\|\s*/g, " | ");

  // لغة السيرة: إنجليزي إذا أغلب الحروف لاتينية
  const all = raw.map((r) => r.text).join(" ") + head.join(" ");
  const ar = (all.match(/[؀-ۿ]/g) ?? []).length;
  const la = (all.match(/[A-Za-z]/g) ?? []).length;
  d.lang = la > ar ? "en" : "ar";
  return d;
}
