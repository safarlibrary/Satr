import { useEffect } from "react";
import { toolStep as trackTool } from "../../lib/toolEvents";

// تمرير ملف من «ارمِ أي ملف» (صفحة /tools) للأداة اللي يختارها الطالب، بالذاكرة فقط بدون رفع ولا تخزين.
let pending = null;

export function setHandoff(files, extra = {}) {
  pending = { files: [...files], extra, at: Date.now() };
}

// تاخذه أول صفحة تطلبه، وما يعيش أكثر من دقيقتين
export function takeHandoff() {
  const h = pending;
  pending = null;
  return h && Date.now() - h.at < 120000 ? h : null;
}

// توقيع جاهز (PNG شفاف) من أداة «توقيع بدون خلفية» إلى «توقيع PDF»
let signature = null;
export const setSignatureHandoff = (s) => void (signature = s);
export function takeSignatureHandoff() {
  const s = signature;
  signature = null;
  return s;
}

// للأدوات: لو فيه ملف جاي، مرّره لدالة الإضافة مرة وحدة بعد أول عرض
export function useHandoff(onFiles, accept = () => true) {
  useEffect(() => {
    const h = takeHandoff();
    const files = h?.files.filter(accept) ?? [];
    if (files.length) {
      trackTool("start");
      onFiles(files);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
}
