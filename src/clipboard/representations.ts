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
export function parsePlain(source: string): {
  message: Message;
  math: boolean;
  warnings: string[];
} {
  bounded(source);
  if (!source.length) throw Error("Clipboard contains no text.");
  const m = message();
  const runs = m.blocks[0].runs;
  runs.length = 0;
  const pattern = /\\\(([\s\S]*?)\\\)|\\\[([\s\S]*?)\\\]/g;
  let offset = 0;
  let match: RegExpExecArray | null;
  while ((match = pattern.exec(source))) {
    if (match.index > offset)
      runs.push({ ...textRun(), text: source.slice(offset, match.index) });
    const r = mathRun(match[1] ?? match[2]);
    r.mode = match[1] !== undefined ? "inline" : "display";
    r.metadata.origin = "clipboard:text/plain";
    runs.push(r);
    offset = pattern.lastIndex;
    if (runs.length > 1000) throw Error("Clipboard text exceeds 1000 runs.");
  }
  if (offset < source.length || !runs.length)
    runs.push({ ...textRun(), text: source.slice(offset) });
  const s = emptySession();
  s.chats.A = [m];
  nativeMessage(eqtxt.export(s).value);
  return {
    message: m,
    math: runs.some((r) => r.kind === "math"),
    warnings: [
      "Plain-text fallback: only explicit \\(...\\) and \\[...\\] delimiters are reconstructed. Original IDs, metadata and arbitrary prose mathematics cannot be recovered. No mathematical equivalence is inferred.",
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
    if (roots.length !== 1) throw Error("Ambiguous MathBridge HTML payload.");
    const root = roots[0];
    if (root.getAttribute("data-mathbridge-clipboard") !== "1")
      throw Error("Unsupported clipboard HTML version.");
    const native = root.getAttribute("data-mathbridge-session");
    if (!native) throw Error("Missing MathBridge HTML payload.");
    const m = nativeMessage(native);
    return {
      message: m,
      native: true,
      math: m.blocks.some((b) => b.runs.some((r) => r.kind === "math")),
      warnings: [
        "Recovered validated MathBridge data carried by HTML; visual layout may differ.",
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
    selected = "text/html";
    const result = parseHtml(data[selected]);
    m = result.message;
    native = result.native;
    math = result.math;
    warnings = result.warnings;
  } else if ("text/plain" in data) {
    selected = "text/plain";
    const result = parsePlain(data[selected]);
    m = result.message;
    math = result.math;
    warnings = result.warnings;
  } else
    throw Error(
      "Clipboard has no supported MathBridge, HTML or plain-text representation.",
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
