// قالب ATS: عمود واحد، عناوين معروفة، نص أسود بدون صور ولا جداول. أنظمة فرز السير (ATS) تقرأه صح،
// وينطبع PDF نصي (النص ينحدد وينبحث فيه) عن طريق «طباعة ← حفظ PDF» في المتصفح.

const HEADINGS = {
  ar: { summary: "الملخص المهني", skills: "المهارات", experience: "الخبرات المهنية", projects: "المشاريع", education: "التعليم", certs: "الشهادات والدورات", langs: "اللغات" },
  en: { summary: "Professional Summary", skills: "Core Competencies", experience: "Professional Experience", projects: "Projects", education: "Education", certs: "Certifications", langs: "Languages" },
};

export const lines = (s) => String(s ?? "").split(/\r?\n/).map((x) => x.replace(/^[\s•\-–*▪●◦]+/, "").trim()).filter(Boolean);
const items = (s) => String(s ?? "").split(/[\n,،؛;|]/).map((x) => x.trim()).filter(Boolean);

// **نص** يصير عريض، و«عنوان: وصف» في بداية السطر يصير العنوان عريض
function Rich({ text, label = true }) {
  const m = label ? /^([^:：]{2,80})[:：]\s+(.+)$/.exec(text) : null;
  const body = m ? m[2] : text;
  const parts = body.split(/(\*\*[^*]+\*\*)/g).filter(Boolean);
  return (
    <>
      {m && <b>{m[1]}: </b>}
      {parts.map((p, i) => (p.startsWith("**") && p.endsWith("**") ? <b key={i}>{p.slice(2, -2)}</b> : <span key={i}>{p}</span>))}
    </>
  );
}

export function AtsTemplate({ d, ex }) {
  const lang = d.lang === "en" ? "en" : "ar";
  const h = HEADINGS[lang];
  const jobs = d.experience.filter((j) => j.title || j.company || j.details);
  const edu = d.education.filter((e) => e.degree || e.school);
  const skillLines = lines(d.skills);
  const grouped = skillLines.some((l) => /^[^:：]{2,40}[:：]\s/.test(l));
  const skills = grouped ? skillLines : items(d.skills);
  const projects = lines(d.projects);
  const certs = lines(d.certs);
  const langs = items(d.languages);
  const contact = [d.city, d.phone, d.email, d.links].map((x) => String(x ?? "").trim()).filter(Boolean);
  const ph = (text) => (ex ? null : <span className="ph">{text}</span>);
  const en = lang === "en";

  return (
    <div className={`cv-ats ${en ? "en" : ""}`} dir={en ? "ltr" : "rtl"} lang={lang}>
      <header>
        <h1>{d.name || ph(en ? "YOUR NAME" : "اسمك الكامل")}</h1>
        {(d.title || !ex) && <p className="ti">{d.title || ph(en ? "Job Title | Specialty" : "المسمى أو التخصص")}</p>}
        {(contact.length > 0 || !ex) && (
          <p className="ct">
            {contact.length
              ? contact.map((c, i) => (
                  <span key={i}>
                    {i > 0 && " | "}
                    <bdi>{c}</bdi>
                  </span>
                ))
              : ph(en ? "City | Phone | Email | LinkedIn" : "المدينة | الجوال | البريد | لينكدإن")}
          </p>
        )}
      </header>

      {(d.summary || !ex) && (
        <section>
          <h2>{h.summary}</h2>
          <p>{d.summary ? <Rich text={d.summary} label={false} /> : ph(en ? "Two or three lines about your experience and strengths." : "سطرين أو ثلاثة عن خبرتك وأقوى نقاطك.")}</p>
        </section>
      )}

      {(skills.length > 0 || !ex) && (
        <section>
          <h2>{h.skills}</h2>
          {skills.length === 0 ? (
            <p>{ph(en ? "Skill | Skill | Skill" : "مهارة | مهارة | مهارة")}</p>
          ) : grouped ? (
            <ul>
              {skills.map((s, i) => (
                <li key={i}>
                  <Rich text={s} />
                </li>
              ))}
            </ul>
          ) : (
            <p>{skills.join(" | ")}</p>
          )}
        </section>
      )}

      {(jobs.length > 0 || !ex) && (
        <section>
          <h2>{h.experience}</h2>
          {jobs.length === 0 && <p>{ph(en ? "Job Title | Company — dates, then one line per achievement." : "المسمى | الجهة — الفترة، وتحتها سطر لكل إنجاز.")}</p>}
          {jobs.map((j, i) => (
            <div className="job" key={i}>
              <div className="jh">
                <b>{[j.title, j.company].filter(Boolean).join(" | ")}</b>
                {j.period && <b className="dt">{j.period}</b>}
              </div>
              {lines(j.details).length > 0 && (
                <ul>
                  {lines(j.details).map((l, k) => (
                    <li key={k}>
                      <Rich text={l} />
                    </li>
                  ))}
                </ul>
              )}
            </div>
          ))}
        </section>
      )}

      {projects.length > 0 && (
        <section>
          <h2>{h.projects}</h2>
          <ul>
            {projects.map((l, i) => (
              <li key={i}>
                <Rich text={l} />
              </li>
            ))}
          </ul>
        </section>
      )}

      {(edu.length > 0 || !ex) && (
        <section>
          <h2>{h.education}</h2>
          {edu.length === 0 && <p>{ph(en ? "B.Sc. in … – University (2025)" : "بكالوريوس … – الجامعة (٢٠٢٥)")}</p>}
          <ul>
            {edu.map((e, i) => (
              <li key={i}>
                <b>{e.degree}</b>
                {e.degree && e.school ? " – " : ""}
                {e.school}
                {e.period ? ` (${e.period})` : ""}
              </li>
            ))}
          </ul>
        </section>
      )}

      {certs.length > 0 && (
        <section>
          <h2>{h.certs}</h2>
          <ul>
            {certs.map((l, i) => (
              <li key={i}>
                <Rich text={l} />
              </li>
            ))}
          </ul>
        </section>
      )}

      {langs.length > 0 && (
        <section>
          <h2>{h.langs}</h2>
          <p>{langs.join(" | ")}</p>
        </section>
      )}
    </div>
  );
}
