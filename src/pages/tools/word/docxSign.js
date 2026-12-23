// توقيع ملف Word (docx) داخل المتصفح بدون رفع. الطالب يشوف ملفه (docx-preview) ويسحب التوقيع لمكانه،
// ونحط الصورة «عائمة فوق النص» مربوطة بأقرب فقرة: أفقيًا من طرف الصفحة، وعموديًا من بداية الفقرة.
// كذا لو اختلف تقسيم الأسطر شوي بين المعاينة والوورد، التوقيع يبقى عند نفس الكلام.
// ملف docx = مجلد مضغوط فيه word/document.xml. ما نلمس شي غير إضافة الصورة وربطها.
import { strFromU8, strToU8, unzipSync, zipSync } from "fflate";

const W = "http://schemas.openxmlformats.org/wordprocessingml/2006/main";
const NS = {
  wp: "http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing",
  a: "http://schemas.openxmlformats.org/drawingml/2006/main",
  pic: "http://schemas.openxmlformats.org/drawingml/2006/picture",
  r: "http://schemas.openxmlformats.org/officeDocument/2006/relationships",
};
const REL_IMAGE = "http://schemas.openxmlformats.org/officeDocument/2006/relationships/image";
export const EMU_PER_PX = 9525; // بكسل CSS (٩٦ بالإنش)

export const isDocx = (f) => /\.docx$/i.test(f.name);

const parseXml = (s) => {
  const doc = new DOMParser().parseFromString(s, "application/xml");
  if (doc.getElementsByTagName("parsererror").length) throw new Error("BAD_DOCX");
  return doc;
};
const DECL = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';
const serialize = (doc) => {
  const s = new XMLSerializer().serializeToString(doc);
  return s.startsWith("<?xml") ? s : DECL + s;
};
const kids = (el, name) => [...el.childNodes].filter((n) => n.namespaceURI === W && n.localName === name);
const body = (doc) => doc.getElementsByTagNameNS(W, "body")[0];
// الفقرات اللي مباشرة في جسم المستند (مو داخل جدول): هذي اللي نربط فيها التوقيع
export const bodyParagraphs = (doc) => kids(body(doc), "p");
const textOf = (p) => [...p.getElementsByTagNameNS(W, "t")].map((t) => t.textContent).join("");

function mainPartPath(files) {
  const types = files["[Content_Types].xml"] && strFromU8(files["[Content_Types].xml"]);
  const m = types?.match(/PartName="\/([^"]+)"[^>]*ContentType="application\/vnd\.openxmlformats-officedocument\.wordprocessingml\.document\.main\+xml"/);
  return m?.[1] ?? "word/document.xml";
}

export function openDocx(bytes) {
  let files;
  try {
    files = unzipSync(bytes);
  } catch {
    throw new Error("BAD_DOCX");
  }
  const path = mainPartPath(files);
  if (!files[path]) throw new Error("BAD_DOCX");
  const xml = strFromU8(files[path]);
  const doc = parseXml(xml);
  if (!body(doc)) throw new Error("BAD_DOCX");
  return { bytes, files, path, xml, paras: bodyParagraphs(doc).map(textOf) };
}

function addRootNamespaces(doc) {
  const root = doc.documentElement;
  for (const [p, uri] of Object.entries(NS)) if (!root.getAttribute(`xmlns:${p}`)) root.setAttributeNS("http://www.w3.org/2000/xmlns/", `xmlns:${p}`, uri);
}

function anchorRun(doc, { relId, cx, cy, id, x, y }) {
  const xml = `<w:r xmlns:w="${W}" xmlns:wp="${NS.wp}" xmlns:a="${NS.a}" xmlns:pic="${NS.pic}" xmlns:r="${NS.r}"><w:drawing><wp:anchor distT="0" distB="0" distL="0" distR="0" simplePos="0" relativeHeight="${251659264 + id}" behindDoc="0" locked="0" layoutInCell="1" allowOverlap="1"><wp:simplePos x="0" y="0"/><wp:positionH relativeFrom="page"><wp:posOffset>${x}</wp:posOffset></wp:positionH><wp:positionV relativeFrom="paragraph"><wp:posOffset>${y}</wp:posOffset></wp:positionV><wp:extent cx="${cx}" cy="${cy}"/><wp:effectExtent l="0" t="0" r="0" b="0"/><wp:wrapNone/><wp:docPr id="${id}" name="Signature ${id}"/><wp:cNvGraphicFramePr><a:graphicFrameLocks noChangeAspect="1"/></wp:cNvGraphicFramePr><a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:pic><pic:nvPicPr><pic:cNvPr id="${id}" name="signature.png"/><pic:cNvPicPr/></pic:nvPicPr><pic:blipFill><a:blip r:embed="${relId}"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill><pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="${cx}" cy="${cy}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr></pic:pic></a:graphicData></a:graphic></wp:anchor></w:drawing></w:r>`;
  return doc.importNode(parseXml(xml).documentElement, true);
}

// pi = رقم الفقرة في bodyParagraphs، x = بعد طرف الصفحة الأيسر، y = بعد بداية الفقرة (ممكن سالب)، كلها EMU
export function signDocxAt(opened, { pi, x, y, cx, cy, png }) {
  const files = { ...opened.files };
  const doc = parseXml(opened.xml);
  addRootNamespaces(doc);
  const para = bodyParagraphs(doc)[pi];
  if (!para) throw new Error("NO_PARAGRAPH");

  const relsPath = opened.path.replace(/([^/]+)$/, "_rels/$1.rels");
  const rels = parseXml(files[relsPath] ? strFromU8(files[relsPath]) : `${DECL}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"/>`);
  const ids = new Set([...rels.documentElement.childNodes].map((n) => n.getAttribute?.("Id")));
  const dir = opened.path.includes("/") ? opened.path.slice(0, opened.path.lastIndexOf("/") + 1) : "";
  let n = 1;
  while (ids.has(`rIdSatrSig${n}`) || files[`${dir}media/satr-signature-${n}.png`]) n++;
  const relId = `rIdSatrSig${n}`;
  files[`${dir}media/satr-signature-${n}.png`] = png;
  const rel = rels.createElementNS("http://schemas.openxmlformats.org/package/2006/relationships", "Relationship");
  rel.setAttribute("Id", relId);
  rel.setAttribute("Type", REL_IMAGE);
  rel.setAttribute("Target", `media/satr-signature-${n}.png`);
  rels.documentElement.appendChild(rel);
  files[relsPath] = strToU8(serialize(rels));
  let types = strFromU8(files["[Content_Types].xml"]);
  if (!/Extension="png"/i.test(types)) types = types.replace(/<Types[^>]*>/, (m) => `${m}<Default Extension="png" ContentType="image/png"/>`);
  files["[Content_Types].xml"] = strToU8(types);

  const maxId = Math.max(0, ...[...doc.getElementsByTagNameNS(NS.wp, "docPr")].map((d) => Number(d.getAttribute("id")) || 0));
  const run = anchorRun(doc, { relId, cx: Math.round(cx), cy: Math.round(cy), id: maxId + 1, x: Math.round(x), y: Math.round(y) });
  const pPr = kids(para, "pPr")[0];
  para.insertBefore(run, pPr ? pPr.nextSibling : para.firstChild);

  files[opened.path] = strToU8(serialize(doc));
  return zipSync(files, { level: 6 });
}
