import { fence, codeSpan } from "./raw";
import { listMarker } from "../model/lists";
import { mergedRuns, safeHref } from "../model/styles";
import type { TextStyle } from "../model";
import MarkdownIt from "markdown-it";
import { adapter, asSession, generatedMath, inputText, report, reject } from "./common";
import { emptySession, message, textRun, type Run, type Content, type Message } from "../sdk";
import { checkLatex } from "./mathml";
const parser = new MarkdownIt({
  html: false,
  linkify: false,
  typographer: false,
  maxNesting: 32,
});
// Tokenize even rejected destinations so we can retain just the label.
// Never render HTML. Apply the scheme allowlist when creating the mark.
parser.validateLink = () => true;
parser.normalizeLink = (href) => href;
parser.inline.ruler.before(
  "escape",
  "mathbridge_math",
  (state: any, silent: boolean) => {
    const start = state.pos;
    const src: string = state.src;
    let open = "",
      close = "",
      display = false;
    if (src.startsWith("\\(", start)) {
      open = "\\(";
      close = "\\)";
    } else if (src.startsWith("\\[", start)) {
      open = "\\[";
      close = "\\]";
      display = true;
    } else if (src.startsWith("$$", start)) {
      open = "$$";
      close = "$$";
      display = true;
    } else if (src[start] === "$" && !/\s/.test(src[start + 1] ?? " ")) {
      open = "$";
      close = "$";
    } else return false;
    const missing = (state.mathbridgeMissing ??= new Set<string>());
    if (missing.has(close)) return false;
    let end = start + open.length;
    while (end < src.length) {
      const found = src.indexOf(close, end);
      if (found < 0) {
        missing.add(close);
        return false;
      }
      let escapes = 0;
      for (let i = found - 1; i >= 0 && src[i] === "\\"; i--) escapes++;
      if (escapes % 2) {
        end = found + close.length;
        continue;
      }
      if (open === "$" && (found === start + 1 || /\s/.test(src[found - 1])))
        return false;
      if (!silent) {
        const token = state.push("mathbridge_math", "", 0);
        token.content = src.slice(start + open.length, found);
        token.meta = { display };
      }
      state.pos = found + close.length;
      return true;
    }
    return false;
  },
);
parser.block.ruler.before(
  "fence",
  "mathbridge_display",
  (state: any, startLine: number, endLine: number, silent: boolean) => {
    const begin = state.bMarks[startLine] + state.tShift[startLine];
    const src: string = state.src;
    const open = src.startsWith("$$", begin)
      ? "$$"
      : src.startsWith("\\[", begin)
        ? "\\["
        : "";
    if (!open) return false;
    const close = open === "$$" ? "$$" : "\\]";
    let end = src.indexOf(close, begin + open.length);
    if (end < 0) return false;
    const lineEnd = src.indexOf("\n", end);
    if (
      src.slice(end + close.length, lineEnd < 0 ? src.length : lineEnd).trim()
    )
      return false;
    let next = startLine;
    while (next < endLine && state.bMarks[next] <= end) next++;
    if (!silent) {
      const token = state.push("mathbridge_display", "", 0);
      token.content = src.slice(begin + open.length, end);
      token.map = [startLine, next];
    }
    state.line = next;
    return true;
  },
);
function exportMarkdown(c: Content, validateMath: (source: string) => void): string {
  const s = asSession(c);
  const marker = listMarker();
  return [...s.chats.A, ...s.chats.B]
    .flatMap((m) =>
      m.blocks.map((b) => {
        if (b.codeBlock) {
          marker();
          return fence(b.runs);
        }
        return (
        ("  ".repeat(b.list?.level ?? 0) + marker(b.list) + (b.list ? " " : "")) +
        (b.heading ? "#".repeat(b.heading) + " " : "") +
        mergedRuns(b.runs, true)
          .map((r) => {
            if (r.kind === "text") {
              let body = r.text
                .replaceAll("&", "&amp;")
                .replace(/[\\`*_${}<>#!|~+.-]/g, "\\$&")
                .replaceAll("[", "&#91;")
                .replaceAll("]", "&#93;");
              if (r.style) {
                body = body.replace(/^\s+|\s+$/g, (spaces) =>
                  Array.from(spaces, (c) => "&#" + c.codePointAt(0) + ";").join(""));
                if (r.style.code) body = codeSpan(r.text);
                if (r.style.bold) body = "**" + body + "**";
                if (r.style.italic) body = "*" + body + "*";
                if (r.style.strike) body = "~~" + body + "~~";
              }
              if (r.style?.href) {
                const target = r.style.href.replaceAll("&", "&amp;").replace(/[\\<>]/g, "\\$&");
                const destination = /[ ()]/.test(target) ? "<" + target + ">" : target;
                body = "[" + body + "](" + destination + ")";
              }
              return body;
            }
            validateMath(r.source);
            const closing = r.mode === "display" ? "\\]" : "\\)";
            if (r.source.includes(closing) || r.source.includes("\r"))
              reject(
                "DELIMITER_COLLISION",
                "Mathematical source contains a closing delimiter or CR; choose native .eqtxt for exact source.",
              );
            return r.mode === "display"
              ? `\n\n\\[${r.source}\\]\n\n`
              : `\\(${r.source}\\)`;
          })
          .join("")
        );
      }),
    )
    .join("\n\n");
}
function importMarkdown(source: string, validateMath: (source: string) => void, keepHeadings = false) {
  if (source.includes("\r"))
    reject(
      "UNSUPPORTED_LINE_ENDING",
      "Use LF line endings for exact source import; CR/CRLF is rejected rather than normalized.",
    );
  let markers = 0,
    lines = 0;
  for (let i = 0; i < source.length; i++) {
    if (source[i] === "\n" && ++lines > 10000)
      reject("LIMIT", "Markdown exceeds 10000 lines.");
    if (
      (source[i] === "$" ||
        (source[i] === "\\" && ["(", "["].includes(source[i + 1]))) &&
      ++markers > 4000
    )
      reject("LIMIT", "Markdown exceeds 4000 potential math markers.");
  }
  const sourceLines = source.split("\n");

  let tokens = parser.parse(source, {});
  // Expand compact indentation to the actual width of parent markers for
  // markdown-it. Leave raw fences and ordinary indented prose untouched.
  const widths: number[] = [];
  let changed = false;
  for (const token of tokens) {
    if (!token.map || !["list_item_open", "code_block"].includes(token.type)) continue;
    const [start, end] = token.map;
    for (let line = start; line < (token.type === "code_block" ? end : start + 1); line++) {
      const item = /^( *)([-+*]|\d{1,9}\.) /.exec(sourceLines[line]);
      if (!item) continue;
      const depth = item[1].length / 2;
      if (!Number.isInteger(depth) || depth > widths.length || depth > 32) continue;
      widths.length = depth;
      const extra = widths.reduce((sum, width) => sum + width - 2, 0);
      if (extra) {
        sourceLines[line] = " ".repeat(extra) + sourceLines[line];
        changed = true;
      }
      widths.push(item[2].length + 1);
    }
  }
  if (changed) tokens = parser.parse(sourceLines.join("\n"), {});
  if (tokens.length > 10000) reject("LIMIT", "Too many Markdown tokens.");
  const session = emptySession();
  if (!tokens.length) return session;
  const m = message();
  m.blocks = [];
  let runs: Run[] = [];
  let heading: number | undefined;
  const lists: ("bullet" | "number")[] = [];
  let blockCount = 0;
  const flush = () => {
    if (runs.length) {
      const b = message().blocks[0];
      b.runs = mergedRuns(runs);
      if (lists.length) b.list = { kind: lists.at(-1)!, level: Math.min(2, lists.length - 1) };
      if (heading) b.heading = heading;
      heading = undefined;
      m.blocks.push(b);
      runs = [];
      if (++blockCount > 1000) reject("LIMIT", "Too many Markdown paragraphs.");
    }
  };
  const styles: TextStyle[] = [];
  const marks = new Map([["strong_open", "bold"], ["em_open", "italic"], ["s_open", "strike"]]);
  const plain = (text: string) => {
    if (text) runs.push({ ...textRun(), text, style: styles.at(-1) });
  };
  const math = (latex: string, display: boolean) => {
    validateMath(latex);
    const r = generatedMath(
      latex,
      latex,
      "markdown-latex",
      display ? "display" : "inline",
    );
    r.metadata.origin = "import:markdown:verbatim-latex";
    runs.push(r);
  };
  for (const token of tokens) {
    if (token.type === "bullet_list_open") lists.push("bullet");
    if (token.type === "ordered_list_open") lists.push("number");
    if (token.type.endsWith("_list_close")) lists.pop();
    if (keepHeadings && token.type === "heading_open") heading = Number(token.tag.slice(1));
    if (token.type === "inline") {
      for (const child of token.children ?? []) {
        const mark = marks.get(child.type);
        if (child.type === "link_open") {
          const href = safeHref(child.attrGet("href"));
          styles.push({ ...styles.at(-1), ...(href ? { href } : {}) });
        } else if (mark) styles.push({ ...styles.at(-1), [mark]: true });
        else if (["link_close", "strong_close", "em_close", "s_close"].includes(child.type)) styles.pop();
        else if (child.type === "mathbridge_math")
          math(child.content, !!child.meta?.display);
        else if (child.type === "code_inline")
          runs.push({ ...textRun(), text: child.content, style: { ...styles.at(-1), code: true } });
        else if (["text", "html_inline"].includes(child.type))
          plain(child.content);
        else if (["softbreak", "hardbreak"].includes(child.type)) plain("\n");
        else if (child.type === "image")
          reject(
            "UNSUPPORTED_MARKDOWN",
            "Image syntax is unsupported; no resource will be fetched.",
          );
      }
    } else if (token.type === "mathbridge_display") {
      flush();
      math(token.content, true);
      flush();
    } else if (token.type === "fence") {
      flush();
      const block = message().blocks[0];
      block.codeBlock = true;
      block.runs = [{ ...textRun(), text: token.content.replace(/\n$/, "") }];
      m.blocks.push(block);
      if (++blockCount > 1000) reject("LIMIT", "Too many Markdown paragraphs.");
    } else if (token.type === "code_block") {
      flush();
      plain(token.content);
      flush();
    } else if (
      ["paragraph_close", "heading_close", "list_item_close"].includes(
        token.type,
      )
    )
      flush();
  }
  flush();
  if (m.blocks.length) session.chats.A.push(m);
  return session;
}
// The document editor keeps LaTeX as source, without translating it to
// another mathematical representation. Keep the adapter's stricter contract.
const keepLatexSource = () => {};
export function importMarkdownDocument(source: string): Message {
  return importMarkdown(inputText(source).replace(/\r\n?/g, "\n"), keepLatexSource, true)
    .chats.A[0] ?? message();
}

export function exportMarkdownDocument(document: Message): string {
  return exportMarkdown(document, keepLatexSource);
}

export const markdownAdapter = adapter({
  id: "markdown",
  mime: "text/markdown",
  extension: ".md",
  constructs: [
    "paragraphs", "bullet and numbered lists (levels deeper than 2 clamp to 2)",
    "inline/display delimited math",
    "escaped delimiters",
    "HTTP, HTTPS and mailto links",
    "code spans",
    "fenced code",
  ],
  limitations: [
    "Markdown-it tokenization with a documented math extension. Bold, italic and strike are preserved. Underline, font family, size, color and highlight are omitted and fence info strings (languages) are dropped. IDs, metadata, chat partition and native block grouping are not preserved. CR line endings/closing delimiter collisions rejected.",
  ],
  encode(c) {
    return {
      value: exportMarkdown(c, checkLatex),
      report: report("partial", "partial", "unsupported", [
        "Current LaTeX spelling is retained in explicit delimiters; IDs/provenance/alternates and chat partition are not carried. External editability is unverified.",
      ]),
    };
  },
  decode(s) {
    return {
      value: importMarkdown(s, checkLatex),
      report: report(
        "preserved",
        "partial",
        "preserved",
        [
          "Explicit math source is copied verbatim into a new editable baseline. Bold, italic and strike are retained, code spans and fenced blocks retain literal text; original native metadata was unavailable.",
        ],
        "partial",
      ),
    };
  },
});
