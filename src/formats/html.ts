import {
  adapter,
  asSession,
  escapeText,
  report,
  generatedMath,
  reject,
} from "./common";
import { htmlTree, elements, text, serialize, type Tree } from "./tree";
import {
  exportMathML,
  importMathMLNode,
  checkMathML,
  checkLatex,
} from "./mathml";
import {
  emptySession,
  message,
  textRun,
  parseSession,
  type Content,
  type Run,
} from "../sdk";
const allowed = new Set([
  "root",
  "html",
  "head",
  "body",
  "meta",
  "p",
  "div",
  "span",
  "br",
  "strong",
  "b",
  "em",
  "i",
  "code",
  "pre",
  "h1",
  "h2",
  "h3",
  "ul",
  "ol",
  "li",
]);
function sanitize(n: Tree, inMath = false) {
  if (n.name === "math") {
    checkMathML(n);
    return;
  }
  if (inMath || !allowed.has(n.name))
    reject("UNSAFE_HTML", `Unsafe or unsupported HTML element: ${n.name}`);
  for (const [k, v] of Object.entries(n.attrs)) {
    if (
      k.startsWith("on") ||
      [
        "src",
        "href",
        "srcdoc",
        "style",
        "http-equiv",
        "action",
        "formaction",
        "background",
      ].includes(k)
    )
      reject("UNSAFE_HTML", `Unsafe HTML attribute: ${k}`);
    if (
      ![
        "data-mathbridge-document",
        "data-mathbridge-session",
        "data-mathbridge-clipboard",
        "data-mathbridge-latex",
        "data-mode",
        "charset",
        "class",
        "id",
        "lang",
        "title",
      ].includes(k)
    )
      reject("UNSUPPORTED_HTML", `Unsupported HTML attribute: ${k}`);
  }
  for (const child of elements(n)) sanitize(child);
}
function exportHtml(c: Content): string {
  const s = asSession(c);
  const body = [...s.chats.A, ...s.chats.B]
    .flatMap((m) =>
      m.blocks.map(
        (b) =>
          `<p>${b.runs.map((r) => (r.kind === "text" ? `<span>${escapeText(r.text)}</span>` : exportMathML(r))).join("")}</p>`,
      ),
    )
    .join("\n");
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"></head><body><div data-mathbridge-document="1" data-mathbridge-session="${escapeText(JSON.stringify(s))}">${body}</div></body></html>`;
}
function importHtml(source: string) {
  const tree = htmlTree(source);
  sanitize(tree);
  const natives: Tree[] = [];
  const find = (n: Tree) => {
    if ("data-mathbridge-session" in n.attrs) natives.push(n);
    for (const c of elements(n)) find(c);
  };
  find(tree);
  if (natives.length) {
    if (natives.length !== 1)
      reject("INVALID_HTML", "Ambiguous native HTML metadata.");
    const n = natives[0];
    if (
      (n.attrs["data-mathbridge-document"] ??
        n.attrs["data-mathbridge-clipboard"]) !== "1"
    )
      reject(
        "UNSUPPORTED_VERSION",
        "Unsupported MathBridge HTML metadata version.",
      );
    const parsed = parseSession(n.attrs["data-mathbridge-session"]);
    if (!parsed.ok)
      return reject(
        "INVALID_METADATA",
        parsed.errors.map((e) => e.message).join("; "),
      );
    for (const m of [...parsed.value.chats.A, ...parsed.value.chats.B])
      for (const b of m.blocks)
        for (const r of b.runs) if (r.kind === "math") checkLatex(r.source);
    return { value: parsed.value, native: true };
  }
  const s = emptySession();
  const m = message();
  m.blocks = [];
  let runs: Run[] = [];
  const flush = () => {
    if (runs.length) {
      const b = message().blocks[0];
      b.runs = runs;
      m.blocks.push(b);
      runs = [];
    }
  };
  const plain = (t: string) => {
    if (!t) return;
    const last = runs.at(-1);
    if (last?.kind === "text") last.text += t;
    else runs.push({ ...textRun(), text: t });
  };
  const visit = (n: Tree) => {
    if (n.name === "head" || n.name === "meta") return;
    if (n.name === "math") {
      runs.push(importMathMLNode(n, serialize(n)));
      return;
    }
    if (n.attrs["data-mathbridge-latex"] !== undefined) {
      const latex = n.attrs["data-mathbridge-latex"];
      checkLatex(latex);
      if (
        n.attrs["data-mode"] &&
        !["inline", "display"].includes(n.attrs["data-mode"])
      )
        reject("INVALID_METADATA", "Invalid HTML math display mode.");
      const r = generatedMath(
        latex,
        serialize(n),
        "html",
        n.attrs["data-mode"] === "display" ? "display" : "inline",
      );
      r.metadata.origin = "import:html:latex-attribute";
      runs.push(r);
      return;
    }
    if (n.name === "br") {
      plain("\n");
      return;
    }
    const block = ["p", "div", "pre", "h1", "h2", "h3", "li"].includes(n.name);
    if (block) flush();
    if (n.name === "code" || n.name === "pre") plain(text(n));
    else
      for (const c of n.children) {
        if (typeof c === "string") {
          if (c.trim() || !["root", "body", "html"].includes(n.name)) plain(c);
        } else visit(c);
      }
    if (block) flush();
  };
  visit(tree);
  flush();
  if (m.blocks.length) s.chats.A = [m];
  return { value: s, native: false };
}
export const htmlAdapter = adapter({
  id: "html",
  mime: "text/html",
  extension: ".html",
  constructs: [
    "paragraphs",
    "ordered prose/math",
    "inline/display Presentation MathML",
    "native metadata",
    "LaTeX source attributes",
  ],
  limitations: [
    "Safe supported HTML subset; arbitrary web pages, scripts, resources and links are rejected. Native metadata authoritative; appearance is not an equivalence proof.",
  ],
  encode(c) {
    return {
      value: exportHtml(c),
      report: report("preserved", "preserved", "unsupported", [
        "Native v1 data and readable Presentation MathML are included. Metadata-aware MathBridge recovery is exact; other applications may strip metadata or expose only presentation/text. External editability unverified.",
      ]),
    };
  },
  decode(s) {
    const result = importHtml(s);
    return {
      value: result.value,
      report: report(
        result.native ? "preserved" : "partial",
        result.native ? "preserved" : "partial",
        "preserved",
        [
          result.native
            ? "Validated native metadata was recovered; visible presentation is not proven mathematically equivalent."
            : "Foreign HTML styling/chat metadata were unavailable. Unsupported math is rejected; plain text remains prose.",
        ],
        "preserved",
      ),
    };
  },
});
