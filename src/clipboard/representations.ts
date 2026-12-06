import { eqtxt, chatgpt } from "../adapters";
import {
  emptySession,
  message,
  id,
  mathRun,
  textRun,
  type Message,
  type MathRun,
} from "../model";

export const CUSTOM = "web application/vnd.mathbridge.eqtxt+json";
export const EVENT_NATIVE = "application/vnd.mathbridge.eqtxt+json";
export const MAX_BYTES = 1_000_000;
export type Representations = Record<string, string>;
import type { FidelityReport } from "../sdk/fidelity";
export type { Preservation } from "../sdk/fidelity";
export type Report = {
  operation: "copy" | "paste";
  availableTypes: string[];
  selectedRepresentation: string;
  nativeStructureRecovered: boolean;
  fidelity: FidelityReport;
  warnings: string[];
};
export type Recovery = { message: Message; report: Report };
export function bounded(s: string) {
  if (s.length > MAX_BYTES || new TextEncoder().encode(s).length > MAX_BYTES)
    throw Error("Clipboard representation exceeds 1 MB.");
  return s;
}
function nativeMessage(source: string): Message {
  const s = eqtxt.import!(bounded(source)).value;
  if (s.chats.A.length !== 1 || s.chats.B.length)
    throw Error("Clipboard payload requires exactly one message in Chat A.");
  const m = s.chats.A[0];
  if (
    m.blocks.length > 100 ||
    m.blocks.reduce((n, b) => n + b.runs.length, 0) > 1000
  )
    throw Error("Clipboard payload exceeds 100 blocks or 1000 runs.");
  return m;
}
export function reportFor(
  operation: Report["operation"],
  types: string[],
  selected: string,
  native: boolean,
  math: boolean,
  warnings: string[] = [],
): Report {
  return {
    operation,
    availableTypes: types,
    selectedRepresentation: selected,
    nativeStructureRecovered: operation === "paste" && native,
    fidelity: {
      textualContent: "preserved",
      mathematicalStructure: math
        ? native
          ? "preserved"
          : "partial"
        : "not-applicable",
      originalSource: math
        ? native
          ? "preserved"
          : "partial"
        : "not-applicable",
      visualFidelity: "partial",
      editability: math ? (native ? "preserved" : "partial") : "not-applicable",
    },
    warnings,
  };
}
export function prepare(content: Message | MathRun): Representations {
  const m =
    "blocks" in content
      ? structuredClone(content)
      : {
          id: id(),
          blocks: [
            {
              id: id(),
              kind: "paragraph" as const,
              runs: [structuredClone(content)],
            },
          ],
        };
  const s = emptySession();
  s.chats.A = [m];
  const native = bounded(eqtxt.export(s).value);
  nativeMessage(native);
  // All untrusted values enter the detached DOM as text or attribute values.
  const doc = document.implementation.createHTMLDocument("");
  const root = doc.createElement("div");
  root.setAttribute("data-mathbridge-clipboard", "1");
  root.setAttribute("data-mathbridge-session", native);
  for (const b of m.blocks) {
    const p = doc.createElement("p");
    if (b.align === "center" || b.align === "right") p.style.textAlign = b.align;
    for (const r of b.runs) {
      const span = doc.createElement("span");
      span.textContent = r.kind === "text" ? r.text : chatgpt.export(r).value;
      if (r.kind === "text" && r.style) {
        if (r.style.bold) span.style.fontWeight = "700";
        if (r.style.italic) span.style.fontStyle = "italic";
        const decoration = [
          r.style.underline ? "underline" : "",
          r.style.strike ? "line-through" : "",
        ]
          .filter(Boolean)
          .join(" ");
        if (decoration) span.style.textDecoration = decoration;
      }
      p.append(span);
    }
    root.append(p);
  }
  return {
    "text/plain": bounded(chatgpt.export(m).value),
    "text/html": bounded(root.outerHTML),
    [CUSTOM]: native,
  };
}
type Piece =
  | { kind: "text"; text: string }
  | { kind: "math"; source: string; mode: "inline" | "display"; ownLine: boolean };

function pushText(pieces: Piece[], text: string) {
  if (!text) return;
  const last = pieces.at(-1);
  if (last?.kind === "text") last.text += text;
  else pieces.push({ kind: "text", text });
}

/** Next unescaped marker. `\$` is not a delimiter. */
function findMarker(source: string, from: number, marker: string): number {
  for (let i = from; i < source.length; i++) {
    if (source.startsWith("\\$", i)) {
      i += 1;
      continue;
    }
    if (source.startsWith(marker, i)) return i;
  }
  return -1;
}

/** A backslash command, or a script attached with braces, is enough to treat the body as LaTeX. */
function looksLikeLatex(body: string) {
  return /\\[a-zA-Z]+/.test(body) || /[\^_]\{/.test(body);
}

/**
 * Chat copies often drop the backslash from `\[ ... \]`, leaving a `[` line,
 * the formula, and a `]` line. A whole line `[ formula ]` is the same shape.
 * Parentheses are left alone: `( ... )` is ordinary prose.
 */
function promoteBareDisplayBrackets(source: string) {
  const lines = source.split("\n");
  const out: string[] = [];
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (/^\s*\[\s*$/.test(line)) {
      let close = -1;
      for (let j = i + 1; j < lines.length; j++) {
        if (/^\s*\]\s*$/.test(lines[j])) {
          close = j;
          break;
        }
      }
      if (close > i) {
        const body = lines.slice(i + 1, close).join("\n").trim();
        if (body && looksLikeLatex(body)) {
          out.push("$$", body, "$$");
          i = close;
          continue;
        }
      }
    }
    const same = line.match(/^\s*\[([^\]\n]+)\]\s*$/);
    const inline = same?.[1].trim() ?? "";
    if (inline && looksLikeLatex(inline)) {
      out.push("$$", inline, "$$");
      continue;
    }
    out.push(line);
  }
  return out.join("\n");
}

const OLD_FONTS: Record<string, string> = {
  rm: "mathrm",
  it: "mathit",
  bf: "mathbf",
  sf: "mathsf",
  tt: "mathtt",
  cal: "mathcal",
};

function controlWord(source: string, index: number) {
  if (source[index] !== "\\") return null;
  let end = index + 1;
  if (end >= source.length || !/[A-Za-z]/.test(source[end])) return null;
  while (end < source.length && /[A-Za-z]/.test(source[end])) end++;
  return { name: source.slice(index + 1, end), end };
}

function skipSpace(source: string, index: number) {
  let i = index;
  while (i < source.length && /[ \t\r\n]/.test(source[i])) i++;
  return i;
}

function matchingBrace(source: string, open: number) {
  let depth = 0;
  for (let i = open; i < source.length; i++) {
    if (source[i] === "\\" && i + 1 < source.length) {
      i++;
      continue;
    }
    if (source[i] === "{") depth++;
    else if (source[i] === "}") {
      depth--;
      if (depth === 0) return i;
    }
  }
  return source.length;
}

/** Old TeX font switches become the MathLive commands, through the end of their group. */
function normalizePastedLatex(source: string): string {
  let out = "";
  let i = 0;
  while (i < source.length) {
    const word = controlWord(source, i);
    if (word && OLD_FONTS[word.name]) {
      const rest = source.slice(skipSpace(source, word.end));
      return out + `\\${OLD_FONTS[word.name]}{${normalizePastedLatex(rest)}}`;
    }
    if (word) {
      out += source.slice(i, word.end);
      i = word.end;
      continue;
    }
    if (source[i] === "\\" && i + 1 < source.length) {
      out += source.slice(i, i + 2);
      i += 2;
      continue;
    }
    if (source[i] === "{") {
      const close = matchingBrace(source, i);
      const inner = source.slice(i + 1, close === source.length ? source.length : close);
      const lead = inner.match(/^[ \t\r\n]*/)?.[0].length ?? 0;
      const opened = controlWord(inner, lead);
      if (opened && OLD_FONTS[opened.name]) {
        const rest = inner.slice(skipSpace(inner, opened.end));
        const fonted = `\\${OLD_FONTS[opened.name]}{${normalizePastedLatex(rest)}}`;
        const keepBraces = /[_^]$/.test(out) || /\\[A-Za-z]+$/.test(out);
        out += keepBraces ? `{${fonted}}` : fonted;
      } else out += `{${normalizePastedLatex(inner)}}`;
      i = close === source.length ? source.length : close + 1;
      continue;
    }
    out += source[i];
    i++;
  }
  return out;
}

function scanPlain(source: string): Piece[] {
  source = promoteBareDisplayBrackets(source);
  const pieces: Piece[] = [];
  let i = 0;
  while (i < source.length) {
    if (source.startsWith("\\$", i)) {
      pushText(pieces, "$");
      i += 2;
      continue;
    }
    if (
      source.startsWith("\\\\(", i) ||
      source.startsWith("\\\\)", i) ||
      source.startsWith("\\\\[", i) ||
      source.startsWith("\\\\]", i)
    ) {
      pushText(pieces, source.slice(i + 1, i + 3));
      i += 3;
      continue;
    }
    if (source.startsWith("\\(", i) || source.startsWith("\\[", i)) {
      const display = source.startsWith("\\[", i);
      const close = source.indexOf(display ? "\\]" : "\\)", i + 2);
      if (close >= 0) {
        const after = close + 2;
        let body = source.slice(i + 2, close);
        const lineBounded =
          display &&
          (i === 0 || source[i - 1] === "\n") &&
          (after === source.length || source[after] === "\n");
        if (lineBounded) {
          if (body.startsWith("\n")) body = body.slice(1);
          if (body.endsWith("\n")) body = body.slice(0, -1);
          if (body.length) {
            pieces.push({ kind: "math", source: body, mode: "display", ownLine: true });
            i = after;
            continue;
          }
        }
        pieces.push({
          kind: "math",
          source: source.slice(i + 2, close),
          mode: display ? "display" : "inline",
          ownLine: false,
        });
        i = after;
        continue;
      }
    }
    if (source.startsWith("$$", i)) {
      const close = findMarker(source, i + 2, "$$");
      if (close >= 0) {
        let body = source.slice(i + 2, close);
        if (body.startsWith("\n")) body = body.slice(1);
        if (body.endsWith("\n")) body = body.slice(0, -1);
        if (body.length) {
          pieces.push({ kind: "math", source: body, mode: "display", ownLine: true });
          i = close + 2;
          continue;
        }
      }
      pushText(pieces, "$$");
      i += 2;
      continue;
    }
    if (source[i] === "$") {
      const close = findMarker(source, i + 1, "$");
      if (close >= 0 && !source.startsWith("$$", close)) {
        const body = source.slice(i + 1, close);
        if (body.length && !/^\s/.test(body) && !/\s$/.test(body)) {
          pieces.push({ kind: "math", source: body, mode: "inline", ownLine: false });
          i = close + 1;
          continue;
        }
      }
      pushText(pieces, "$");
      i += 1;
      continue;
    }
    pushText(pieces, source[i]);
    i += 1;
  }
  for (let index = 0; index < pieces.length; index++) {
    const piece = pieces[index];
    if (piece.kind !== "math" || !piece.ownLine) continue;
    const previous = pieces[index - 1];
    if (previous?.kind === "text" && previous.text.endsWith("\n"))
      previous.text = previous.text.slice(0, -1);
    const next = pieces[index + 1];
    // The display closes its own paragraph. A following blank-line separator
    // must not start the next paragraph with an empty row.
    if (next?.kind === "text")
      next.text = next.text.replace(/^\n{1,2}/, "");
  }
  return pieces;
}

export type CopyAsFormat = "dollars" | "parens" | "latex";

function escapeLiteralDollars(text: string) {
  return text.replaceAll("$", "\\$");
}

/** Keep prose from being read back as math. `$...$` is escaped only when it would parse as math. */
function escapeParenProse(text: string) {
  let out = "";
  for (let i = 0; i < text.length; ) {
    if (
      text.startsWith("\\(", i) ||
      text.startsWith("\\)", i) ||
      text.startsWith("\\[", i) ||
      text.startsWith("\\]", i)
    ) {
      out += "\\" + text.slice(i, i + 2);
      i += 2;
      continue;
    }
    if (text.startsWith("$$", i)) {
      const close = findMarker(text, i + 2, "$$");
      if (close >= 0) {
        let body = text.slice(i + 2, close);
        if (body.startsWith("\n")) body = body.slice(1);
        if (body.endsWith("\n")) body = body.slice(0, -1);
        if (body.length) {
          out += "\\$\\$" + text.slice(i + 2, close) + "\\$\\$";
          i = close + 2;
          continue;
        }
      }
    }
    if (text[i] === "$") {
      const close = findMarker(text, i + 1, "$");
      if (close >= 0 && !text.startsWith("$$", close)) {
        const body = text.slice(i + 1, close);
        if (body.length && !/^\s/.test(body) && !/\s$/.test(body) && !body.includes("\n")) {
          out += "\\$" + body + "\\$";
          i = close + 1;
          continue;
        }
      }
    }
    out += text[i];
    i += 1;
  }
  return out;
}

function serializeRun(run: Message["blocks"][number]["runs"][number], format: "dollars" | "parens") {
  if (run.kind === "text")
    return format === "dollars" ? escapeLiteralDollars(run.text) : escapeParenProse(run.text);
  return format === "dollars" ? `$${run.source}$` : `\\(${run.source}\\)`;
}

function serializeBlock(block: Message["blocks"][number], format: "dollars" | "parens") {
  let out = "";
  const runs = block.runs;
  for (let index = 0; index < runs.length; index++) {
    const run = runs[index];
    const display = run.kind === "math" && run.mode === "display";
    if (!display) {
      out += serializeRun(run, format);
      continue;
    }
    const open = format === "dollars" ? "$$" : "\\[";
    const close = format === "dollars" ? "$$" : "\\]";
    if (out.length && !out.endsWith("\n")) out += "\n";
    out += `${open}\n${run.source}\n${close}`;
    const next = runs[index + 1];
    if (next) out += "\n";
  }
  return out;
}

/** Plain text for the Copy as menu. Formatting is omitted. `latex` is equations only. */
export function copyAsText(content: Message, format: CopyAsFormat): string {
  const text =
    format === "latex"
      ? content.blocks
          .flatMap((block) => block.runs)
          .filter((run) => run.kind === "math")
          .map((run) => run.source)
          .join("\n")
      : content.blocks.map((block) => serializeBlock(block, format)).join("\n");
  return text ? bounded(text) : "";
}

export function parsePlain(source: string): {
  message: Message;
  math: boolean;
  warnings: string[];
} {
  bounded(source);
  if (!source.length) throw Error("Clipboard contains no text.");
  const pieces = scanPlain(source);
  const blocks: Message["blocks"] = [];
  let runs: Message["blocks"][number]["runs"] = [];
  let count = 0;
  const flush = (blank = false) => {
    if (!runs.length) {
      if (!blank) return;
      runs = [textRun()];
    }
    if (++count > 1000) throw Error("Clipboard text exceeds 1000 runs.");
    blocks.push({ id: id(), kind: "paragraph", runs });
    runs = [];
  };
  const addMath = (piece: Extract<Piece, { kind: "math" }>) => {
    const run = mathRun(normalizePastedLatex(piece.source));
    run.mode = piece.mode;
    run.metadata.origin = "clipboard:text/plain";
    runs.push(run);
    if (runs.length > 1000) throw Error("Clipboard text exceeds 1000 runs.");
  };
  for (const piece of pieces) {
    if (piece.kind === "math" && piece.ownLine) {
      flush();
      addMath(piece);
      flush();
      continue;
    }
    if (piece.kind === "math") {
      addMath(piece);
      continue;
    }
    const lines = piece.text.split("\n");
    lines.forEach((line, index) => {
      if (index > 0) flush(true);
      if (line) runs.push({ ...textRun(), text: line });
    });
  }
  flush();
  if (!blocks.length) blocks.push({ id: id(), kind: "paragraph", runs: [textRun()] });
  const m = message();
  m.blocks = blocks;
  const s = emptySession();
  s.chats.A = [m];
  nativeMessage(eqtxt.export(s).value);
  return {
    message: m,
    math: blocks.some((block) => block.runs.some((run) => run.kind === "math")),
    warnings: [
      "Plain-text fallback: \\(...\\), \\[...\\], $...$, $$...$$, and a bare [ ] block whose inside is LaTeX are reconstructed when they are closed. ( ... ) is left as prose. Original IDs, metadata and arbitrary prose mathematics cannot be recovered. No mathematical equivalence is inferred.",
    ],
  };
}
function parseHtml(source: string): {
  message: Message;
  native: boolean;
  math: boolean;
  warnings: string[];
} {
  bounded(source);
  const doc = new DOMParser().parseFromString(source, "text/html");
  const allowed = new Set([
    "HTML",
    "HEAD",
    "META",
    "BODY",
    "DIV",
    "P",
    "SPAN",
    "BR",
    "B",
    "I",
    "EM",
    "STRONG",
    "PRE",
    "CODE",
    "UL",
    "OL",
    "LI",
  ]);
  const nodes = doc.querySelectorAll("*");
  if (nodes.length > 5000) throw Error("Clipboard HTML has too many elements.");
  for (const node of nodes) {
    if (!allowed.has(node.tagName))
      throw Error(
        `Unsafe or unsupported clipboard HTML element: ${node.tagName}.`,
      );
    for (const attr of node.attributes) {
      if (
        attr.name.startsWith("on") ||
        ["src", "href", "srcdoc"].includes(attr.name)
      )
        throw Error("Unsafe clipboard HTML attribute.");
    }
  }
  const roots = doc.querySelectorAll("[data-mathbridge-clipboard]");
  if (roots.length) {
    if (roots.length !== 1) throw Error("Ambiguous EQtxt HTML payload.");
    const root = roots[0];
    if (root.getAttribute("data-mathbridge-clipboard") !== "1")
      throw Error("Unsupported clipboard HTML version.");
    const native = root.getAttribute("data-mathbridge-session");
    if (!native) throw Error("Missing EQtxt HTML payload.");
    const m = nativeMessage(native);
    return {
      message: m,
      native: true,
      math: m.blocks.some((b) => b.runs.some((r) => r.kind === "math")),
      warnings: [
        "Recovered validated EQtxt data carried by HTML; visual layout may differ.",
      ],
    };
  }
  // Reconstruct text from detached nodes, never insert incoming DOM into the page.
  const text = (node: Node): string =>
    node.nodeType === Node.TEXT_NODE
      ? (node.textContent ?? "")
      : node instanceof Element
        ? node.tagName === "BR"
          ? "\n"
          : Array.from(node.childNodes).map(text).join("") +
            (["P", "DIV", "LI", "PRE"].includes(node.tagName) ? "\n" : "")
        : "";
  const parsed = parsePlain(Array.from(doc.body.childNodes).map(text).join(""));
  return {
    ...parsed,
    native: false,
    warnings: [
      "Unrecognized safe HTML reduced to text; styling and native metadata are lost.",
      ...parsed.warnings,
    ],
  };
}
const FOREIGN_SKIP = new Set(["SCRIPT", "STYLE", "NOSCRIPT", "TEMPLATE", "HEAD"]);
const FOREIGN_BLOCK = new Set([
  "P",
  "DIV",
  "LI",
  "PRE",
  "H1",
  "H2",
  "H3",
  "H4",
  "H5",
  "H6",
  "TR",
  "BLOCKQUOTE",
  "SECTION",
  "ARTICLE",
  "UL",
  "OL",
  "TABLE",
  "MJX-CONTAINER",
]);
const FOREIGN_ALLOWED = new Set([
  "HTML",
  "HEAD",
  "META",
  "BODY",
  "DIV",
  "P",
  "SPAN",
  "BR",
  "B",
  "I",
  "EM",
  "STRONG",
  "PRE",
  "CODE",
  "UL",
  "OL",
  "LI",
]);

function tagName(el: Element) {
  return el.tagName.toUpperCase();
}

function isMathWidget(el: Element) {
  const tag = tagName(el);
  if (tag === "MATH" || tag === "SEMANTICS" || tag === "MJX-CONTAINER") return true;
  const cls = el.getAttribute("class") ?? "";
  return /(^|\s)katex($|\s)/.test(cls) || /(^|\s)katex-mathml($|\s)/.test(cls);
}

function texOf(el: Element): string | null {
  const data = el.getAttribute("data-latex") ?? el.getAttribute("data-math");
  if (data?.trim() && (isMathWidget(el) || el.children.length === 0)) return data.trim();
  if (tagName(el) === "ANNOTATION") {
    const encoding = (el.getAttribute("encoding") ?? "").toLowerCase();
    if (encoding === "application/x-tex" || encoding === "text/x-tex")
      return el.textContent?.trim() || null;
  }
  if (!isMathWidget(el)) return null;
  const annotation = el.querySelector("annotation");
  const encoding = (annotation?.getAttribute("encoding") ?? "").toLowerCase();
  if (encoding === "application/x-tex" || encoding === "text/x-tex")
    return annotation?.textContent?.trim() || null;
  return null;
}

function isDisplay(el: Element) {
  const cls = el.getAttribute("class") ?? "";
  if (/(^|\s)katex-display($|\s)/.test(cls)) return true;
  if (el.closest(".katex-display, mjx-container[display='true']")) return true;
  const display = el.getAttribute("display");
  return display === "true" || display === "block";
}

function wrapTex(tex: string, display: boolean) {
  const body = tex.trim();
  if (
    (body.startsWith("$$") && body.endsWith("$$") && body.length > 4) ||
    (body.startsWith("$") && body.endsWith("$")) ||
    (body.startsWith("\\(") && body.endsWith("\\)")) ||
    (body.startsWith("\\[") && body.endsWith("\\]"))
  )
    return body;
  return display ? `$$${body}$$` : `\\(${body}\\)`;
}

function skipRendered(el: Element) {
  const cls = el.getAttribute("class") ?? "";
  if (/(^|\s)katex-html($|\s)/.test(cls)) return true;
  return (
    el.getAttribute("aria-hidden") === "true" &&
    !!el.closest(".katex, mjx-container")
  );
}

/** Text only. Math widgets contribute their TeX, never the rendered glyphs or the markup. */
function foreignText(node: Node): string {
  if (node.nodeType === Node.TEXT_NODE) return node.textContent ?? "";
  if (!(node instanceof Element)) return "";
  if (FOREIGN_SKIP.has(tagName(node)) || skipRendered(node)) return "";
  const tex = texOf(node);
  if (tex) return wrapTex(tex, isDisplay(node));
  if (tagName(node) === "BR") return "\n";
  const inner = Array.from(node.childNodes).map(foreignText).join("");
  return inner + (FOREIGN_BLOCK.has(tagName(node)) ? "\n" : "");
}

function readForeignHtml(source: string): {
  text: string;
  disallowed: boolean;
  hasTex: boolean;
} {
  const doc = new DOMParser().parseFromString(source, "text/html");
  const nodes = [...doc.querySelectorAll("*")];
  if (nodes.length > 5000) return { text: "", disallowed: true, hasTex: false };
  let disallowed = false;
  let hasTex = false;
  for (const node of nodes) {
    if (!FOREIGN_ALLOWED.has(tagName(node))) disallowed = true;
    for (const attr of node.attributes) {
      if (
        attr.name.startsWith("on") ||
        ["src", "href", "srcdoc"].includes(attr.name)
      )
        disallowed = true;
    }
    if (texOf(node)) hasTex = true;
  }
  const text = Array.from(doc.body?.childNodes ?? [])
    .map(foreignText)
    .join("")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
  return { text, disallowed, hasTex };
}

function recoverUnchecked(
  data: Representations,
  types = Object.keys(data),
): Recovery {
  const unsupported = types.filter(
    (t) => ![CUSTOM, EVENT_NATIVE, "text/html", "text/plain"].includes(t),
  );
  let m: Message,
    native = false,
    math = false,
    selected = "",
    warnings: string[] = [];
  // A malformed richer recognized payload fails closed instead of silently downgrading.
  if (CUSTOM in data || EVENT_NATIVE in data) {
    selected = CUSTOM in data ? CUSTOM : EVENT_NATIVE;
    m = nativeMessage(data[selected]);
    native = true;
    math = m.blocks.some((b) => b.runs.some((r) => r.kind === "math"));
  } else if ("text/html" in data) {
    const html = data["text/html"];
    // Native EQtxt HTML fails closed. It never falls back to text/plain.
    if (html.includes("data-mathbridge-clipboard")) {
      selected = "text/html";
      const result = parseHtml(html);
      m = result.message;
      native = result.native;
      math = result.math;
      warnings = result.warnings;
    } else {
      const foreign = readForeignHtml(html);
      const plain = "text/plain" in data ? data["text/plain"] : "";
      let source = "";
      let note = "";
      if (foreign.hasTex && foreign.text.length > 0) {
        selected = "text/html";
        source = foreign.text;
        note =
          "TeX annotations were read from the HTML. Rendered glyphs were not pasted.";
      } else if ((foreign.disallowed || foreign.text.length === 0) && plain.length > 0) {
        selected = "text/plain";
        source = plain;
        note = "Foreign HTML was not inserted. Used the plain-text copy.";
      } else if (foreign.text.length > 0) {
        selected = "text/html";
        source = foreign.text;
        note = "Unrecognized HTML reduced to text; markup was not inserted.";
      } else throw Error("Could not read that paste.");
      const result = parsePlain(source);
      m = result.message;
      math = result.math;
      warnings = [note, ...result.warnings];
    }
  } else if ("text/plain" in data) {
    selected = "text/plain";
    const result = parsePlain(data[selected]);
    m = result.message;
    math = result.math;
    warnings = result.warnings;
  } else
    throw Error(
      "Clipboard has no supported EQtxt, HTML or plain-text representation.",
    );
  if (selected === "text/html" && !native) {
    warnings.push("HTML whitespace and block layout reduced to plain text.");
  }
  warnings.push(
    ...unsupported.map((t) => `Unsupported representation ignored: ${t}`),
  );
  if (native)
    warnings.push(
      "Source and structure preserved; visual similarity is not a claim of mathematical equivalence.",
    );
  const report = reportFor("paste", types, selected, native, math, warnings);
  if (selected === "text/html" && !native)
    report.fidelity.textualContent = "partial";
  return { message: m, report };
}

export function recover(
  data: Representations,
  types = Object.keys(data),
): Recovery {
  try {
    return recoverUnchecked(data, types);
  } catch (error) {
    const failure = error instanceof Error ? error : new Error(String(error));
    Object.assign(failure, { availableTypes: types });
    throw failure;
  }
}
