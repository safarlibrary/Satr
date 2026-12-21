// إشارة من أدوات الطالب إلى سلوك العملاء (بدأ/كمّل) بدون استيراد مباشر، عشان ما يصير استيراد دائري.
export const toolStep = (stage) => {
  try {
    window.dispatchEvent(new CustomEvent("satr-tool", { detail: stage }));
  } catch {
    /* بيئة بدون نافذة */
  }
};
