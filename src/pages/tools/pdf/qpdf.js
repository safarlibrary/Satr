// qpdf مبني WebAssembly: يقفل ويفك PDF داخل المتصفح بدون رفع.
// نحمّله وقت الحاجة فقط (~١٫٣ م.ب)، ونسوّي نسخة جديدة لكل عملية عشان ما تبقى ملفات بالذاكرة.
import wasmUrl from "@neslinesli93/qpdf-wasm/dist/qpdf.wasm?url";

async function run(args, input) {
  const { default: createModule } = await import("@neslinesli93/qpdf-wasm");
  const log = [];
  const q = await createModule({ locateFile: () => wasmUrl, noInitialRun: true, print: (t) => log.push(t), printErr: (t) => log.push(t) });
  q.FS.writeFile("/in.pdf", input);
  let code;
  try {
    code = q.callMain(args);
  } catch (e) {
    code = typeof e?.status === "number" ? e.status : 2;
  }
  let out = null;
  try {
    out = q.FS.readFile("/out.pdf");
  } catch {
    out = null;
  }
  return { code, out, log: log.join("\n") };
}

export class PdfPasswordError extends Error {}

// هل الملف مقفول؟ نسخة qpdf هذي تطلب كلمة السر حتى لـ --is-encrypted، فندوّر على قاموس /Encrypt في الملف نفسه
export function isEncrypted(bytes) {
  const text = new TextDecoder("latin1").decode(bytes);
  return /\/Encrypt\s*(\d+\s+\d+\s+R|<<)/.test(text);
}

// كلمة سر للفتح (AES-256). كلمة المالك نفسها عشان ما نطلب شي زيادة.
export async function protectPdf(bytes, password) {
  const { code, out, log } = await run(["--encrypt", password, password, "256", "--", "/in.pdf", "/out.pdf"], bytes);
  // ٣ = نجح مع تحذيرات
  if ((code === 0 || code === 3) && out) return out;
  if (/password/i.test(log)) throw new PdfPasswordError(log);
  throw new Error(log || `qpdf ${code}`);
}

export async function unlockPdf(bytes, password) {
  // ملفات فيها قيود بس (نسخ/طباعة) بدون كلمة فتح: تنفك بكلمة فاضية
  if (password) {
    try {
      return await unlockPdf(bytes, "");
    } catch {
      /* يحتاج كلمة السر */
    }
  }
  const { code, out, log } = await run([`--password=${password}`, "--decrypt", "/in.pdf", "/out.pdf"], bytes);
  if ((code === 0 || code === 3) && out) return out;
  // qpdf يكتب «invalid password» على stderr مباشرة (ما يمر على printErr)، والرمز ٢ مع ملف مقفول = كلمة غلط غالبًا
  if (/invalid password/i.test(log) || code === 2) throw new PdfPasswordError(log);
  throw new Error(log || `qpdf ${code}`);
}
