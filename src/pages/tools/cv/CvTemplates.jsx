import "./cv.css";
import { AtsTemplate } from "./AtsTemplate";

export const CV_TEMPLATES = [
  { id: "ats", name: "ATS للوظائف" },
  { id: "classic", name: "كلاسيكي" },
  { id: "modern", name: "عصري" },
  { id: "minimal", name: "بسيط" },
];

// قوالب التصميم ما تعرض العريض: نشيل ** ونشيل «المجموعة:» من سطور المهارات المجمّعة (أسلوب ATS)
const unbold = (s) => String(s ?? "").replace(/\*\*/g, "");
const lines = (s) => unbold(s).split(/\r?\n/).map((x) => x.replace(/^[\s•\-–*]+/, "").trim()).filter(Boolean);
const items = (s) =>
  unbold(s)
    .split(/\r?\n/)
    .map((l) => l.replace(/^[^:：|]{2,40}[:：]\s+/, ""))
    .join("\n")
    .split(/[\n,،؛;|]/)
    .map((x) => x.trim().replace(/\.$/, ""))
    .filter(Boolean);

const T = {
  ar: {
    summary: "نبذة", experience: "الخبرات", education: "التعليم", skills: "المهارات", languages: "اللغات", contact: "التواصل",
    phName: "اسمك الكامل", phTitle: "المسمى أو التخصص", phSummary: "نبذة قصيرة عنك وعن هدفك…",
    phJob: "مثلًا: متدرب تسويق — شركة كذا (٢٠٢٥)", phEdu: "مثلًا: بكالوريوس نظم معلومات — جامعة الملك سعود",
    phContact: "الجوال والبريد والمدينة", phContactLine: "الجوال · البريد · المدينة", phSkills: "مهاراتك", phLangs: "العربية، الإنجليزية",
  },
  en: {
    summary: "Summary", experience: "Experience", education: "Education", skills: "Skills", languages: "Languages", contact: "Contact",
    phName: "Your full name", phTitle: "Job title or specialty", phSummary: "A short intro about you and your goal…",
    phJob: "e.g. Marketing Intern — Company (2025)", phEdu: "e.g. B.Sc. in Information Systems — King Saud University",
    phContact: "Phone, email and city", phContactLine: "Phone · Email · City", phSkills: "Your skills", phLangs: "Arabic, English",
  },
};

// ex = نسخة التصدير: بدون الخانات التجريبية الباهتة
export function CvTemplate({ id, d, ex }) {
  if (id === "ats") return <AtsTemplate d={d} ex={ex} />;
  const en = d.lang === "en";
  const t = T[en ? "en" : "ar"];
  const jobs = d.experience.filter((j) => j.title || j.company || j.details);
  const edu = d.education.filter((e) => e.degree || e.school);
  const skills = items(d.skills);
  const langs = items(d.languages);
  const contacts = [d.phone && ["ltr", d.phone], d.email && ["ltr", d.email], d.city && ["", d.city], d.links && ["ltr", d.links]].filter(Boolean);
  const show = (v, ph) => (v ? v : ex ? null : <span className="ph">{ph}</span>);

  const jobsView = (
    <>
      {jobs.map((j, i) => (
        <div className="job" key={i}>
          <div className="job-head">
            <span>
              <b>{j.title}</b>
              {j.title && j.company ? " — " : ""}
              {j.company}
            </span>
            <span className="muted" style={{ fontSize: 13 }}>{j.period}</span>
          </div>
          {lines(j.details).length > 0 && (
            <ul className="bul">
              {lines(j.details).map((l, k) => (
                <li key={k}>{l}</li>
              ))}
            </ul>
          )}
        </div>
      ))}
      {!jobs.length && !ex && (
        <p className="ph">{t.phJob}</p>
      )}
    </>
  );
  const eduView = (
    <>
      {edu.map((e, i) => (
        <div className="job" key={i}>
          <div className="job-head">
            <span>
              <b>{e.degree}</b>
              {e.degree && e.school ? " — " : ""}
              {e.school}
            </span>
            <span className="muted" style={{ fontSize: 13 }}>{e.period}</span>
          </div>
        </div>
      ))}
      {!edu.length && !ex && <p className="ph">{t.phEdu}</p>}
    </>
  );

  if (id === "modern") {
    return (
      <div className={`cvx cv-modern${en ? " en" : ""}`} dir={en ? "ltr" : "rtl"} lang={en ? "en" : "ar"}>
        <main>
          <h1 className="nm">{show(d.name, t.phName)}</h1>
          <p className="ti">{show(d.title, t.phTitle)}</p>
          {(d.summary || !ex) && (
            <section className="sec">
              <h2>{t.summary}</h2>
              <p>{show(unbold(d.summary), t.phSummary)}</p>
            </section>
          )}
          <section className="sec">
            <h2>{t.experience}</h2>
            {jobsView}
          </section>
          <section className="sec">
            <h2>{t.education}</h2>
            {eduView}
          </section>
        </main>
        <aside>
          <h2>{t.contact}</h2>
          <ul>
            {contacts.map(([c, v], i) => (
              <li key={i} className={c}>{v}</li>
            ))}
            {!contacts.length && !ex && <li className="ph">{t.phContact}</li>}
          </ul>
          <h2>{t.skills}</h2>
          <ul>
            {skills.map((s, i) => (
              <li key={i}>{s}</li>
            ))}
            {!skills.length && !ex && <li className="ph">{t.phSkills}</li>}
          </ul>
          {(langs.length > 0 || !ex) && (
            <>
              <h2>{t.languages}</h2>
              <ul>
                {langs.map((s, i) => (
                  <li key={i}>{s}</li>
                ))}
                {!langs.length && !ex && <li className="ph">{t.phLangs}</li>}
              </ul>
            </>
          )}
        </aside>
      </div>
    );
  }

  const cls = id === "minimal" ? "cv-minimal" : "cv-classic";
  const head =
    id === "minimal" ? (
      <header className="hd">
        <h1 className="nm">{show(d.name, t.phName)}</h1>
        <p className="ti">{show(d.title, t.phTitle)}</p>
        <div className="ct">
          {contacts.map(([c, v], i) => (
            <span key={i} className={c}>{v}</span>
          ))}
          {!contacts.length && !ex && <span className="ph">{t.phContactLine}</span>}
        </div>
      </header>
    ) : (
      <header>
        <h1 className="nm">{show(d.name, t.phName)}</h1>
        <p className="ti">{show(d.title, t.phTitle)}</p>
        <div className="ct">
          {contacts.map(([c, v], i) => (
            <span key={i} className={c}>{v}</span>
          ))}
          {!contacts.length && !ex && <span className="ph">{t.phContactLine}</span>}
        </div>
      </header>
    );
  return (
    <div className={`cvx ${cls}${en ? " en" : ""}`} dir={en ? "ltr" : "rtl"} lang={en ? "en" : "ar"}>
      {head}
      {(d.summary || !ex) && (
        <section className="sec">
          <h2>{t.summary}</h2>
          <p>{show(unbold(d.summary), t.phSummary)}</p>
        </section>
      )}
      <section className="sec">
        <h2>{t.experience}</h2>
        {jobsView}
      </section>
      <section className="sec">
        <h2>{t.education}</h2>
        {eduView}
      </section>
      <section className="sec">
        <h2>{t.skills}</h2>
        <div className="chips">
          {skills.map((s, i) => (
            <span key={i}>{s}</span>
          ))}
          {!skills.length && !ex && <span className="ph">{t.phSkills}</span>}
        </div>
      </section>
      {(langs.length > 0 || !ex) && (
        <section className="sec">
          <h2>{t.languages}</h2>
          <div className="chips">
            {langs.map((s, i) => (
              <span key={i}>{s}</span>
            ))}
            {!langs.length && !ex && <span className="ph">{t.phLangs}</span>}
          </div>
        </section>
      )}
    </div>
  );
}
