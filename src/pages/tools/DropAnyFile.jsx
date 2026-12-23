import { useState } from "react";
import { navigate } from "../../lib/router";
import { setHandoff } from "./handoff";
import { formatBytes, isPdf, num } from "./pdf/engine";
import { isImageFile } from "./pdf/images";
import { FileDrop } from "./pdf/ui";
import { translate as t } from "../../lib/i18n";

const isOffice = (f) => /\.(docx?|pptx?|xlsx?|odt|odp|ods|rtf)$/i.test(f.name);
const isDocx = (f) => /\.docx$/i.test(f.name);
const isText = (f) => f.type === "text/plain" || /\.(txt|md)$/i.test(f.name);

async function looksLocked(file) {
  if (file.size > 100 * 1048576) return false;
  const text = new TextDecoder("latin1").decode(new Uint8Array(await file.arrayBuffer()));
  return /\/Encrypt\s*(\d+\s+\d+\s+R|<<)/.test(text);
}

// نقترح الأدوات حسب نوع الملف. الملف يبقى بالذاكرة وينتقل للأداة بدون رفع.
async function suggest(files) {
  const pdfs = files.filter(isPdf);
  const imgs = files.filter(isImageFile);
  const one = files[0];
  if (pdfs.length > 1 && pdfs.length === files.length) {
    return { label: t("{v0} ملفات PDF", { v0: num(pdfs.length) }), tools: [["/tools/pdf/merge", t("ادمجها في ملف واحد")]] };
  }
  if (imgs.length && imgs.length === files.length) {
    const tools = [
      ["/tools/image", imgs.length > 1 ? t("صغّر حجمها أو غيّر صيغتها") : t("صغّر حجمها أو غيّر صيغتها")],
      ["/tools/pdf/images", imgs.length > 1 ? t("حطها في ملف PDF واحد") : t("حوّلها PDF")],
    ];
    if (imgs.length === 1) tools.push(["/tools/svg", t("شعار أو رسمة؟ حوّلها SVG")], ["/tools/signature", t("صورة توقيع؟ شيل الخلفية")]);
    return { label: imgs.length > 1 ? t("{v0} صور", { v0: num(imgs.length) }) : t("صورة"), tools };
  }
  if (files.length === 1 && isPdf(one)) {
    if (await looksLocked(one)) return { label: t("ملف PDF مقفول بكلمة سر"), tools: [["/tools/pdf/unlock", t("فك كلمة السر")]] };
    return {
      label: t("ملف PDF"),
      tools: [
        ["/tools/pdf/compress", t("صغّر حجمه")],
        ["/tools/pdf/split", t("قسّمه أو طلّع صفحات")],
        ["/tools/pdf/organize", t("رتّب الصفحات")],
        ["/tools/pdf/sign", t("وقّعه")],
        ["/tools/pdf/page-numbers", t("رقّم صفحاته")],
        ["/tools/pdf/to-images", t("حوّله صور")],
        ["/tools/pdf/protect", t("اقفله بكلمة سر")],
        ["/tools/words", t("عدّ كلماته")],
      ],
    };
  }
  if (files.length === 1 && isOffice(one)) {
    const tools = [["/tools/pdf/office", t("حوّله PDF (يرتفع للسيرفر ويُمسح فورًا)")]];
    if (isDocx(one)) tools.push(["/tools/pdf/sign-word", t("وقّعه")], ["/tools/words", t("عدّ كلماته")]);
    return { label: t("ملف أوفيس"), tools };
  }
  if (files.length === 1 && isText(one)) return { label: t("ملف نص"), tools: [["/tools/words", t("عدّ كلماته")]] };
  return { label: null, tools: [] };
}

export function DropAnyFile() {
  const [state, setState] = useState(null);

  const pick = async (files) => {
    setState({ files, loading: true });
    const s = await suggest(files);
    setState({ files, ...s });
  };

  const go = (path) => {
    setHandoff(state.files);
    navigate(path);
  };

  const size = state ? state.files.reduce((s, f) => s + f.size, 0) : 0;
  return (
    <div className="panel !rounded-[22px] p-4 sm:p-5 grid gap-4">
      <FileDrop multiple onFiles={pick} title={t("ارمِ أي ملف هنا ونقول لك وش تقدر تسوي فيه")} hint={t("PDF، صور، Word… الملف ما يطلع من جهازك")} />
      {state && !state.loading && (
        <div className="grid gap-3" role="status">
          {state.tools.length ? (
            <>
              <p className="m-0 font-bold">
                {t("وش تبي تسوي؟")} <span className="block text-[14px] font-normal text-ink-soft">{state.label}{t("، حجمه")} <span dir="rtl">{formatBytes(size)}</span></span>
              </p>
              <div className="flex flex-wrap gap-2">
                {state.tools.map(([path, name], i) => (
                  <button key={path} type="button" className={`btn btn-sm ${i === 0 ? "btn-pink" : "btn-paper"}`} onClick={() => go(path)}>
                    {name}
                  </button>
                ))}
              </div>
            </>
          ) : (
            <p className="m-0 font-bold">{t("ما عندنا أداة لهذا النوع من الملفات. نتعامل مع PDF والصور وملفات Word.")}</p>
          )}
        </div>
      )}
    </div>
  );
}
