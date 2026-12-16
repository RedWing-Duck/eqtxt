import { convertLatexToMathMl, validateLatex } from "mathlive/ssr";
import {
  adapter,
  escapeText,
  generatedMath,
  oneMath,
  report,
  reject,
} from "./common";
import { xmlTree, elements, text, serialize, type Tree } from "./tree";
import type { MathRun } from "../sdk";
const greek: Record<string, string> = {
  alpha: "α",
  beta: "β",
  gamma: "γ",
  delta: "δ",
  epsilon: "ϵ",
  varepsilon: "ε",
  theta: "θ",
  lambda: "λ",
  mu: "μ",
  pi: "π",
  rho: "ρ",
  sigma: "σ",
  phi: "ϕ",
  varphi: "φ",
  omega: "ω",
  Gamma: "Γ",
  Delta: "Δ",
  Theta: "Θ",
  Lambda: "Λ",
  Pi: "Π",
  Sigma: "Σ",
  Phi: "Φ",
  Omega: "Ω",
};
// First character is the canonical Office combining mark.
export const accents = {
  hat: "̂^ˆ", bar: "̅̄¯‾", dot: "̇˙", ddot: "̈¨", tilde: "̃~˜",
  vec: "⃗→", check: "̌ˇ", acute: "́´", grave: "̀\x60", breve: "̆˘",
};
export function accentName(mark: string) {
  const match = Object.entries(accents).find(([, marks]) =>
    mark.length === 1 && marks.includes(mark));
  if (!match) return reject("UNSUPPORTED_MATHML", "Unsupported accent.");
  return match[0] as keyof typeof accents;
}
const symbols: Record<string, string> = {
  "±": "pm", "∓": "mp", "÷": "div", "≠": "neq", "≈": "approx",
  "∏": "prod", "∇": "nabla", "∈": "in", "⊂": "subset", "∪": "cup", "∩": "cap",
  "→": "rightarrow", "⇒": "Rightarrow", "←": "leftarrow",
  "…": "ldots", "⋯": "cdots", "′": "prime",
};
const macros = new Set([
  ...Object.values(symbols),
  "frac",
  "dfrac",
  "tfrac",
  "binom",
  ...Object.keys(accents),
  "text",
  "sqrt",
  "int",
  "sum",
  "left",
  "right",
  "begin",
  "end",
  "sin",
  "cos",
  "tan",
  "log",
  "ln",
  "exp",
  "cdot",
  "times",
  "infty",
  "le",
  "leq",
  "ge",
  "geq",
  "partial",
  "operatorname",
  "vert",
  "exponentialE",
  "mathrm",
  ...Object.keys(greek),
]);
export function checkLatex(source: string) {
  if (source.length > 5000)
    reject("LIMIT", "Math conversion is limited to 5000 LaTeX characters.");
  let depth = 0;
  for (const c of source) {
    if (c === "{") depth++;
    if (c === "}") depth--;
    if (depth > 24 || depth < 0)
      reject("INVALID_LATEX", "Unbalanced/excessively nested LaTeX.");
  }
  if (depth) reject("INVALID_LATEX", "Unbalanced LaTeX braces.");
  for (const match of source.matchAll(/\\([A-Za-z]+)/g))
    if (!macros.has(match[1]))
      reject("UNSUPPORTED_LATEX", `Unsupported LaTeX command: \\${match[1]}`);
  for (const match of source.matchAll(/\\text\{([^{}]*)\}/g))
    if (/[^\x20-\x7e]/.test(match[1]))
      reject("UNSUPPORTED_LATEX", "Text may contain only plain characters.");
  for (const match of source.matchAll(/\\begin\{([^}]+)\}/g))
    if (
      ![
        "matrix",
        "gathered",
        "bmatrix",
        "pmatrix",
        "Bmatrix",
        "vmatrix",
        "Vmatrix",
      ].includes(match[1])
    )
      reject("UNSUPPORTED_LATEX", `Unsupported environment: ${match[1]}`);
  if (validateLatex(source).length)
    reject("INVALID_LATEX", "MathLive reports invalid LaTeX syntax.");
}
const allowed = new Set([
  "math",
  "semantics",
  "annotation",
  "mrow",
  "mi",
  "mn",
  "mo",
  "mfrac",
  "msup",
  "msub",
  "msubsup",
  "munder",
  "mover",
  "munderover",
  "mtable",
  "mtr",
  "mtd",
  "mspace",
  "msqrt",
  "mroot",
  "mfenced",
  "mstyle",
  "mtext",
]);
const attrs: Record<string, string[]> = {
  math: ["display"],
  annotation: ["encoding"],
  mi: ["mathvariant"],
  mo: ["stretchy", "fence", "separator", "form"],
  mtable: ["columnalign", "rowspacing", "columnspacing"],
  mspace: ["width"],
  mfenced: ["open", "close", "separators"],
  mstyle: ["displaystyle", "scriptlevel"],
  mover: ["accent"],
};
export function checkMathML(n: Tree, depth = 0) {
  if (depth > 32) reject("LIMIT", "MathML nesting exceeds 32.");
  if (!allowed.has(n.name))
    reject(
      "UNSUPPORTED_MATHML",
      `Unsupported MathML element: ${n.name}. Presentation MathML only.`,
    );
  for (const [key, value] of Object.entries(n.attrs)) {
    if (!(attrs[n.name] ?? []).includes(key))
      reject("UNSAFE_MATHML", `Unsupported MathML attribute: ${key}`);
    if (/[<>]|(?:javascript|https?):/i.test(value))
      reject("UNSAFE_MATHML", "Unsafe MathML attribute value.");
  }
  if (
    n.name === "math" &&
    n.attrs.display &&
    !["inline", "block"].includes(n.attrs.display)
  )
    reject("INVALID_MATHML", "MathML display must be inline or block.");
  if (
    ["mi", "mn", "mo", "annotation", "mspace", "mtext"].includes(n.name) &&
    elements(n).length
  )
    reject(
      "INVALID_MATHML",
      "MathML token elements cannot contain child markup.",
    );
  if (
    n.name === "annotation" &&
    !["application/x-tex", "text/latex"].includes(n.attrs.encoding)
  )
    reject(
      "UNSUPPORTED_MATHML",
      "Only LaTeX source annotations are supported.",
    );
  if (
    n.name === "mi" &&
    n.attrs.mathvariant &&
    !["normal", "italic"].includes(n.attrs.mathvariant)
  )
    reject(
      "UNSUPPORTED_MATHML",
      "Unsupported mathvariant; source semantics cannot be inferred from styling.",
    );
  if (
    n.name === "mspace" &&
    n.attrs.width &&
    !/^\d+(?:\.\d+)?(?:em|ex|px)$/.test(n.attrs.width)
  )
    reject("UNSUPPORTED_MATHML", "Unsupported MathML spacing.");
  for (const c of elements(n)) checkMathML(c, depth + 1);
}
function identifier(s: string): string {
  const name = Object.entries(greek).find(([, v]) => v === s)?.[0];
  if (name) return `\\${name} `;
  if (/^[A-Za-z]+$/.test(s)) return s;
  if (s === "∣") return "\\vert ";
  if (s === "ⅇ") return "\\exponentialE ";
  if (s === "∞") return "\\infty ";
  if (s === "∂") return "\\partial ";
  return reject("UNSUPPORTED_MATHML", `Unsupported identifier ${s}`);
}
const operators: Record<string, string> = {
  "−": "-",
  "×": "\\times ",
  "⋅": "\\cdot ",
  "∫": "\\int ",
  "∑": "\\sum ",
  "≤": "\\le ",
  "≥": "\\ge ",
  "∞": "\\infty ",
  "⁢": "",
  "⁡": "",
  "∂": "\\partial ",
  "{": "\\{",
  "}": "\\}",
};
export function latexFromNode(n: Tree): string {
  const c = elements(n);
  const joined = () =>
    n.children
      .map((x) =>
        typeof x === "string"
          ? x.trim()
            ? reject(
                "INVALID_MATHML",
                "Use MathML token elements for mathematical text.",
              )
            : ""
          : latexFromNode(x),
      )
      .join("");
  const arity = (count: number) => {
    if (
      c.length !== count ||
      n.children.some((x) => typeof x === "string" && x.trim())
    )
      reject("INVALID_MATHML", `${n.name} requires ${count} child elements.`);
  };
  switch (n.name) {
    case "math":
    case "mrow":
    case "mstyle":
    case "mtd":
      return joined();
    case "semantics": {
      const presentations = c.filter((x) => x.name !== "annotation");
      if (presentations.length !== 1)
        reject(
          "INVALID_MATHML",
          "semantics requires exactly one presentation tree.",
        );
      return latexFromNode(presentations[0]);
    }
    case "annotation":
      return "";
    case "mi":
      // MathLive emits nabla, ellipses and prime as identifiers.
      if (/^′{2,}$/.test(text(n))) return "\\prime ".repeat(text(n).length);
      if (Object.hasOwn(symbols, text(n))) return "\\" + symbols[text(n)] + " ";
      return identifier(text(n));
    case "mtext":
      return `\\text{${text(n).replace(/[{}\\]/g, "")}}`;
    case "mn":
      if (!/^-?\d+(?:\.\d+)?$/.test(text(n)))
        reject("UNSUPPORTED_MATHML", "Unsupported numeric token.");
      return text(n);
    case "mo": {
      const s = text(n);
      if (Object.hasOwn(symbols, s)) return "\\" + symbols[s] + " ";
      if (Object.hasOwn(operators, s)) return operators[s];
      if (/^[+\-=(),[\]|:;<>!]$/.test(s)) return s;
      if (["sin", "cos", "tan", "log", "ln", "exp"].includes(s))
        return `\\${s} `;
      reject("UNSUPPORTED_MATHML", `Unsupported operator ${s}`);
    }
    case "mfrac":
      arity(2);
      return `\\frac{${latexFromNode(c[0])}}{${latexFromNode(c[1])}}`;
    case "msup":
    case "msub":
    case "munder":
    case "mover":
      arity(2);
      if (n.name === "mover" && n.attrs.accent === "true") {
        const mark = text(c[1]);
        return `\\${accentName(mark)}{${latexFromNode(c[0])}}`;
      }
      return `{${latexFromNode(c[0])}}${["msup", "mover"].includes(n.name) ? "^" : "_"}{${latexFromNode(c[1])}}`;
    case "msubsup":
    case "munderover":
      arity(3);
      return `{${latexFromNode(c[0])}}_{${latexFromNode(c[1])}}^{${latexFromNode(c[2])}}`;
    case "msqrt":
      return `\\sqrt{${joined()}}`;
    case "mroot":
      arity(2);
      return `\\sqrt[${latexFromNode(c[1])}]{${latexFromNode(c[0])}}`;
    case "mspace":
      return "\\,";
    case "mfenced": {
      const open = n.attrs.open ?? "(";
      const close = n.attrs.close ?? ")";
      if (
        !["(", "[", "{", "|", ""].includes(open) ||
        ![")", "]", "}", "|", ""].includes(close)
      )
        reject("UNSUPPORTED_MATHML", "Unsupported fence.");
      const separator = n.attrs.separators ?? ",";
      if (separator.length > 1 || !["", ",", ";"].includes(separator))
        reject("UNSUPPORTED_MATHML", "Unsupported fence separator.");
      return `${operators[open] ?? open}${c.map(latexFromNode).join(separator)}${operators[close] ?? close}`;
    }
    case "mtable":
      if (
        !c.length ||
        c.length > 20 ||
        c.some((r) => r.name !== "mtr" || elements(r).length > 20)
      )
        reject("INVALID_MATHML", "Expected a nonempty matrix up to 20×20.");
      {
        const widths = c.map((r) => elements(r).length);
        if (!widths[0] || widths.some((w) => w !== widths[0]))
          reject(
            "INVALID_MATHML",
            "Matrix rows require equal nonzero cell counts.",
          );
        // MathLive emits one centered column for gathered, ten for matrix.
        const env = widths[0] === 1 && n.attrs.columnalign?.trim() === "center"
          ? "gathered" : "matrix";
        return `\\begin{${env}}${c.map(latexFromNode).join("\\\\ ")}\\end{${env}}`;
      }
    case "mtr":
      if (c.some((x) => x.name !== "mtd") && c.some((x) => x.name === "mtd"))
        reject("INVALID_MATHML", "Matrix rows require mtd cells.");
      return c.map(latexFromNode).join("&");
    default:
      return reject(
        "UNSUPPORTED_MATHML",
        `Unsupported MathML element ${n.name}`,
      );
  }
}
export function exportMathML(run: MathRun): string {
  checkLatex(run.source);
  // MathLive emits an HTML named entity for ≠. Standalone XML needs Unicode.
  const ml = convertLatexToMathMl(run.source)
    .replaceAll("&ne;", "≠")
    // MathLive inserts ApplyFunction after f/g as an extra script child.
    // Keep it in ordinary function calls, where it belongs to the row.
    .replace(/(<m(?:subsup|sub|sup)><mi>[fg]<\/mi>)<mo>&#x2061;<\/mo>/g, "$1");
  const result = `<math xmlns="http://www.w3.org/1998/Math/MathML" display="${run.mode === "display" ? "block" : "inline"}"><semantics>${ml || "<mrow/>"}<annotation encoding="application/x-tex">${escapeText(run.source)}</annotation></semantics></math>`;
  const tree = xmlTree(result);
  checkMathML(tree);
  latexFromNode(tree);
  return result;
}
export function importMathMLNode(
  tree: Tree,
  original = serialize(tree),
): MathRun {
  if (tree.name !== "math") reject("INVALID_MATHML", "Expected a math root.");
  checkMathML(tree);
  const generated = latexFromNode(tree);
  const annotations: Tree[] = [];
  const visit = (n: Tree) => {
    if (n.name === "annotation") annotations.push(n);
    for (const c of elements(n)) visit(c);
  };
  visit(tree);
  if (annotations.length > 1)
    reject("INVALID_MATHML", "Ambiguous LaTeX annotations.");
  const source = annotations.length ? text(annotations[0]) : generated;
  checkLatex(source);
  const run = generatedMath(
    source,
    original,
    "mathml",
    tree.attrs.display === "block" ? "display" : "inline",
  );
  run.metadata.origin = annotations.length
    ? "import:mathml:latex-annotation"
    : "import:mathml:generated-latex";
  return run;
}
export const mathmlAdapter = adapter({
  id: "mathml",
  mime: "application/mathml+xml",
  extension: ".mml",
  mathOnly: true,
  constructs: [
    "fractions",
    "nested fractions",
    "scripts",
    "Greek",
    "integrals",
    "summations",
    "matrices",
    "roots",
    "grouping",
  ],
  limitations: [
    "Presentation MathML subset only; no Content MathML. One selected equation per export. Annotation-preserved notation is not proof of equivalence to the presentation tree.",
  ],
  encode(c) {
    const run = c as MathRun;
    return {
      value: exportMathML(run),
      report: report(
        run.source === run.metadata.originalSource ? "preserved" : "partial",
        "partial",
        "unsupported",
        [
          "LaTeX source is carried in a standard annotation. Presentation structure/appearance and external editability are not guaranteed.",
        ],
      ),
    };
  },
  decode(s) {
    const run = importMathMLNode(xmlTree(s), s);
    return {
      value: oneMath(run),
      report: report(
        run.metadata.origin.endsWith("annotation") ? "preserved" : "partial",
        "partial",
        "preserved",
        [
          run.metadata.origin.endsWith("annotation")
            ? "The supplied LaTeX annotation is authoritative notation, not a verified equivalent of the presentation tree."
            : "LaTeX was generated from Presentation MathML; no original LaTeX source was available.",
          "Imported MathML is retained as alternate source; originalSource records the new LaTeX baseline.",
        ],
      ),
    };
  },
});
