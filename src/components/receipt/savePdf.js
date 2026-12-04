import { toPng } from "html-to-image";
import { downloadBlob, loadPdfLib } from "../../pages/tools/pdf/engine";
import { dataUrlBytes, frames, loadFonts } from "../../pages/tools/export";

const PAGE_PAD = 28; // هامش أخضر حول الورقة، مثل شكلها في الصفحة
const PT = 0.75; // بكسل → نقطة (٩٦ دي بي آي)

// يحفظ الفاتورة الظاهرة (.rc) كملف PDF بنفس شكلها: ننسخها بحجمها الكامل خارج الشاشة ونلتقطها صورة عالية الدقة.
export async function saveReceiptPdf(fileName) {
  const source = document.querySelector(".rc-paper .rc");
  if (!source) throw new Error("ما لقينا الفاتورة");
  const host = document.createElement("div");
  host.setAttribute("aria-hidden", "true");
  host.style.cssText = `position:fixed;left:-10000px;top:0;width:${390 + PAGE_PAD * 2}px;padding:${PAGE_PAD}px;background:#3f7963;box-sizing:border-box;`;
  const paper = document.createElement("div");
  paper.className = "rc-paper";
  paper.style.cssText = "visibility:visible;transform:none;filter:none;width:100%;margin-top:10px;margin-bottom:10px;";
  const copy = source.cloneNode(true);
  copy.style.zoom = "1";
  paper.append(copy);
  host.append(paper);
  document.body.append(host);
  try {
    await loadFonts();
    await frames();
    const width = host.offsetWidth;
    const height = host.offsetHeight;
    const opts = { width, height, backgroundColor: "#3f7963", style: { transform: "none", position: "static", left: "0", top: "0" } };
    await toPng(host, { ...opts, pixelRatio: 1 }); // تسخين: سفاري ما يضمّن الخطوط من أول مرة
    let png;
    let last;
    for (const pixelRatio of [3, 2]) {
      try {
        png = await toPng(host, { ...opts, pixelRatio });
        break;
      } catch (e) {
        last = e;
      }
    }
    if (!png) throw last;
    const { PDFDocument } = await loadPdfLib();
    const doc = await PDFDocument.create();
    doc.setTitle(fileName);
    const image = await doc.embedPng(dataUrlBytes(png));
    const page = doc.addPage([width * PT, height * PT]);
    page.drawImage(image, { x: 0, y: 0, width: width * PT, height: height * PT });
    downloadBlob(new Blob([await doc.save()], { type: "application/pdf" }), `${fileName}.pdf`);
  } finally {
    host.remove();
  }
}
