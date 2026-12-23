import { ArrowLeft, FileSignature, ImageDown, PenTool, Signature, WholeWord, QrCode, Lock, LockOpen, Combine, FileImage, FileOutput, FileText, Hash, Images, Layers, ListOrdered, Minimize2, PenLine, RotateCw, Scissors, ScrollText, Stamp, Trash2, UserRound } from "lucide-react";
import { SpinFlower } from "../../components/SpinFlower";
import { linkTo } from "../../lib/router";
import { translate as t } from "../../lib/i18n";

const ICONS = { cv: UserRound, report: ScrollText, cover: FileText, pdf: Layers, images: Images, merge: Combine, split: Scissors, compress: Minimize2, office: FileOutput, "to-images": FileImage, rotate: RotateCw, delete: Trash2, organize: ListOrdered, "page-numbers": Hash, watermark: Stamp, sign: PenLine, "sign-word": FileSignature, protect: Lock, unlock: LockOpen, image: ImageDown, signature: Signature, svg: PenTool, words: WholeWord, qr: QrCode };
// لكل أداة وردتها وزاويتها (يمين/يسار، فوق/تحت) وسرعتها، عشان كل بطاقة تكون مختلفة
const FLOWERS = {
  pdf: { name: "hibiscus", pos: "tl", seconds: 26 },
  cv: { name: "sunflower", pos: "bl", seconds: 30, reverse: true },
  cover: { name: "violet", pos: "tl", seconds: 22 },
  report: { name: "daisy", pos: "bl", seconds: 28, reverse: true },
  images: { name: "sunflower", pos: "tl", seconds: 24 },
  merge: { name: "hibiscus", pos: "bl", seconds: 30, reverse: true },
  split: { name: "violet", pos: "tl", seconds: 22, reverse: true },
  compress: { name: "daisy", pos: "bl", seconds: 26 },
  office: { name: "tulip", pos: "tl", seconds: 24, reverse: true },
  "to-images": { name: "rose", pos: "bl", seconds: 28 },
  rotate: { name: "violet", pos: "bl", seconds: 24 },
  delete: { name: "tulip", pos: "tl", seconds: 26, reverse: true },
  organize: { name: "sunflower", pos: "bl", seconds: 30 },
  "page-numbers": { name: "daisy", pos: "tl", seconds: 22 },
  watermark: { name: "hibiscus", pos: "bl", seconds: 28, reverse: true },
  sign: { name: "rose", pos: "tl", seconds: 26 },
  "sign-word": { name: "tulip", pos: "br", seconds: 25, reverse: true },
  protect: { name: "violet", pos: "bl", seconds: 26, reverse: true },
  unlock: { name: "daisy", pos: "tl", seconds: 24 },
  image: { name: "tulip", pos: "bl", seconds: 28 },
  signature: { name: "rose", pos: "tl", seconds: 24, reverse: true },
  svg: { name: "hibiscus", pos: "tl", seconds: 26 },
  words: { name: "sunflower", pos: "bl", seconds: 26 },
  qr: { name: "tulip", pos: "br", seconds: 24 },
};
const TINT_BY_TOOL = {
  pdf: "var(--color-mint)",
  cv: "var(--color-pink)",
  cover: "var(--color-butter)",
  report: "var(--color-lilac)",
};
const TINTS = ["var(--color-pink)", "var(--color-mint)", "var(--color-butter)", "var(--color-lilac)"];

// بطاقات الأدوات (تُستخدم في صفحة /tools وصفحة أدوات PDF)
export function ToolCards({ tools, cols = "sm:grid-cols-2" }) {
  return (
    <ul className={`list-none p-0 m-0 grid gap-4 sm:gap-5 ${cols}`}>
      {tools.map((tool, i) => {
        const Icon = ICONS[tool.slug] ?? FileText;
        return (
          <li key={tool.path} className="min-w-0">
            <a
              href={linkTo(tool.path)}
              className="panel !rounded-[24px] h-full relative overflow-hidden flex flex-col gap-3 p-5 sm:ps-5 sm:pl-24 no-underline text-ink transition-transform hover:-translate-y-0.5"
              style={{ background: TINT_BY_TOOL[tool.slug] ?? TINTS[i % TINTS.length] }}
            >
              {FLOWERS[tool.slug] && <SpinFlower {...FLOWERS[tool.slug]} />}
              <span className="relative w-14 h-14 rounded-2xl border-2 border-ink bg-card grid place-items-center">
                <Icon size={28} strokeWidth={2.2} aria-hidden="true" />
              </span>
              <span className="relative text-[22px] font-extrabold leading-tight">{t(tool.name)}</span>
              <span className="relative text-[16px] leading-relaxed">{t(tool.short)}</span>
              <span className="relative mt-auto inline-flex items-center gap-1.5 font-bold">
                {t("افتح الأداة")}
                <ArrowLeft size={18} strokeWidth={2.6} aria-hidden="true" />
              </span>
            </a>
          </li>
        );
      })}
    </ul>
  );
}
