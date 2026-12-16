import { fence, codeSpan } from "./raw";
import { highlights, highlightName, mergedRuns, safeHref } from "../model/styles";
import type { TextStyle } from "../model";
/**
 * A source converter, with no Typst evaluation. Supports blank-line-separated
 * paragraphs, = through ====== headings, $inline$ and $ display $ math.
 * Whitespace just inside either delimiter selects display mode, including
 * tabs and line breaks. Export pads both sides with a single space.
 * Math supports ASCII single-letter variables, decimal numbers, parentheses,
 * + - = < > ! . : , |, frac(a, b), sqrt(a), _ and ^ with single or
 * parenthesized arguments, Greek names, number sets, relations, arrows,
 * set operations and the other symbols and shorthands listed below.
 * Named operators below can be bare or take parenthesized arguments.
 * Quoted ASCII names and op("name") support custom identifiers and functions.
 * Unmapped bare names stay literal with their entire equation.
 * Unsupported equations stay whole as prose. Unsupported markup is kept as
 * literal text. Export escapes literal markup and writes unsupported LaTeX as
 * literal $…$ or $$…$$ text. Whitespace and math spelling may be canonicalized.
 */
import { id, message, textRun, type Block, type Message, type Run } from "../sdk";
import { generatedMath, inputText } from "./common";

const greek = [
  "alpha", "beta", "gamma", "delta", "zeta", "eta", "theta", "iota",
  "kappa", "lambda", "mu", "nu", "xi", "pi", "rho", "sigma", "tau", "upsilon",
  "chi", "psi", "omega", "Gamma", "Delta", "Theta", "Lambda", "Xi", "Pi",
  "Sigma", "Upsilon", "Phi", "Psi", "Omega",
];
// Greek letters without distinct TeX commands retain their Unicode identity.
const direct = new Map([
  ["omicron", "ο"], ["Omicron", "Ο"], ["Alpha", "Α"], ["Beta", "Β"],
  ["Epsilon", "Ε"], ["Zeta", "Ζ"], ["Eta", "Η"], ["Iota", "Ι"],
  ["Kappa", "Κ"], ["Mu", "Μ"], ["Nu", "Ν"], ["Rho", "Ρ"],
  ["Tau", "Τ"], ["Chi", "Χ"],
  ["approx.not", "≉"], ["subset.not", "⊄"], ["supset.not", "⊅"],
  ["NN", "ℕ"], ["ZZ", "ℤ"], ["QQ", "ℚ"], ["RR", "ℝ"], ["CC", "ℂ"],
]);
const directNames = new Map([...direct].map(([name, glyph]) => [glyph, name]));
const operators = [
  "sin", "cos", "tan", "ln", "log", "exp", "lim", "arccos", "arcsin", "arctan",
  "arg", "cosh", "cot", "coth", "csc", "deg", "det", "dim", "gcd", "hom",
  "inf", "ker", "lg", "liminf", "limsup", "max", "min", "Pr", "sec", "sinh",
  "sup", "tanh",
];
const namedOperators = new Set([
  "csch", "ctg", "lcm", "id", "im", "mod", "sech", "sinc", "tg", "tr",
]);
const toLatex = new Map([
  ...[...greek, ...operators, "sum", "prod", "partial", "nabla", "times", "div"]
    .map((name): [string, string] => [name, name]),
  ["epsilon", "varepsilon"], ["epsilon.alt", "epsilon"], ["theta.alt", "vartheta"],
  ["phi", "varphi"], ["phi.alt", "phi"], ["rho.alt", "varrho"], ["sigma.alt", "varsigma"],
  ["pi.alt", "varpi"], ["kappa.alt", "varkappa"],
  ["integral", "int"], ["infinity", "infty"], ["dot", "cdot"],
  ["plus.minus", "pm"], ["minus.plus", "mp"], ["lt.eq", "leq"], ["gt.eq", "geq"],
  ["eq.not", "neq"], ["approx", "approx"], ["equiv", "equiv"],
  ["arrow.r", "to"], ["arrow.l", "leftarrow"], ["arrow.l.r", "leftrightarrow"],
  ["arrow.r.double", "Rightarrow"], ["arrow.l.double", "Leftarrow"],
  ["arrow.l.r.double", "Leftrightarrow"], ["in", "in"], ["in.not", "notin"],
  ["subset", "subset"], ["subset.eq", "subseteq"], ["supset", "supset"],
  ["supset.eq", "supseteq"], ["union", "cup"], ["inter", "cap"],
  ["emptyset", "emptyset"], ["forall", "forall"], ["exists", "exists"],
  ["oo", "infty"], ["arrow", "to"], ["arrow.t", "uparrow"], ["arrow.b", "downarrow"],
  ["dots.h", "ldots"], ["dots.h.c", "cdots"], ["integral.double", "iint"],
  ["lt.double", "ll"], ["gt.double", "gg"], ["lt.eq.not", "nleq"], ["gt.eq.not", "ngeq"],
  ["tilde", "sim"], ["tilde.eq", "simeq"], ["tilde.equiv", "cong"],
  ["parallel", "parallel"], ["perp", "perp"],
  ["mapsto", "mapsto"], ["arrow.r.bar", "mapsto"], ["arrow.r.long", "longrightarrow"],
  ["arrow.l.long", "longleftarrow"], ["arrow.l.r.long", "longleftrightarrow"],
  ["arrow.r.hook", "hookrightarrow"], ["arrow.l.hook", "hookleftarrow"],
  ["arrow.r.not", "nrightarrow"], ["arrow.l.not", "nleftarrow"],
  ["arrow.t.b", "updownarrow"], ["arrow.t.double", "Uparrow"], ["arrow.b.double", "Downarrow"],
  ["subset.eq.not", "nsubseteq"], ["supset.eq.not", "nsupseteq"],
  ["subset.neq", "subsetneq"], ["supset.neq", "supsetneq"],
  ["union.big", "bigcup"], ["inter.big", "bigcap"], ["without", "setminus"],
  ["in.rev", "ni"], ["exists.not", "nexists"], ["and", "land"], ["or", "lor"], ["not", "neg"],
  ["integral.cont", "oint"], ["prop", "propto"],
]);
const shorthands = new Map([
  ["->", "arrow.r"], ["<-", "arrow.l"], ["<->", "arrow.l.r"],
  ["=>", "arrow.r.double"], ["<=>", "arrow.l.r.double"],
  ["<=", "lt.eq"], [">=", "gt.eq"], ["!=", "eq.not"], ["...", "dots.h"],
]);
const fromLatex = new Map(
  [...toLatex].reverse().map(([typst, latex]) => [`\\${latex}`, typst]),
);
for (const [alias, symbol] of [
  ["le", "lt.eq"], ["ge", "gt.eq"], ["ne", "eq.not"], ["rightarrow", "arrow.r"],
]) fromLatex.set(`\\${alias}`, symbol);

const accentToTypst = new Map([
  ["hat", "hat"], ["bar", "macron"], ["vec", "arrow"],
  ["dot", "dot"], ["ddot", "dot.double"], ["tilde", "tilde"],
]);
const accentToLatex = new Map([...accentToTypst].map(([tex, typ]) => [typ, tex]));

const punctuation = /^[+\-=<>!.,:|]$/;
const number = /^(?:\d+(?:\.\d+)?|\.\d+)$/;
const variable = /^[a-zA-Z]$/;
const unsupported = Symbol("Unsupported math syntax");

function convertMath(source: string, importing: boolean): string | undefined {
  if (source.length > 5000) return;
  const lexer = importing
    ? /\s+|"(?:\(|\[)"|"[a-zA-Z][a-zA-Z0-9]*"|<->|<=>|->|<-|=>|<=|>=|!=|\.\.\.|[a-zA-Z][a-zA-Z0-9]*(?:\.[a-zA-Z][a-zA-Z0-9]*)*|\d+(?:\.\d+)?|\.\d+|\\,|[^]/g
    : /\s+|\\\\|\\(?:begin|end)\{[pb]?matrix\}|\\(?:mathrm|operatorname)\{[a-zA-Z][a-zA-Z0-9]*\}|\\[a-zA-Z]+|\d+(?:\.\d+)?|\.\d+|[^]/g;
  const matches = [...source.matchAll(lexer)].filter(([token]) => !/^\s/.test(token));
  const tokens = matches.map(([token]) => token);
  let cursor = 0;
  const peek = () => tokens[cursor];
  const take = (token: string) => {
    if (peek() !== token) return false;
    cursor++;
    return true;
  };
  const expect = (token: string) => {
    if (!take(token)) throw unsupported;
  };

  function sequence(stops: string[], depth: number, inArgument = false): string {
    if (depth > 24) throw unsupported;
    const result: string[] = [];
    while (peek() !== undefined && !stops.includes(peek())) {
      const comma = !importing && inArgument && take(",");
      let item = comma ? "\\," : atom(depth);
      const attached = new Set<string>();
      while (peek() === "_" || peek() === "^") {
        const marker = tokens[cursor++];
        if (attached.has(marker)) throw unsupported;
        attached.add(marker);
        let argument: string;
        if (take(importing ? "(" : "{")) {
          argument = sequence([importing ? ")" : "}"], depth + 1);
          expect(importing ? ")" : "}");
        } else {
          const next = peek();
          if (!next || punctuation.test(next)) throw unsupported;
          argument = atom(depth + 1, !importing);
        }
        item += importing
          ? `${marker}{${argument}}`
          : marker + (/^[a-zA-Z0-9]$/.test(argument) ? argument : `(${argument})`);
      }
      result.push(item);
    }
    if (!result.length) throw unsupported;
    return result.join(" ");
  }

  function matrix(token: string, depth: number): string {
    let env = "matrix";
    if (importing) {
      expect("(");
      if (take("delim")) {
        expect(":");
        if (take('"("')) env = "pmatrix";
        else if (take('"["')) env = "bmatrix";
        else throw unsupported;
        expect(",");
      }
    } else {
      env = token.slice("\\begin{".length, -1);
    }
    const end = importing ? ")" : `\\end{${env}}`;
    const column = importing ? "," : "&";
    const row = importing ? ";" : "\\\\";
    const rows: string[] = [];
    let width: number | undefined;
    do {
      const cells: string[] = [];
      do {
        cells.push(sequence([column, row, end], depth + 1, true));
      } while (take(column));
      width ??= cells.length;
      if (width !== cells.length) throw unsupported;
      rows.push(cells.join(importing ? "&" : ", "));
    } while (take(row));
    expect(end);
    if (importing)
      return `\\begin{${env}}${rows.join("\\\\")}\\end{${env}}`;
    const delim = env === "matrix" ? "" : env === "pmatrix" ? 'delim: "(", ' : 'delim: "[", ';
    return `mat(${delim}${rows.join("; ")})`;
  }

  function atom(depth: number, singleLatexToken = false): string {
    if (depth > 24) throw unsupported;
    let token = tokens[cursor++];
    if (!token) throw unsupported;
    // A bare TeX attachment consumes one character, even when followed by digits.
    if (singleLatexToken && token.length > 1 && number.test(token)) {
      tokens.splice(cursor, 0, token.slice(1));
      token = token[0];
    }
    if (token === "(" || (!importing && token === "\\left")) {
      const sized = token !== "(";
      if (sized) expect("(");
      const inner = sequence([sized ? "\\right" : ")"], depth + 1);
      if (sized) expect("\\right");
      expect(")");
      return `(${inner})`;
    }
    if (number.test(token) || variable.test(token) || punctuation.test(token))
      return token;
    if (token === "\\," && importing) return ",";

    if (importing ? token === "mat" : token.startsWith("\\begin{"))
      return matrix(token, depth);

    if (importing) {
      if (namedOperators.has(token)) return `\\operatorname{${token}}`;
      if (token === "op") {
        expect("(");
        const label = tokens[cursor++];
        if (!label || !/^"[a-zA-Z]/.test(label)) throw unsupported;
        expect(")");
        return `\\operatorname{${label.slice(1, -1)}}`;
      }
      if (/^"[a-zA-Z]/.test(token)) return `\\mathrm{${token.slice(1, -1)}}`;
    } else {
      const label = /^\\(mathrm|operatorname)\{([a-zA-Z][a-zA-Z0-9]*)\}$/.exec(token);
      if (label) {
        if (label[1] === "mathrm") return `"${label[2]}"`;
        return namedOperators.has(label[2]) ? label[2] : `op("${label[2]}")`;
      }
    }
    const command = token.slice(1);
    const name = importing ? token : /^(?:dfrac|tfrac)$/.test(command) ? "frac" : command;
    const glyph = importing ? direct.get(token) : directNames.get(token);
    if (glyph) return glyph;
    if (!importing && !token.startsWith("\\")) throw unsupported;
    // A space before "(" keeps symbols such as dot in operator position.
    const call = importing && peek() === "(" &&
      matches[cursor - 1].index + token.length === matches[cursor].index;
    const accent = importing ? (call && accentToLatex.get(name)) : accentToTypst.get(name);
    const unary = name === "sqrt" ? name : accent;
    if (name === "frac" || unary) {
      expect(importing ? "(" : "{");
      const first = sequence(importing ? [",", ")"] : ["}"], depth + 1, true);
      if (unary) {
        expect(importing ? ")" : "}");
        return importing ? `\\${unary}{${first}}` : `${unary}(${first})`;
      }
      if (importing) {
        expect(",");
        const second = sequence([",", ")"], depth + 1);
        expect(")");
        return `\\frac{${first}}{${second}}`;
      }
      expect("}");
      expect("{");
      const second = sequence(["}"], depth + 1, true);
      expect("}");
      return `frac(${first}, ${second})`;
    }

    const symbol = importing ? toLatex.get(shorthands.get(token) ?? token) : fromLatex.get(token);
    if (!symbol) throw unsupported;
    const converted = importing ? `\\${symbol}` : symbol;
    if (!operators.includes(name) || !take("(")) return converted;
    const argument = sequence([")"], depth + 1);
    expect(")");
    return `${converted}(${argument})`;
  }

  try {
    const result = sequence([], 0);
    return cursor === tokens.length && result.length <= 5000 ? result : undefined;
  } catch (error) {
    if (error !== unsupported) throw error;
    return undefined;
  }
}

// The exporter escapes markup punctuation, including parts of shorthand
// sequences. The importer reverses those escapes without interpreting code.
const markupPunctuation = /[\\$`#*_[\]<>@=+/~"'\-:.]/g;
const escapedMarkup = /[\\$`#*_[\]<>@=+/~"'\-:.]/;

export function importTypst(input: string): Message {
  const source = inputText(input).replace(/\r\n?/g, "\n");
  const document = message();
  const blocks: Block[] = [];
  let runs: Run[] = [];
  let list: Block["list"];
  let heading: Block["heading"];

  // Keep opening tokens literal until a matching close is found.
  const stack: { close: string; start: number; style: TextStyle }[] = [];
  const marks = new Map<string, TextStyle>([
    ["*", { bold: true }], ["_", { italic: true }],
    ["#highlight[", { highlight: "yellow" }],
    ["#underline[", { underline: true }], ["#strike[", { strike: true }],
  ]);
  function plain(text: string) {
    const last = runs.at(-1);
    if (last?.kind === "text" && !last.style && stack.at(-1)?.start !== runs.length - 1) last.text += text;
    else runs.push({ ...textRun(), text });
  }

  function flush() {
    if (runs.length) blocks.push({ id: id(), kind: "paragraph", runs: mergedRuns(runs), ...(list ? { list } : {}), ...(heading ? { heading } : {}) });
    stack.length = 0;
    runs = [];
    list = undefined;
    heading = undefined;
  }

  // Match markup delimiters in a single pass. Consume opaque code, raw spans
  // and comments before looking for math delimiters within their contents.
  const tokens = /\\u\{a\}|\\[^\n]|`+|\/\*|\/\/|#(?:text|highlight)\((?:"(?:\\.|[^"\\\n])*"|rgb\("#[\da-fA-F]{6}"\)|[^()"\n])*\)\[|#link\("(?:\\["\\]|[^"\\\n])*"\)\[|#(?:underline|strike|highlight)\[|[*_\]]|#|\$|\n|[^*_\]\\`/#$\n]+|[^]/gy;
  for (let index = 0; index < source.length;) {
    if (index === 0 || source[index - 1] === "\n") {
      const item = /([ \t]*)([-+])[ \t]+(?=\S)/y;
      item.lastIndex = index;
      const found = item.exec(source);
      if (found) {
        flush();
        list = { kind: found[2] === "+" ? "number" : "bullet",
          level: Math.min(2, Math.floor(found[1].replaceAll("\t", "  ").length / 2)) };
        index = item.lastIndex;
      }
      const start = /[ \t]*(={1,6})[ \t]+(?=\S)/y;
      start.lastIndex = index;
      const match = start.exec(source);
      if (match) {
        flush();
        heading = match[1].length;
        index = start.lastIndex;
      }
    }
    tokens.lastIndex = index;
    const token = tokens.exec(source)![0];
    let end = tokens.lastIndex;
    const frame = stack.at(-1);
    let mark = marks.get(token);
    if (token.startsWith('#link("')) {
      const href = safeHref(token.slice(7, -3).replace(/\\(["\\])/g, "$1"));
      mark = href ? { href } : {};
    }
    if (token.startsWith("#text(") || token.startsWith("#highlight(")) {
      const font = /font:\s*"((?:\\["\\]|[^"\\])+)"/.exec(token)?.[1];
      const size = /size:\s*([\d.]+)pt/.exec(token)?.[1];
      const color = /fill:\s*rgb\("#([\da-fA-F]{6})"\)/.exec(token)?.[1];
      if (token.startsWith("#highlight(")) {
        const highlight = highlightName(color);
        if (highlight) mark = { highlight };
      } else {
        mark = {};
        if (font) mark.fontFamily = font.replace(/\\(["\\])/g, "$1");
        if (size && Number(size) > 0) mark.fontSizePt = Number(size);
        if (color) mark.color = color;
      }
    }
    if (frame?.close === token) {
      stack.pop();
      const inner = runs.splice(frame.start);
      for (const run of inner.slice(1)) {
        if (run.kind === "text") run.style = { ...frame.style, ...run.style };
        runs.push(run);
      }
      index = end;
      continue;
    } else if (mark && stack.length < 32) {
      stack.push({ close: token.startsWith("#") ? "]" : token, start: runs.length, style: mark });
      runs.push({ ...textRun(), text: token });
      index = end;
      continue;
    } else if (token === "\n") {
      const breakPattern = /[ \t]*\n(?:[ \t]*\n)*/y;
      breakPattern.lastIndex = end;
      const paragraphBreak = breakPattern.test(source);
      if (list || heading || paragraphBreak) {
        flush();
        index = paragraphBreak ? breakPattern.lastIndex : end;
        continue;
      }
      // A heading begins its own block, so the preceding soft break is structural.
      const nextHeading = /[ \t]*(?:={1,6}|[-+])[ \t]+(?=\S)/y;
      nextHeading.lastIndex = end;
      if (nextHeading.test(source)) {
        index = end;
        continue;
      }
    } else if (token.startsWith("`")) {
      const fence = /`+/g;
      fence.lastIndex = end;
      let close = fence.exec(source);
      while (close && close[0].length !== token.length) close = fence.exec(source);
      if (close) {
        const raw = source.slice(end, close.index);
        if (token.length >= 3 && raw.includes("\n")) {
          flush();
          const text = raw.slice(raw.indexOf("\n") + 1).replace(/\n$/, "");
          blocks.push({ id: id(), kind: "paragraph", codeBlock: true, runs: [{ ...textRun(), text }] });
        } else {
          const text = token.length >= 3 && /^ (`.*|.*`) $/.test(raw) ? raw.slice(1, -1) : raw;
          runs.push({ ...textRun(), text, style: { code: true } });
        }
        index = fence.lastIndex;
        if (token.length >= 3 && raw.includes("\n") && source[index] === "\n")
          while (source[index] === "\n") index++;
        continue;
      }
      end = source.length;
    } else if (token === "/*") {
      let depth = 1;
      for (const match of source.slice(end).matchAll(/\/\*|\*\//g)) {
        depth += match[0] === "/*" ? 1 : -1;
        if (!depth) {
          end += match.index + 2;
          break;
        }
      }
      if (depth) end = source.length;
    } else if (token === "//" || token === "#") {
      end = token === "//" ? lineEnd(source, end) : codeEnd(source, end);
    } else if (token === "$") {
      const delimiter = /"(?:\\[^]|[^"\\])*"|\\[^]|\$/g;
      delimiter.lastIndex = end;
      let match = delimiter.exec(source);
      while (match && match[0] !== "$") match = delimiter.exec(source);
      if (match) {
        const original = source.slice(end, match.index);
        end = match.index + 1;
        const latex = convertMath(original, true);
        if (latex !== undefined) {
          const display = /^\s|\s$/.test(original);
          runs.push(generatedMath(latex, original, "typst", display ? "display" : "inline"));
          index = end;
          continue;
        }
      } else {
        end = source.length;
      }
    } else if (token === "\\u{a}") {
      plain("\n");
      index = end;
      continue;
    } else if (token.length === 2 && token[0] === "\\" && escapedMarkup.test(token[1])) {
      plain(token[1]);
      index = end;
      continue;
    }
    plain(source.slice(index, end));
    index = end;
  }
  flush();
  if (blocks.length) document.blocks = blocks;
  return document;
}

function lineEnd(source: string, start: number) {
  const end = source.indexOf("\n", start);
  return end === -1 ? source.length : end;
}

// Keep a scripting line and its balanced continuations literal. This is
// intentionally conservative when script and prose share a line.
function codeEnd(source: string, start: number) {
  const stack: string[] = [];
  let quoted = false;
  for (let index = start; index < source.length; index++) {
    const token = source[index];
    if (token === "\\") index++;
    else if (token === '"') quoted = !quoted;
    else if (!quoted) {
      if (token === "(") stack.push(")");
      else if (token === "[") stack.push("]");
      else if (token === "{") stack.push("}");
      else if (stack.length && token === stack.at(-1)) stack.pop();
      else if (!stack.length && token === "\n") return index;
    }
  }
  return source.length;
}

function escapeMarkup(text: string) {
  return text.replace(markupPunctuation, "\\$&").replaceAll("\n", "\\u{a}");
}

export function exportTypst(document: Message): string {
  return document.blocks.map(({ runs, heading, list, codeBlock }) => {
    if (codeBlock) return fence(runs);
    const body = mergedRuns(runs).map((run) => {
      if (run.kind === "text") {
        let text = run.style?.code ? codeSpan(run.text, true) : escapeMarkup(run.text);
        if (run.style?.italic) text = "_" + text + "_";
        if (run.style?.bold) text = "*" + text + "*";
        if (run.style?.underline) text = "#underline[" + text + "]";
        if (run.style?.strike) text = "#strike[" + text + "]";
        const { fontFamily, fontSizePt, color, highlight } = run.style ?? {};
        const args = [
          fontFamily && "font: " + JSON.stringify(fontFamily),
          fontSizePt && "size: " + fontSizePt + "pt",
          color && 'fill: rgb("#' + color + '")',
        ].filter(Boolean);
        if (args.length) text = "#text(" + args.join(", ") + ")[" + text + "]";
        if (highlight) {
          const fill = highlight === "yellow" ? "" : '(fill: rgb("#' + highlights[highlight] + '"))';
          text = "#highlight" + fill + "[" + text + "]";
        }
        if (run.style?.href) text = "#link(" + JSON.stringify(run.style.href) + ")[" + text + "]";
        return text;
      }
      const converted = convertMath(run.source, false);
      if (converted === undefined) {
        const delimiter = run.mode === "display" ? "$$" : "$";
        return escapeMarkup(`${delimiter}${run.source}${delimiter}`);
      }
      return run.mode === "display" ? `$ ${converted} $` : `$${converted}$`;
    }).join("");
    if (list) return "  ".repeat(list.level) + (list.kind === "number" ? "+ " : "- ") + body;
    return heading ? `${"=".repeat(heading)} ${body}` : body;
  }).join("\n\n");
}
