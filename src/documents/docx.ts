import { highlights, highlightName, mergedRuns, safeHref, sameStyle } from "../model/styles";
import {
  emptySession,
  message,
  textRun,
  id,
  validateContent,
  validateSession,
  success,
  failure,
  fromErrors,
  type Content,
  type Session,
  type MathRun,
  type BinaryAdapter,
  type Message,
  mathRun,
} from "../sdk";
import { FormatError, asSession, report, reject } from "../formats/common";
import { NS, serializeOffice, parseXml, kids, content, attr, xmlText, type X } from "./xml";
import type { TextStyle } from "../model";
import { readZip, writeZip } from "./zip";
import { importOmml, exportOmml, mathParagraph } from "./omml";
export const DOCX_MIME =
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document";
const MAIN =
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml";
const CTYPES = new Set([
  "image/png",
  "image/jpeg",
  MAIN,
  "application/xml",
  "application/vnd.openxmlformats-package.relationships+xml",
  "application/vnd.openxmlformats-package.core-properties+xml",
  ...[
    "styles",
    "settings",
    "numbering",
    "fontTable",
    "webSettings",
    "header",
    "footer",
    "footnotes",
    "endnotes",
    "comments",
  ].map(
    (s) =>
      `application/vnd.openxmlformats-officedocument.wordprocessingml.${s}+xml`,
  ),
  "application/vnd.openxmlformats-officedocument.theme+xml",
  "application/vnd.openxmlformats-officedocument.extended-properties+xml",
  "application/vnd.openxmlformats-officedocument.custom-properties+xml",
]);
export function resolvePart(base: string, target: string): string {
  if (!target || /[\\%?#:\u0000-\u0020]/.test(target))
    reject("INVALID_RELATIONSHIP", "Unsupported internal relationship target.");
  const result = target.startsWith("/") ? [] : base.split("/").filter(Boolean);
  for (const p of target.split("/")) {
    if (!p || p === ".") continue;
    if (p === "..") {
      if (!result.length)
        reject("INVALID_RELATIONSHIP", "Relationship escapes package.");
      result.pop();
    } else result.push(p);
  }
  return result.join("/");
}
export function inspectDocx(bytes: Uint8Array): {
  xml: X;
  part: string;
  parts: Map<string, Uint8Array>;
  links: Map<string, string>;
  numbering?: X;
} {
  const parts = readZip(bytes);
  const links = new Map<string, string>();
  const trees = new Map<string, X>();
  const decoder = new TextDecoder("utf-8", { fatal: true }),
    budget = { nodes: 0 };
  for (const [name, data] of parts)
    if (name.endsWith(".xml") || name.endsWith(".rels"))
      trees.set(name, parseXml(decoder.decode(data), budget));
  const ct = trees.get("[Content_Types].xml");
  if (!ct || ct.ns !== NS.ct || ct.name !== "Types")
    return reject("INVALID_DOCX", "Missing content types.");
  const defaults = new Map<string, string>(),
    overrides = new Map<string, string>();
  for (const n of kids(ct)) {
    if (
      n.ns !== NS.ct ||
      !["Default", "Override"].includes(n.name) ||
      kids(n).length
    )
      reject("INVALID_CONTENT_TYPE", "Unsupported content type declaration.");
    const type = n.attrs.ContentType;
    if (!CTYPES.has(type))
      reject(
        "UNSUPPORTED_CONTENT_TYPE",
        `Unsupported/active content type ${type}.`,
      );
    const isOverride = n.name === "Override";
    const key = isOverride
      ? resolvePart("", n.attrs.PartName)
      : n.attrs.Extension;
    const map = isOverride ? overrides : defaults;
    if (!key || map.has(key))
      reject("INVALID_CONTENT_TYPE", "Duplicate/invalid content type.");
    map.set(key, type);
    if (isOverride && !parts.has(key))
      reject("INVALID_CONTENT_TYPE", "Content type refers to a missing part.");
  }
  for (const name of parts.keys())
    if (name !== "[Content_Types].xml") {
      if (!name.endsWith(".xml") && !name.endsWith(".rels"))
        reject(
          "UNSUPPORTED_DOCX_PART",
          `Unsupported non-XML part ${name}; images, embedded objects and macros are not imported.`,
        );
      const type = overrides.get(name) ?? defaults.get(name.split(".").at(-1)!);
      if (!type || !CTYPES.has(type))
        reject("INVALID_CONTENT_TYPE", `Missing/unsupported type for ${name}.`);
      if (
        name.endsWith(".rels") &&
        type !== "application/vnd.openxmlformats-package.relationships+xml"
      )
        reject("INVALID_CONTENT_TYPE", "Relationship part has incorrect type.");
    }
  let main: string | undefined;
  const rootRelationships = trees.get("_rels/.rels");
  if (!rootRelationships)
    reject("INVALID_DOCX", "Missing package relationships.");
  for (const [name, tree] of trees)
    if (name.endsWith(".rels")) {
      if (tree.ns !== NS.p || tree.name !== "Relationships")
        reject("INVALID_RELATIONSHIP", "Invalid relationships root.");
      const base =
        name === "_rels/.rels" ? "" : name.replace(/_rels\/[^/]+\.rels$/, "");
      if (
        name !== "_rels/.rels" &&
        !parts.has(name.replace("/_rels/", "/").replace(/\.rels$/, ""))
      )
        reject("INVALID_RELATIONSHIP", "Relationships owner part is missing.");
      const ids = new Set<string>();
      for (const r of kids(tree)) {
        if (r.ns !== NS.p || r.name !== "Relationship" || kids(r).length)
          reject("INVALID_RELATIONSHIP", "Unexpected relationship markup.");
        if (!r.attrs.Id || r.attrs.Id.length > 100 || ids.has(r.attrs.Id))
          reject(
            "INVALID_RELATIONSHIP",
            "Invalid or duplicate relationship ID.",
          );
        ids.add(r.attrs.Id);
        if (name === "word/_rels/document.xml.rels" &&
            r.attrs.Type === `${NS.r}/hyperlink` && r.attrs.TargetMode === "External") {
          const href = safeHref(r.attrs.Target);
          if (href) links.set(r.attrs.Id, href);
          continue;
        }
        if (r.attrs.TargetMode && r.attrs.TargetMode !== "Internal")
          reject(
            "EXTERNAL_RELATIONSHIP",
            "External non-link relationships are rejected; nothing is fetched.",
          );
        const allowedRelations = new Set([
          "officeDocument",
          "styles",
          "settings",
          "numbering",
          "fontTable",
          "webSettings",
          "theme",
          "header",
          "footer",
          "footnotes",
          "endnotes",
          "comments",
          "core-properties",
          "extended-properties",
          "custom-properties",
        ]);
        if (!allowedRelations.has((r.attrs.Type ?? "").split("/").at(-1)!))
          reject("UNSUPPORTED_RELATIONSHIP", "Unsupported relationship type.");
        const target = resolvePart(base, r.attrs.Target);
        if (!parts.has(target))
          reject(
            "INVALID_RELATIONSHIP",
            `Missing relationship target ${target}.`,
          );
        if (
          !/^http:\/\/schemas\.(?:openxmlformats\.org|microsoft\.com)\//.test(
            r.attrs.Type ?? "",
          )
        )
          reject("INVALID_RELATIONSHIP", "Unsupported relationship type URI.");
        if (
          name === "_rels/.rels" &&
          r.attrs.Type === `${NS.r}/officeDocument`
        ) {
          if (main)
            reject("INVALID_DOCX", "Multiple main document relationships.");
          main = target;
        }
      }
    }
  if (!main || overrides.get(main) !== MAIN)
    return reject(
      "INVALID_DOCX",
      "Expected one Word DOCX main document (not macros/templates).",
    );
  const xml = trees.get(main);
  if (!xml || xml.ns !== NS.w || xml.name !== "document")
    return reject("INVALID_DOCX", "Invalid Word document root.");
  const bodies = kids(xml).filter((n) => n.ns === NS.w && n.name === "body");
  if (bodies.length !== 1 || kids(xml).length !== 1)
    reject("INVALID_DOCX", "Expected one Word body.");
  return { xml: bodies[0], part: main, parts, links, numbering: trees.get("word/numbering.xml") };
}
const wordProps = new Set([
  "pPr",
  "rPr",
  "sectPr",
  "pStyle",
  "rStyle",
  "rFonts",
  "sz",
  "szCs",
  "b",
  "bCs",
  "i",
  "iCs",
  "lang",
  "color",
  "spacing",
  "jc",
  "ind",
  "tabs",
  "tab",
  "pgSz",
  "pgMar",
  "pgNumType",
  "formProt",
  "cols",
  "docGrid",
  "shd",
  "bidi",
  "contextualSpacing",
  "keepNext",
  "keepLines",
  "widowControl",
  "snapToGrid",
  "textDirection",
  "outlineLvl",
  "pageBreakBefore",
  "titlePg",
  "type",
  "rtl",
  "noProof",
  "vanish",
  "u",
  "strike",
  "highlight",
  "vertAlign",
]);
function ignoreProperties(x: X) {

  if (x.ns === NS.w && x.name === "numPr" &&
      kids(x).some(c => c.name === "numId") &&
      kids(x).every(c => c.ns === NS.w && !kids(c).length &&
        (c.name === "ilvl" || (c.name === "numId" && /^\d+$/.test(attr(c, "val", NS.w) ?? ""))))) return;
  if (x.ns !== NS.w || !wordProps.has(x.name))
    reject("UNSUPPORTED_WORD_FEATURE", `Unsupported Word property ${x.name}.`);
  for (const c of kids(x)) ignoreProperties(c);
}
function fingerprint(node: X): string {
  const parts: string[] = [node.ns, node.name];
  for (const [key, value] of Object.entries(node.attrs).sort())
    parts.push(key, value);
  for (const child of node.children) {
    if (typeof child === "string") {
      if (child.trim()) parts.push(child);
    } else parts.push(fingerprint(child));
  }
  return parts.join("\u0001");
}
function storedLatexMatches(node: X, latex: string, mode: "inline" | "display") {
  try {
    const sample = mathRun(latex);
    sample.mode = mode;
    const actual = fingerprint(node);
    // Older EQtxt files used literal matrix fences and longer n-ary operands.
    return fingerprint(parseXml(exportOmml(sample))) === actual ||
      fingerprint(parseXml(exportOmml(sample, true))) === actual;
  } catch {
    return false;
  }
}
function readStoredLatex(parts: Map<string, Uint8Array>): string[] {
  const part = parts.get("word/eqtxt-source.xml");
  if (!part) return [];
  const tree = parseXml(new TextDecoder("utf-8", { fatal: true }).decode(part));
  if (tree.name !== "eqtxt") return [];
  return kids(tree)
    .filter((node) => node.name === "eq")
    .map((node) => content(node));
}
function textStyle(props: X | undefined): TextStyle | undefined {
  if (!props) return;
  const names = new Set(kids(props).map((node) => node.name));
  const style: TextStyle = {};
  if (wordValue(props, "rStyle") === "EQtxtCode") style.code = true;
  if (names.has("b") || names.has("bCs")) style.bold = true;
  if (names.has("i") || names.has("iCs")) style.italic = true;
  if (names.has("u")) style.underline = true;
  if (names.has("strike")) style.strike = true;
  const fonts = kids(props).find(c => c.name === "rFonts");
  const family = fonts && (attr(fonts, "ascii", NS.w) || attr(fonts, "hAnsi", NS.w));
  const size = Number(wordValue(props, "sz")) / 2;
  const color = wordValue(props, "color");
  const shading = kids(props).find(c => c.name === "shd");
  const highlight = wordValue(props, "highlight") ?? (shading && highlightName(attr(shading, "fill", NS.w)));
  if (family) style.fontFamily = family;
  if (size > 0 && Number.isFinite(size)) style.fontSizePt = size;
  if (color && /^[a-f0-9]{6}$/i.test(color)) style.color = color;
  if (highlight && Object.hasOwn(highlights, highlight)) style.highlight = highlight;
  return Object.keys(style).length ? style : undefined;
}
function paragraphAlign(props: X | undefined): "center" | "right" | undefined {
  const jc = props && kids(props).find((node) => node.ns === NS.w && node.name === "jc");
  const value = jc?.attrs[`{${NS.w}}val`];
  if (value === "center") return "center";
  if (value === "right" || value === "end") return "right";
}
function hasDeletion(node: X, ...path: string[]): boolean {
  return kids(node).some(c => c.ns === NS.w && c.name === path[0] &&
    (path.length === 1 || hasDeletion(c, ...path.slice(1))));
}

// Resolve revision wrappers before paragraph, field and equation processing.
function acceptChanges(parent: X) {
  const accepted: X["children"] = [];
  let join: X | undefined;
  for (const child of parent.children) {
    if (typeof child === "string") {
      accepted.push(child);
      continue;
    }
    const word = child.ns === NS.w;
    if (word && (child.name === "del" ||
        (child.name === "tr" && hasDeletion(child, "trPr", "del")))) continue;
    const paragraph = word && child.name === "p";
    const deletedBreak = paragraph && hasDeletion(child, "pPr", "rPr", "del");
    acceptChanges(child);
    if (word && child.name === "ins") {
      for (const item of child.children) accepted.push(item);
    } else if (paragraph && join) {
      for (const item of child.children) join.children.push(item);
    } else accepted.push(child);
    if (paragraph) join = deletedBreak ? join ?? child : undefined;
    else if (word && child.name === "tbl") join = undefined;
  }
  parent.children = accepted;
}

// The editor only stores paragraphs. Traverse nested tables in row/cell order.
function* paragraphs(parent: X): Generator<X> {
  const allowed: Record<string, string[]> = {
    body: ["p", "tbl", "sectPr"],
    tbl: ["tblPr", "tblGrid", "tr"],
    tr: ["tblPrEx", "trPr", "tc"],
    tc: ["tcPr", "p", "tbl"],
  };
  if (parent.children.some(v => typeof v === "string" && v.trim()))
    reject("INVALID_DOCX", "Unexpected text outside paragraphs.");
  for (const node of kids(parent)) {
    if (node.ns !== NS.w || !allowed[parent.name].includes(node.name))
      reject("UNSUPPORTED_WORD_FEATURE", `Unsupported ${parent.name} child ${node.name}.`);
    if (node.name === "p") yield node;
    else if (node.name === "sectPr") ignoreProperties(node);
    else if (Object.hasOwn(allowed, node.name)) yield* paragraphs(node);
    else checkTableProperties(node);
  }
}

function checkTableProperties(node: X) {
  if (node.ns !== NS.w || ["p", "r", "t", "tbl"].includes(node.name) ||
      node.children.some(v => typeof v === "string" && v.trim()))
    reject("UNSUPPORTED_WORD_FEATURE", "Unexpected table property content.");
  for (const child of kids(node)) checkTableProperties(child);
}

function* paragraphContent(parent: X, links: Map<string, string>, href?: string):
    Generator<{ node: X; href?: string }> {
  for (const child of kids(parent)) {
    if (child.ns === NS.w && ["fldSimple", "hyperlink"].includes(child.name)) {
      if (child.children.some(v => typeof v === "string" && v.trim()))
        reject("INVALID_DOCX", "Unexpected field text outside runs.");
      const target = child.name === "hyperlink" ? links.get(attr(child, "id", NS.r) ?? "") : href;
      yield* paragraphContent(child, links, target);
    } else yield { node: child, href };
  }
}

function wordValue(parent: X, name: string) {
  const child = kids(parent).find(c => c.ns === NS.w && c.name === name);
  return child && attr(child, "val", NS.w);
}

export function decodeDocx(bytes: Uint8Array): Session {
  const { xml, parts, links, numbering } = inspectDocx(bytes);
  const numbers = new Map<string, string>();
  const levels = new Map<string, "number" | "bullet">();
  for (const node of numbering ? kids(numbering) : []) {
    if (node.ns !== NS.w) continue;
    if (node.name === "num")
      numbers.set(attr(node, "numId", NS.w)!, wordValue(node, "abstractNumId")!);
    if (node.name === "abstractNum")
      for (const level of kids(node).filter(c => c.name === "lvl"))
        levels.set(attr(node, "abstractNumId", NS.w) + ":" + attr(level, "ilvl", NS.w),
          wordValue(level, "numFmt") === "bullet" ? "bullet" : "number");
  }
  acceptChanges(xml);
  const stored = readStoredLatex(parts);
  let storedIndex = 0;
  const session = emptySession(),
    m = message();
  m.blocks = [];
  // Complex fields can nest and span paragraphs. Only show cached results
  // when every enclosing field has passed its separator.
  const fields: boolean[] = [];
  let instructions = 0;
  let count = 0;
  for (const p of paragraphs(xml)) {
    if (p.children.some((v) => typeof v === "string" && v.trim()))
      reject("INVALID_DOCX", "Unexpected text outside Word runs.");
    const block: Message["blocks"][number] = {
      id: id(),
      kind: "paragraph",
      runs: [],
    };
    const addText = (s: string, style?: TextStyle) => {
      const last = block.runs.at(-1);
      const same =
        last?.kind === "text" &&
        sameStyle(last.style, style);
      if (same && last?.kind === "text") last.text += s;
      else {
        const run = textRun();
        run.text = s;
        if (style) run.style = style;
        block.runs.push(run);
      }
    };
    const adopt = (node: X, mode: "inline" | "display") => {
      if (++count > 256) reject("DOCUMENT_LIMIT", "At most 256 equations.");
      const latex = stored[storedIndex++];
      let run: MathRun;
      try {
        run = importOmml(node, mode);
      } catch (error) {
        if (!(error instanceof FormatError) ||
            !["UNSUPPORTED_OMML", "UNSUPPORTED_MATHML", "UNSUPPORTED_LATEX"].includes(error.code))
          throw error;
        addText(`[unsupported Office Math: ${serializeOffice(node)}]`);
        return;
      }
      if (latex && storedLatexMatches(node, latex, mode)) {
        run.source = latex;
        run.metadata.originalSource = latex;
        run.metadata.origin = "import:omml:original-latex";
      }
      block.runs.push(run);
    };
    for (const { node: n, href } of paragraphContent(p, links)) {
      if (n.ns === NS.w && n.name === "pPr") {
        ignoreProperties(n);
        const style = kids(n).find(c => c.ns === NS.w && c.name === "pStyle");
        const heading = style && /^Heading ?([1-6])$/i.exec(attr(style, "val", NS.w) ?? "");
        if (wordValue(n, "pStyle") === "EQtxtCodeBlock") block.codeBlock = true;
        if (heading) block.heading = Number(heading[1]);
        const num = kids(n).find(c => c.name === "numPr");
        if (num) {
          const numId = wordValue(num, "numId");
          const level = Number(wordValue(num, "ilvl") ?? 0);
          if (numId && numId !== "0" && Number.isInteger(level) && level >= 0) {
            const kind = levels.get(numbers.get(numId) + ":" + level);
            if (kind) block.list = { kind, level: Math.min(2, level) };
          }
        }
        const align = paragraphAlign(n);
        if (align) block.align = align;
        continue;
      }
      if (
        n.ns === NS.w &&
        ["bookmarkStart", "bookmarkEnd", "proofErr"].includes(n.name)
      )
        continue;
      if (n.ns === NS.w && n.name === "r") {
        if (n.children.some((v) => typeof v === "string" && v.trim()))
          reject("INVALID_DOCX", "Unexpected run text outside w:t.");
        const props = kids(n).find((child) => child.ns === NS.w && child.name === "rPr");
        const hidden = props && kids(props).some((child) => child.name === "vanish");
        const marks = textStyle(props);
        const style = href ? { ...marks, href } : marks;
        for (const child of kids(n)) {
          if (child.ns !== NS.w)
            reject("UNSUPPORTED_WORD_FEATURE", "Foreign Word run child.");
          if (child.name === "rPr") {
            ignoreProperties(child);
            continue;
          }
          if (child.name === "fldChar") {
            const type = attr(child, "fldCharType", NS.w);
            if (type === "begin") {
              fields.push(false);
              instructions++;
            } else if (type === "separate" && fields.at(-1) === false) {
              fields[fields.length - 1] = true;
              instructions--;
            } else if (type === "end" && fields.length) {
              if (!fields.pop()) instructions--;
            } else reject("INVALID_DOCX", "Unbalanced Word field.");
            continue;
          }
          if (hidden || instructions || child.name === "instrText") continue;
          if (child.name === "t") {
            if (kids(child).length)
              reject("INVALID_DOCX", "Word text must be text-only.");
            addText(content(child), style);
          } else if (child.name === "tab") addText("\t", style);
          else if (child.name === "br" && !child.attrs[`{${NS.w}}type`])
            addText("\n", style);
          else
            reject(
              "UNSUPPORTED_WORD_FEATURE",
              `Unsupported Word run ${child.name}; images/objects are not flattened.`,
            );
        }
      } else if (n.ns === NS.m && n.name === "oMath") {
        if (!instructions) adopt(n, "inline");
      } else if (n.ns === NS.m && n.name === "oMathPara") {
        if (instructions) continue;
        const maths = mathParagraph(n);
        if (!maths.length) reject("INVALID_DOCX", "Empty math paragraph.");
        for (const o of maths) adopt(o, "display");
      } else
        reject(
          "UNSUPPORTED_WORD_FEATURE",
          `Unsupported paragraph child ${n.name}; unsupported Word content.`,
        );
    }
    if (!block.runs.length) block.runs.push(textRun());
    m.blocks.push(block);
  }
  if (fields.length) reject("INVALID_DOCX", "Unclosed Word field.");
  if (m.blocks.length) session.chats.A = [m];
  const checked = validateSession(session);
  if (!checked.ok)
    return reject(
      "INVALID_DOCUMENT",
      checked.errors.map((e) => e.message).join("; "),
    );
  return checked.value;
}
function wordText(text: string, style?: TextStyle): string {
  const font = style?.fontFamily && xmlText(style.fontFamily);
  const marks = [
    style?.code ? '<w:rStyle w:val="EQtxtCode"/>' : "",
    font ? `<w:rFonts w:ascii="${font}" w:hAnsi="${font}"/>` : "",
    style?.bold ? "<w:b/>" : "",
    style?.italic ? "<w:i/>" : "",
    style?.underline ? `<w:u w:val="single"/>` : "",
    style?.strike ? "<w:strike/>" : "",
    style?.color ? `<w:color w:val="${style.color}"/>` : "",
    style?.fontSizePt ? `<w:sz w:val="${Math.round(style.fontSizePt * 2)}"/>` : "",
    style?.highlight ? `<w:highlight w:val="${style.highlight}"/>` : "",
  ].filter(Boolean);
  const props = marks.length ? `<w:rPr>${marks.join("")}</w:rPr>` : "";
  return `<w:r>${props}${text
    .split(/(\n|\t)/)
    .map((s) =>
      s === "\n"
        ? "<w:br/>"
        : s === "\t"
          ? "<w:tab/>"
          : `<w:t xml:space="preserve">${xmlText(s)}</w:t>`,
    )
    .join("")}</w:r>`;
}
export function encodeDocx(input: Content): Uint8Array {
  const s = asSession(input);
  const checked = validateSession(s);
  if (!checked.ok) reject("INVALID_DOCUMENT", checked.errors[0].message);
  const relationships: string[] = [];
  const paragraphs: string[] = [];
  const sources: string[] = [];
  const instances: string[] = [];
  let previous: string | undefined;
  let eqs = 0;
  for (const m of [...s.chats.A, ...s.chats.B])
    for (const b of m.blocks) {
      let inline = "";
      const style = b.codeBlock ? '<w:pStyle w:val="EQtxtCodeBlock"/>' : b.heading ? `<w:pStyle w:val="Heading${b.heading}"/>` : "";
      const alignment =
        b.align === "center" || b.align === "right"
          ? `<w:jc w:val="${b.align}"/>`
          : "";
      if (b.list && previous !== b.list.kind)
        instances.push(`<w:num w:numId="${instances.length + 1}"><w:abstractNumId w:val="${b.list.kind === "bullet" ? 0 : 1}"/><w:lvlOverride w:ilvl="0"><w:startOverride w:val="1"/></w:lvlOverride></w:num>`);
      previous = b.list?.kind;
      const num = b.list ? `<w:numPr><w:ilvl w:val="${b.list.level}"/><w:numId w:val="${instances.length}"/></w:numPr>` : "";
      const properties = style || alignment || num ? `<w:pPr>${style}${num}${alignment}</w:pPr>` : "";
      const flush = () => {
        if (inline) {
          paragraphs.push(`<w:p>${properties}${inline}</w:p>`);
          inline = "";
        }
      };
      for (const r of mergedRuns(b.runs))
        if (r.kind === "text") {
          const run = wordText(r.text, r.style);
          if (r.style?.href) {
            const id = "rId" + (relationships.length + 1);
            const target = xmlText(r.style.href);
            relationships.push(`<Relationship Id="${id}" Type="${NS.r}/hyperlink" Target="${target}" TargetMode="External"/>`);
            inline += `<w:hyperlink r:id="${id}">${run}</w:hyperlink>`;
          } else inline += run;
        } else {
          if (++eqs > 256) reject("DOCUMENT_LIMIT", "At most 256 equations.");
          sources.push(r.source);
          let math: string;
          try {
            math = exportOmml(r);
          } catch {
            inline += wordText(
              `[unsupported Office Math: ${r.source}]`,
            );
            sources.pop();
            continue;
          }
          if (r.mode === "inline") inline += math;
          else {
            flush();
            paragraphs.push(`<w:p>${properties}<m:oMathPara>${math}</m:oMathPara></w:p>`);
          }
        }
      if (inline) flush();
      else if (!b.runs.some((r) => r.kind === "math" && r.mode === "display"))
        paragraphs.push(properties ? `<w:p>${properties}</w:p>` : "<w:p/>");
    }
  const document = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:document xmlns:w="${NS.w}" xmlns:m="${NS.m}" xmlns:r="${NS.r}"><w:body>${paragraphs.join("")}<w:sectPr/></w:body></w:document>`;
  const blocks = [...s.chats.A, ...s.chats.B].flatMap(m => m.blocks);
  const hasCode = blocks.some(b => b.codeBlock || b.runs.some(r => r.kind === "text" && r.style?.code));
  const hasStyles = hasCode || blocks.some(b => b.heading);
  if (hasStyles)
    relationships.push(`<Relationship Id="styles" Type="${NS.r}/styles" Target="styles.xml"/>`);
  const codeStyles = ["character", "paragraph"].map((type, index) =>
    `<w:style w:type="${type}" w:styleId="EQtxtCode${index ? "Block" : ""}"><w:name w:val="EQtxt Code${index ? " Block" : ""}"/><w:rPr><w:rFonts w:ascii="Consolas" w:hAnsi="Consolas"/></w:rPr></w:style>`
  ).join("");
  const styles = Array.from({ length: 6 }, (_, i) =>
    `<w:style w:type="paragraph" w:styleId="Heading${i + 1}"><w:name w:val="heading ${i + 1}"/><w:pPr><w:outlineLvl w:val="${i}"/></w:pPr></w:style>`
  ).join("");
  if (instances.length)
    relationships.push(`<Relationship Id="numbering" Type="${NS.r}/numbering" Target="numbering.xml"/>`);
  const definitions = ["bullet", "decimal"].map((fmt, index) =>
    `<w:abstractNum w:abstractNumId="${index}"><w:multiLevelType w:val="multilevel"/>` +
    [0, 1, 2].map(level =>
      `<w:lvl w:ilvl="${level}"><w:start w:val="1"/><w:numFmt w:val="${fmt}"/><w:lvlText w:val="${index ? "%" + (level + 1) + "." : "•"}"/><w:pPr><w:ind w:left="${720 * (level + 1)}" w:hanging="360"/></w:pPr></w:lvl>`
    ).join("") + "</w:abstractNum>").join("");
  const bytes = writeZip({
    ...(instances.length ? {
      "word/numbering.xml": `<w:numbering xmlns:w="${NS.w}">${definitions}${instances.join("")}</w:numbering>`,
    } : {}),
    "[Content_Types].xml": `<Types xmlns="${NS.ct}"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="${MAIN}"/>${hasStyles ? '<Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/>' : ""}${instances.length ? '<Override PartName="/word/numbering.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.numbering+xml"/>' : ""}</Types>`,
    "_rels/.rels": `<Relationships xmlns="${NS.p}"><Relationship Id="rId1" Type="${NS.r}/officeDocument" Target="word/document.xml"/></Relationships>`,
    "word/document.xml": document,
    ...(hasStyles ? {
      "word/styles.xml": `<w:styles xmlns:w="${NS.w}">${styles}${hasCode ? codeStyles : ""}</w:styles>`,
    } : {}),
    ...(relationships.length ? {
      "word/_rels/document.xml.rels": `<Relationships xmlns="${NS.p}">${relationships.join("")}</Relationships>`,
    } : {}),
    ...(sources.length
      ? {
          "word/eqtxt-source.xml": `<?xml version="1.0" encoding="UTF-8"?><eqtxt>${sources
            .map((source) => `<eq>${xmlText(source)}</eq>`)
            .join("")}</eqtxt>`,
        }
      : {}),
  });
  inspectDocx(bytes);
  return bytes;
}
const conversion = () =>
  report(
    "partial",
    "partial",
    "partial",
    [
      "Fields become cached content. Revisions are accepted. Table cells flatten to paragraphs in reading order. Headings and basic text marks are retained. Other styles, identities, source spelling and some block grouping are not preserved. Display math splits surrounding prose into separate Word paragraphs. Original OMML is retained as normalized XML provenance. Microsoft Word editability NOT YET VERIFIED.",
    ],
    "partial",
  );
export const docxAdapter: BinaryAdapter = {
  contractVersion: 1,
  id: "docx-omml",
  version: "0.1.0",
  status: "experimental",
  capabilities: [
    { direction: "import", input: "docx", output: "session" },
    ...["session", "message", "math"].map((input) => ({
      direction: "export" as const,
      input,
      output: "docx",
    })),
  ],
  mimeTypes: [DOCX_MIME],
  fileExtensions: [".docx"],
  supportedConstructs: [
    "paragraph prose", "bullet and decimal lists (levels deeper than 2 clamp to 2)",
    "font family, half-point sizes, RGB color and standard highlights",
    "EQtxt Code and EQtxt Code Block styles",
    "heading levels 1–6",
    "HTTP, HTTPS and mailto hyperlinks",
    "cached field results",
    "accepted insertions and deletions",
    "table cells as paragraphs",
    "inline/display OMML",
    "fractions",
    "scripts",
    "radicals",
    "Greek",
    "nary limits",
    "matrices",
    "accents",
    "equation arrays",
  ],
  limitations: [
    "Strict bounded OOXML subset. No arbitrary formatting/objects/macros. No Microsoft Word validation.",
  ],
  import(bytes) {
    try {
      const value = decodeDocx(bytes);
      const r = conversion();
      r.fidelity.editability = "preserved";
      return success(value, r);
    } catch (e) {
      return failure(
        (e as { code?: string }).code ?? "DOCX_IMPORT",
        e instanceof Error ? e.message : String(e),
      );
    }
  },
  export(c) {
    try {
      const kind =
        "chats" in c ? "session" : "blocks" in c ? "message" : "math";
      const v = validateContent(c, kind);
      if (!v.ok) return fromErrors(v.errors);
      return success(encodeDocx(v.value), conversion());
    } catch (e) {
      return failure(
        (e as { code?: string }).code ?? "DOCX_EXPORT",
        e instanceof Error ? e.message : String(e),
      );
    }
  },
};
