// نكتب النص على canvas (المتصفح يشكّل العربي صح بالخط اللي نبغاه) ونحوّله PNG نحطه في الـPDF.
// الحجم المرجّع بالنقاط (points) كأن الخط بحجم px.
const SCALE = 4;

export async function textToPng({ text, px, color = "#111827", weight = 700, family = "Cairo" }) {
  const font = `${weight} ${px * SCALE}px ${family}, "Noto Naskh Arabic", sans-serif`;
  try {
    await document.fonts.load(font, text);
  } catch {
    // لو الخط ما تحمّل نكمّل بالبديل
  }
  const probe = document.createElement("canvas").getContext("2d");
  probe.font = font;
  probe.direction = /[؀-ۿ]/.test(text) ? "rtl" : "ltr";
  const pad = px * SCALE * 0.15;
  const width = Math.ceil(probe.measureText(text).width + pad * 2);
  const height = Math.ceil(px * SCALE * 1.7);
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  ctx.font = font;
  ctx.direction = probe.direction;
  ctx.fillStyle = color;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(text, width / 2, height / 2);
  const blob = await new Promise((resolve) => canvas.toBlob(resolve, "image/png"));
  return { bytes: new Uint8Array(await blob.arrayBuffer()), w: width / SCALE, h: height / SCALE };
}
