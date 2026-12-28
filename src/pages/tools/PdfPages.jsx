import { noteToolError } from "../../lib/toolEvents";
import { useEffect, useState } from "react";
import { ArrowLeft, ArrowRight, RotateCcw, RotateCw, Trash2, Undo2 } from "lucide-react";
import { PDF_HUB, PDF_TOOLS } from "../../../shared/tools";
import { ToolShell } from "./ToolShell";
import { baseName, downloadBlob, formatBytes, loadPdfLib, MAX_TOTAL_BYTES, num, pdfErrorMessage } from "./pdf/engine";
import { FileBar, PageThumb, useSinglePdf } from "./pdf/shared";
import { ErrorNote, FileDrop, ProgressPanel, ResultCard } from "./pdf/ui";
import { translate as t } from "../../lib/i18n";

// ثلاث أدوات من نفس المكوّن: تدوير الصفحات، حذف صفحات، وترتيب الصفحات (يجمع الثلاثة)
const MODES = {
  rotate: { slug: "rotate", suffix: "مدوّر", action: "طبّق التدوير", intro: "دوّر كل صفحة بزر التدوير، أو دوّر الكل مرة وحدة." },
  delete: { slug: "delete", suffix: "بعد الحذف", action: "احذف الصفحات المحددة", intro: "اضغط على الصفحة اللي تبي تحذفها، وتقدر ترجّعها بالضغط مرة ثانية." },
  organize: { slug: "organize", suffix: "مرتّب", action: "احفظ الملف", intro: "اسحب الصفحة لمكانها الجديد (أو استخدم الأسهم)، ودوّر أو احذف أي صفحة." },
};

function Editor({ mode }) {
  const cfg = MODES[mode];
  const meta = PDF_TOOLS.find((t) => t.slug === cfg.slug);
  const { file, doc, loading, error, setError, choose, reset } = useSinglePdf();
  const [pages, setPages] = useState([]);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState(null);
  // سحب الصفحات بالماوس (الكمبيوتر). على الجوال تبقى الأسهم
  const [drag, setDrag] = useState(null);
  const [over, setOver] = useState(null);

  useEffect(() => {
    setPages(file ? Array.from({ length: file.pageCount }, (_, i) => ({ id: i + 1, n: i + 1, rot: 0, del: false })) : []);
    setResult(null);
  }, [file]);

  const update = (id, patch) => {
    setResult(null);
    setPages((list) => list.map((p) => (p.id === id ? { ...p, ...(typeof patch === "function" ? patch(p) : patch) } : p)));
  };
  const rotateAll = (delta) => {
    setResult(null);
    setPages((list) => list.map((p) => ({ ...p, rot: (p.rot + delta + 360) % 360 })));
  };
  const move = (index, to) => {
    if (to < 0 || to >= pages.length) return;
    setResult(null);
    setPages((list) => {
      const next = [...list];
      [next[index], next[to]] = [next[to], next[index]];
      return next;
    });
  };

  // ينقل الصفحة لمكان جديد (مو تبديل): الصفحات اللي بينهم تتزحزح
  const moveTo = (from, to) => {
    if (from === null || to === null || from === to) return;
    setResult(null);
    setPages((list) => {
      const next = [...list];
      const [item] = next.splice(from, 1);
      next.splice(to, 0, item);
      return next;
    });
  };
  const dragProps = (i) =>
    mode !== "organize"
      ? {}
      : {
          draggable: true,
          onDragStart: (e) => {
            setDrag(i);
            e.dataTransfer.effectAllowed = "move";
            e.dataTransfer.setData("text/plain", String(i));
          },
          onDragOver: (e) => {
            e.preventDefault();
            e.dataTransfer.dropEffect = "move";
            if (over !== i) setOver(i);
          },
          onDrop: (e) => {
            e.preventDefault();
            moveTo(drag ?? Number(e.dataTransfer.getData("text/plain")), i);
            setDrag(null);
            setOver(null);
          },
          onDragEnd: () => {
            setDrag(null);
            setOver(null);
          },
        };

  const kept = pages.filter((p) => !p.del);
  const changed = pages.some((p, i) => p.del || p.rot !== 0 || p.n !== i + 1);

  const run = async () => {
    setError("");
    if (!kept.length) return setError(t("لازم تبقى صفحة وحدة على الأقل."));
    setBusy(true);
    try {
      const { PDFDocument, degrees } = await loadPdfLib();
      const src = await PDFDocument.load(file.bytes, { updateMetadata: false });
      const out = await PDFDocument.create();
      const copied = await out.copyPages(src, kept.map((p) => p.n - 1));
      copied.forEach((page, i) => {
        if (kept[i].rot) page.setRotation(degrees((page.getRotation().angle + kept[i].rot) % 360));
        out.addPage(page);
      });
      setResult(new Blob([await out.save({ useObjectStreams: true })], { type: "application/pdf" }));
    } catch (e) {
      noteToolError(e);
      setError(pdfErrorMessage(e, file.name));
    } finally {
      setBusy(false);
    }
  };

  return (
    <ToolShell meta={meta} parent={PDF_HUB}>
      <div className="grid gap-5">
        {!file ? (
          <FileDrop accept="application/pdf,.pdf" disabled={loading} onFiles={choose} title={t("اضغط واختر ملف PDF (أو اسحبه هنا)")} hint={t("ملف واحد · لين {v0}", { v0: formatBytes(MAX_TOTAL_BYTES) })} />
        ) : (
          <FileBar file={file} disabled={busy} onReset={reset} />
        )}
        {loading && <ProgressPanel label={t("جاري قراءة الملف…")} value={0.5} />}
        <ErrorNote>{error}</ErrorNote>

        {file && (
          <>
            <p className="m-0 text-ink-soft">{t(cfg.intro)}</p>
            {mode !== "delete" && (
              <div className="flex flex-wrap gap-2">
                <button type="button" className="btn btn-sm btn-paper !min-h-10" onClick={() => rotateAll(90)}>
                  <RotateCw size={18} aria-hidden="true" /> {t("دوّر الكل يمين")}
                </button>
                <button type="button" className="btn btn-sm btn-paper !min-h-10" onClick={() => rotateAll(-90)}>
                  <RotateCcw size={18} aria-hidden="true" /> {t("دوّر الكل يسار")}
                </button>
              </div>
            )}
            <ol className="list-none p-0 m-0 grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3" aria-label={t("صفحات الملف")}>
              {pages.map((p, i) => (
                <li
                  key={p.id}
                  {...dragProps(i)}
                  data-nostuck={mode === "organize" ? "" : undefined}
                  className={`rounded-[12px] border-2 bg-card overflow-hidden ${p.del ? "opacity-45" : ""} ${mode === "organize" ? "cursor-grab active:cursor-grabbing" : ""} ${drag === i ? "opacity-40" : ""} ${over === i && drag !== null && drag !== i ? "border-dashed border-[#3f7963] ring-4 ring-[#3f7963]/25" : "border-ink"}`}
                >
                  {mode === "delete" ? (
                    <button type="button" aria-pressed={p.del} aria-label={(p.del ? t("رجّع الصفحة {n}", { n: p.n }) : t("احذف الصفحة {n}", { n: p.n }))} className="block w-full p-0 border-0 bg-transparent cursor-pointer" onClick={() => update(p.id, (x) => ({ del: !x.del }))}>
                      <PageThumb doc={doc} n={p.n} />
                      <span className="block py-1 text-[13px] font-bold">{p.del ? t("صفحة {v0} (محذوفة)", { v0: num(p.n) }) : t("صفحة {v0}", { v0: num(p.n) })}</span>
                    </button>
                  ) : (
                    <>
                      <PageThumb doc={doc} n={p.n} rotation={p.rot} />
                      <div className="flex items-center justify-between gap-1 p-1.5">
                        <span className="text-[13px] font-bold ps-1">{num(p.n)}</span>
                        <span className="flex gap-1">
                          {mode === "organize" && (
                            <>
                              <button type="button" className="icon-btn !w-9 !h-9" aria-label={t("قدّم الصفحة")} disabled={i === 0} onClick={() => move(i, i - 1)}>
                                <ArrowRight size={16} aria-hidden="true" />
                              </button>
                              <button type="button" className="icon-btn !w-9 !h-9" aria-label={t("أخّر الصفحة")} disabled={i === pages.length - 1} onClick={() => move(i, i + 1)}>
                                <ArrowLeft size={16} aria-hidden="true" />
                              </button>
                            </>
                          )}
                          <button type="button" className="icon-btn !w-9 !h-9" aria-label={t("دوّر الصفحة {n}", { n: p.n })} onClick={() => update(p.id, (x) => ({ rot: (x.rot + 90) % 360 }))}>
                            <RotateCw size={16} aria-hidden="true" />
                          </button>
                          {mode === "organize" && (
                            <button type="button" className="icon-btn !w-9 !h-9" aria-label={(p.del ? t("رجّع الصفحة {n}", { n: p.n }) : t("احذف الصفحة {n}", { n: p.n }))} onClick={() => update(p.id, (x) => ({ del: !x.del }))}>
                              {p.del ? <Undo2 size={16} aria-hidden="true" /> : <Trash2 size={16} aria-hidden="true" />}
                            </button>
                          )}
                        </span>
                      </div>
                    </>
                  )}
                </li>
              ))}
            </ol>
            <p className="m-0 text-[14px] text-ink-soft">
              {t("{n} صفحة بتبقى من {total}", { n: num(kept.length), total: num(pages.length) })}
            </p>
            {!result && (
              <div className="sticky bottom-3 z-10">
                <button type="button" className="btn btn-pink" disabled={busy || !changed} onClick={run}>
                  {busy ? t("جاري الحفظ…") : t(cfg.action)}
                </button>
              </div>
            )}
          </>
        )}

        {result && (
          <ResultCard title={t("جاهز!")} onDownload={() => downloadBlob(result, `${baseName(file.name)}-${t(cfg.suffix)}.pdf`)} onReset={reset}>
            <p className="m-0">{formatBytes(result.size)}</p>
          </ResultCard>
        )}
      </div>
    </ToolShell>
  );
}

export const PdfRotate = () => <Editor mode="rotate" />;
export const PdfDelete = () => <Editor mode="delete" />;
export const PdfOrganize = () => <Editor mode="organize" />;
