import express, { Router } from "express";
import { execFile } from "node:child_process";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { fail, rateLimit } from "../util.js";
import { handle } from "./helpers.js";
import { logServerError } from "../errorlog.js";

// تحويل Word وPowerPoint وExcel إلى PDF عن طريق LibreOffice على السيرفر.
// الملف يُحفظ في مجلد مؤقت ويُمسح فور انتهاء التحويل (نجح أو فشل)، وما ينحفظ في أي قاعدة بيانات.
export const convertRouter = Router();

const MAX_BYTES = 25 * 1024 * 1024;
const TIMEOUT_MS = 90_000;
const EXTENSIONS = new Set(["doc", "docx", "ppt", "pptx", "xls", "xlsx", "odt", "odp", "ods", "rtf"]);
const ZIP = [0x50, 0x4b];
const OLE = [0xd0, 0xcf, 0x11, 0xe0];
const startsWith = (buf, sig) => sig.every((b, i) => buf[i] === b);

function validSignature(ext, buf) {
  if (ext === "rtf") return buf.subarray(0, 5).toString() === "{\\rtf";
  if (["docx", "pptx", "xlsx", "odt", "odp", "ods"].includes(ext)) return startsWith(buf, ZIP);
  return startsWith(buf, OLE) || startsWith(buf, ZIP);
}

let sofficeBin = null;
let checked = false;
function findSoffice() {
  if (checked) return Promise.resolve(sofficeBin);
  return new Promise((resolve) => {
    execFile("sh", ["-c", "command -v soffice || command -v libreoffice"], (err, out) => {
      checked = true;
      sofficeBin = err ? null : out.trim().split("\n")[0] || null;
      resolve(sofficeBin);
    });
  });
}

// تحويل وحد في الوقت: حماية لذاكرة السيرفر (يشاركه موقع ثاني)
let busy = false;

convertRouter.get("/convert/status", handle(async (req, res) => res.json({ available: Boolean(await findSoffice()) })));

convertRouter.post(
  "/convert/to-pdf",
  rateLimit("convert", 8, 60 * 60 * 1000),
  express.raw({ type: () => true, limit: MAX_BYTES }),
  handle(async (req, res) => {
    const bin = await findSoffice();
    if (!bin) fail(503, "التحويل غير متاح حاليًا.");
    let name = "file";
    try {
      name = decodeURIComponent(String(req.get("x-file-name") ?? "file")).slice(0, 120);
    } catch {
      fail(400, "اسم الملف غير صحيح.");
    }
    const ext = path.extname(name).slice(1).toLowerCase();
    if (!EXTENSIONS.has(ext)) fail(400, "نوع الملف غير مدعوم. ارفع Word أو PowerPoint أو Excel.");
    const body = req.body;
    if (!Buffer.isBuffer(body) || body.length < 100) fail(400, "الملف فاضي أو تالف.");
    if (!validSignature(ext, body)) fail(400, "الملف تالف أو ما هو من النوع اللي اخترته.");
    if (busy) fail(503, "فيه تحويل شغّال الحين، جرّب بعد دقيقة.");
    busy = true;
    let dir = null;
    try {
      dir = await mkdtemp(path.join(tmpdir(), "satr-convert-"));
      const input = path.join(dir, `in.${ext}`);
      await writeFile(input, body);
      await new Promise((resolve, reject) => {
        execFile(
          bin,
          ["--headless", "--norestore", "--nolockcheck", `-env:UserInstallation=file://${dir}/profile`, "--convert-to", "pdf", "--outdir", dir, input],
          { timeout: TIMEOUT_MS, killSignal: "SIGKILL", env: { ...process.env, HOME: dir } },
          (err) => (err ? reject(err) : resolve()),
        );
      });
      const pdf = await readFile(path.join(dir, "in.pdf")).catch(() => null);
      if (!pdf?.length) logServerError({ path: "/api/convert/to-pdf", status: 422, code: `${ext} ${Math.round(body.length / 1024)}KB`, message: "LibreOffice ما طلّع PDF", ua: req.get("user-agent") });
      if (!pdf?.length) fail(422, "ما قدرنا نحوّل هذا الملف. تأكد أنه يفتح عندك وما عليه كلمة سر.");
      res.setHeader("Content-Type", "application/pdf");
      res.setHeader("Cache-Control", "no-store");
      res.send(pdf);
    } catch (error) {
      if (error?.status) throw error;
      console.error(`[convert] ${error.message}`);
      logServerError({ path: "/api/convert/to-pdf", status: error?.killed ? 504 : 422, code: `${ext} ${Math.round(body.length / 1024)}KB`, message: error?.killed ? "التحويل أخذ وقت طويل (انقطع)" : `LibreOffice: ${String(error?.message ?? "").split("\n").slice(-2).join(" ")}`, ua: req.get("user-agent") });
      fail(error?.killed ? 504 : 422, error?.killed ? "التحويل أخذ وقت طويل. جرّب ملف أصغر." : "ما قدرنا نحوّل هذا الملف.");
    } finally {
      busy = false;
      if (dir) await rm(dir, { recursive: true, force: true }).catch(() => {});
    }
  }),
);
