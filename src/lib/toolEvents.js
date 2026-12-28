// إشارات من أدوات الطالب إلى سلوك العملاء وسجل الأخطاء بدون استيراد مباشر، عشان ما يصير استيراد دائري.
const send = (name, detail) => {
  try {
    window.dispatchEvent(new CustomEvent(name, { detail }));
  } catch {
    /* بيئة بدون نافذة */
  }
};

// stage: "start" أو "done". مع done نرسل حجم الناتج لو فيه (للسجل: الحجم قبل وبعد)
export const toolStep = (stage, info) => send("satr-tool", info ? { stage, ...info } : stage);

// الخطأ التقني ورا الرسالة اللي تطلع للطالب (اسم الخطأ ونصه). يتسجّل مع أول رسالة خطأ تظهر بعده.
export const noteToolError = (err) => {
  if (!err) return;
  const name = err?.name && err.name !== "Error" ? `${err.name}: ` : "";
  send("satr-tool-error", `${name}${String(err?.message ?? err)}`.slice(0, 300));
};

// معلومة عن الملف المفتوح (مثل عدد الصفحات)
export const toolInfo = (info) => send("satr-tool-info", info);

// رسالة فشل ما تطلع كتنبيه (مثل صور ما انقرت ضمن دفعة ناجحة)
export const toolError = (message) => send("satr-tool-shown", String(message));
