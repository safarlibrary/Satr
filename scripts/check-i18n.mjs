// يفحص الترجمة: كل نص عربي داخل t("...") لازم له ترجمة في src/i18n/en.js
// الاستخدام: node scripts/check-i18n.mjs [--list]   (يطبع النصوص الناقصة)
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { EN } from "../src/i18n/en.js";

const walk = (d) => readdirSync(d).flatMap((f) => { const p = join(d, f); return statSync(p).isDirectory() ? walk(p) : [p]; });
const files = walk("src").filter((f) => /\.(jsx?|mjs)$/.test(f) && !f.includes("/admin/") && !f.includes("/i18n/"));
const re = /\bt\(\s*("(?:[^"\\]|\\.)*")/g;
const keys = new Set();
for (const f of files) for (const m of readFileSync(f, "utf8").matchAll(re)) { const k = JSON.parse(m[1]); if (/[؀-ۿ]/.test(k)) keys.add(k); }
const missing = [...keys].filter((k) => !(k in EN) || !EN[k]);
const extra = Object.keys(EN).filter((k) => !keys.has(k) && !k.startsWith("لون:"));
console.log(`${keys.size} نص، ناقص ${missing.length}`);
if (process.argv.includes("--list")) console.log(JSON.stringify(missing, null, 1));
process.exitCode = missing.length ? 1 : 0;
