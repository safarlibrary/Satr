// توقيع ملف Word (docx) داخل المتصفح بدون رفع: نقرأ نص المستند، نلقى الكلمة اللي يختارها الطالب
// (مثل «التوقيع» أو Signature)، ونحط صورة التوقيع تحتها أو جنبها أو مكانها، ونرجّع ملف docx.
// ملف docx = مجلد مضغوط فيه word/document.xml. ما نلمس أي شي ثاني غير إضافة الصورة وربطها.
import { strFromU8, strToU8, unzipSync, zipSync } from "fflate";

const W = "http://schemas.openxmlformats.org/wordprocessingml/2006/main";
const NS = {
  wp: "http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing",
  a: "http://schemas.openxmlformats.org/drawingml/2006/main",
  pic: "http://schemas.openxmlformats.org/drawingml/2006/picture",
  r: "http://schemas.openxmlformats.org/officeDocument/2006/relationships",
};
const REL_IMAGE = "http://schemas.openxmlformats.org/officeDocument/2006/relationships/image";
const EMU_PER_CM = 360000;

export const isDocx = (f) => /\.docx$/i.test(f.name);

// تشكيل وتطويل ما يأثر على البحث: «التوقيـع» = «التوقيع»
const IGNORE = /[\u064B-\u065F\u0670\u0640]/;
function normalize(text) {
  let out = "";
  const map = [];
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (IGNORE.test(ch)) continue;
    out += ch.toLowerCase().replace(/[أإآ]/, "ا");
    map.push(i);
  }
  return { out, map };
}

const parseXml = (s) => {
  const doc = new DOMParser().parseFromString(s, "application/xml");
  if (doc.getElementsByTagName("parsererror").length) throw new Error("BAD_DOCX");
  return doc;
};

// أقرب فقرة تحتوي العنصر (عشان نص مربع نص داخل فقرة ما ينحسب على الفقرة الخارجية)
const ownerP = (node) => {
  for (let n = node.parentNode; n; n = n.parentNode) if (n.namespaceURI === W && n.localName === "p") return n;
  return null;
};
const insideDeleted = (node) => {
  for (let n = node.parentNode; n; n = n.parentNode) if (n.namespaceURI === W && (n.localName === "del" || n.localName === "delText")) return true;
  return false;
};

// نص كل فقرة مع مكان كل حرف في عناصر w:t
function paragraphs(doc) {
  const list = [];
  for (const p of doc.getElementsByTagNameNS(W, "p")) {
    const segs = [];
    let text = "";
    for (const tNode of p.getElementsByTagNameNS(W, "t")) {
      if (ownerP(tNode) !== p || insideDeleted(tNode)) continue;
      const s = tNode.textContent;
      segs.push({ node: tNode, start: text.length, end: text.length + s.length });
      text += s;
    }
    list.push({ p, text, segs });
  }
  return list;
}

function mainPartPath(files) {
  const types = files["[Content_Types].xml"] && strFromU8(files["[Content_Types].xml"]);
  const m = types?.match(/PartName="\/([^"]+)"[^>]*ContentType="application\/vnd\.openxmlformats-officedocument\.wordprocessingml\.document\.main\+xml"/);
  return m?.[1] ?? "word/document.xml";
}

// نقرأ الملف مرة وحدة ونرجّع كائن نبحث فيه ونوقّع منه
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
  return { files, path, xml, paras: paragraphs(parseXml(xml)).map((p) => p.text) };
}

// كل مكان فيه الكلمة: رقم الفقرة وبدايتها ونهايتها، ومعها شوي من النص اللي حولها للعرض
export function findText(opened, query, limit = 40) {
  const q = normalize(String(query ?? "").trim()).out;
  if (!q) return [];
  const out = [];
  opened.paras.forEach((text, pi) => {
    const { out: norm, map } = normalize(text);
    let from = 0;
    while (out.length < limit) {
      const i = norm.indexOf(q, from);
      if (i < 0) break;
      const start = map[i];
      const end = map[i + q.length - 1] + 1;
      out.push({ pi, start, end, before: text.slice(Math.max(0, start - 40), start), match: text.slice(start, end), after: text.slice(end, end + 40), line: text });
      from = i + q.length;
    }
  });
  return out;
}

// الكلمات اللي غالبًا يجي تحتها التوقيع، نقترحها لو موجودة في الملف
export const SUGGESTED = ["التوقيع", "توقيع", "Signature", "Signed"];

function addRootNamespaces(doc) {
  const root = doc.documentElement;
  for (const [p, uri] of Object.entries(NS)) if (!root.getAttribute(`xmlns:${p}`)) root.setAttributeNS("http://www.w3.org/2000/xmlns/", `xmlns:${p}`, uri);
}

function drawingRun(doc, { relId, cx, cy, id }) {
  const xml = `<w:r xmlns:w="${W}" xmlns:wp="${NS.wp}" xmlns:a="${NS.a}" xmlns:pic="${NS.pic}" xmlns:r="${NS.r}"><w:drawing><wp:inline distT="0" distB="0" distL="0" distR="0"><wp:extent cx="${cx}" cy="${cy}"/><wp:effectExtent l="0" t="0" r="0" b="0"/><wp:docPr id="${id}" name="Signature ${id}"/><wp:cNvGraphicFramePr><a:graphicFrameLocks noChangeAspect="1"/></wp:cNvGraphicFramePr><a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:pic><pic:nvPicPr><pic:cNvPr id="${id}" name="signature.png"/><pic:cNvPicPr/></pic:nvPicPr><pic:blipFill><a:blip r:embed="${relId}"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill><pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="${cx}" cy="${cy}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr></pic:pic></a:graphicData></a:graphic></wp:inline></w:drawing></w:r>`;
  return doc.importNode(parseXml(xml).documentElement, true);
}

const DECL = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';
const serialize = (doc) => {
  const s = new XMLSerializer().serializeToString(doc);
  return s.startsWith("<?xml") ? s : DECL + s;
};

const setText = (tNode, s) => {
  tNode.textContent = s;
  if (/^\s|\s$/.test(s)) tNode.setAttributeNS("http://www.w3.org/XML/1998/namespace", "xml:space", "preserve");
};

// نقسم الكلام عند حرف معيّن ونرجّع العنصر اللي ندخل قبله (أو null = آخر الفقرة)
function splitAt(doc, para, offset) {
  const seg = para.segs.find((s) => offset > s.start && offset < s.end) ?? null;
  if (!seg) {
    // الحد بين عنصرين: ندخل بعد الـ run اللي ينتهي عند هذا الحرف
    const ending = [...para.segs].reverse().find((s) => s.end === offset);
    const r = ending ? ending.node.parentNode : null;
    if (r) return { parent: r.parentNode, before: r.nextSibling };
    const starting = para.segs.find((s) => s.start === offset);
    const r2 = starting?.node.parentNode;
    if (r2) return { parent: r2.parentNode, before: r2 };
    return { parent: para.p, before: null };
  }
  const tNode = seg.node;
  const r = tNode.parentNode;
  const cut = offset - seg.start;
  const full = tNode.textContent;
  setText(tNode, full.slice(0, cut));
  const r2 = doc.createElementNS(W, "w:r");
  const rPr = [...r.childNodes].find((n) => n.localName === "rPr");
  if (rPr) r2.appendChild(rPr.cloneNode(true));
  const t2 = doc.createElementNS(W, "w:t");
  setText(t2, full.slice(cut));
  r2.appendChild(t2);
  while (tNode.nextSibling) r2.appendChild(tNode.nextSibling);
  r.parentNode.insertBefore(r2, r.nextSibling);
  seg.end = offset; // ما بعده صار في عنصر جديد
  return { parent: r.parentNode, before: r2 };
}

// place: below = فقرة جديدة تحت السطر، beside = جنب الكلمة، replace = مكان الكلمة (تنشال)
// align (لـ below): auto = نفس محاذاة السطر، أو right / center / left
export function signDocx(opened, { match, place = "below", align = "auto", widthCm = 4.5, png, ratio }) {
  const files = { ...opened.files };
  const doc = parseXml(opened.xml);
  addRootNamespaces(doc);
  const paras = paragraphs(doc);
  const para = paras[match.pi];
  if (!para || para.text.slice(match.start, match.end) !== match.match) throw new Error("MATCH_GONE");

  // الصورة وربطها
  const relsPath = opened.path.replace(/([^/]+)$/, "_rels/$1.rels");
  const rels = parseXml(files[relsPath] ? strFromU8(files[relsPath]) : `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"/>`);
  const ids = new Set([...rels.documentElement.childNodes].map((n) => n.getAttribute?.("Id")));
  let n = 1;
  while (ids.has(`rIdSatrSig${n}`) || files[`word/media/satr-signature-${n}.png`]) n++;
  const relId = `rIdSatrSig${n}`;
  const mediaName = `satr-signature-${n}.png`;
  const dir = opened.path.includes("/") ? opened.path.slice(0, opened.path.lastIndexOf("/") + 1) : "";
  files[`${dir}media/${mediaName}`] = png;
  const rel = rels.createElementNS("http://schemas.openxmlformats.org/package/2006/relationships", "Relationship");
  rel.setAttribute("Id", relId);
  rel.setAttribute("Type", REL_IMAGE);
  rel.setAttribute("Target", `media/${mediaName}`);
  rels.documentElement.appendChild(rel);
  files[relsPath] = strToU8(serialize(rels));
  let types = strFromU8(files["[Content_Types].xml"]);
  if (!/Extension="png"/i.test(types)) types = types.replace(/<Types[^>]*>/, (m) => `${m}<Default Extension="png" ContentType="image/png"/>`);
  files["[Content_Types].xml"] = strToU8(types);

  const maxId = Math.max(0, ...[...doc.getElementsByTagNameNS(NS.wp, "docPr")].map((d) => Number(d.getAttribute("id")) || 0));
  const cx = Math.round(widthCm * EMU_PER_CM);
  const cy = Math.round(cx * ratio);
  const run = drawingRun(doc, { relId, cx, cy, id: maxId + 1 });

  if (place === "below") {
    const p2 = doc.createElementNS(W, "w:p");
    const pPr = doc.createElementNS(W, "w:pPr");
    const oldPPr = [...para.p.childNodes].find((x) => x.localName === "pPr");
    if (align === "auto") {
      for (const x of oldPPr ? [...oldPPr.childNodes] : []) if (["bidi", "jc", "ind"].includes(x.localName)) pPr.appendChild(x.cloneNode(true));
    } else {
      const jc = doc.createElementNS(W, "w:jc");
      jc.setAttributeNS(W, "w:val", align);
      pPr.appendChild(jc);
    }
    const spacing = doc.createElementNS(W, "w:spacing");
    spacing.setAttributeNS(W, "w:before", "0");
    spacing.setAttributeNS(W, "w:after", "0");
    pPr.insertBefore(spacing, pPr.firstChild);
    p2.appendChild(pPr);
    p2.appendChild(run);
    para.p.parentNode.insertBefore(p2, para.p.nextSibling);
  } else {
    // «التوقيع: » جنبها = بعد النقطتين والمسافة، مو بين الكلمة والنقطتين
    let end = match.end;
    if (place === "beside") while (end < para.text.length && /[\s:：\-–]/.test(para.text[end])) end++;
    const at = splitAt(doc, para, end);
    at.parent.insertBefore(run, at.before);
    if (place === "replace") {
      for (const s of para.segs) {
        const a = Math.max(s.start, match.start);
        const b = Math.min(s.end, match.end);
        if (a >= b) continue;
        const txt = s.node.textContent;
        setText(s.node, txt.slice(0, a - s.start) + txt.slice(b - s.start));
      }
    }
  }

  files[opened.path] = strToU8(serialize(doc));
  return zipSync(files, { level: 6 });
}
