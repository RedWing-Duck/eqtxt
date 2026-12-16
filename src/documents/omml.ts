import {
  adapter,
  generatedMath,
  oneMath,
  report,
  reject,
} from "../formats/common";
import { accents, accentName, exportMathML, importMathMLNode, checkMathML } from "../formats/mathml";
import { xmlTree, elements, text, type Tree } from "../formats/tree";
import {
  NS,
  parseXml,
  kids,
  content,
  attr,
  serializeOffice,
  xmlText,
  type X,
} from "./xml";
import type { MathRun } from "../sdk";
const t = (
  name: string,
  children: (Tree | string)[] = [],
  attrs: Record<string, string> = {},
): Tree => ({ name, children, attrs });
const ml = (name: string, ...children: Tree[]) => t(name, children);
const mathKids = (x: X) => kids(x).filter((n) => !propertyNames.has(n.name));
const propertyNames = new Set([
  "rPr",
  "ctrlPr",
  "argPr",
  "fPr",
  "radPr",
  "sSupPr",
  "sSubPr",
  "sSubSupPr",
  "naryPr",
  "mPr",
  "mrPr",
  "dPr",
  "accPr",
  "eqArrPr",
  "oMathParaPr",
]);
const propertyLeaves = new Set([
  "sty",
  "scr",
  "nor",
  "lit",
  "aln",
  "brk",
  "type",
  "degHide",
  "chr",
  "limLoc",
  "grow",
  "subHide",
  "supHide",
  "begChr",
  "endChr",
  "sepChr",
  "baseJc",
  "maxDist", "objDist", "rSp", "rSpRule",
  "mcJc",
  "count",
  "plcHide",
  "jc",
  "mcs",
  "mc",
  "mcPr",
]);
const wordStyle = new Set([
  "rPr",
  "rFonts",
  "b",
  "bCs",
  "i",
  "iCs",
  "sz",
  "szCs",
  "lang",
  "color",
  "spacing",
  "position",
  "rtl",
  "vertAlign",
  "u",
  "shd",
  "highlight",
  "rStyle",
  "noProof",
  "vanish",
]);
function checkProperty(x: X) {
  if (x.ns === NS.w) {
    if (!wordStyle.has(x.name))
      reject("UNSUPPORTED_OMML", `Unsupported Office style ${x.name}.`);
  } else if (
    x.ns !== NS.m ||
    (!propertyNames.has(x.name) && !propertyLeaves.has(x.name))
  )
    reject("UNSUPPORTED_OMML", `Unsupported math property ${x.name}.`);
  for (const c of kids(x)) checkProperty(c);
}
function validateAttributes(x: X) {
  for (const key of Object.keys(x.attrs))
    if (
      ![
        "val",
        "{http://www.w3.org/XML/1998/namespace}space",
        `{${NS.m}}val`,
        ...[
          "hint",
          "ascii",
          "hAnsi",
          "eastAsia",
          "cs",
          "themeAscii",
          "themeHAnsi",
          "themeEastAsia",
          "themeCs",
        ].map((n) => `{${NS.w}}${n}`),
      ].includes(key) &&
      !key.startsWith(`{${NS.w}}`)
    )
      reject("UNSUPPORTED_OMML", `Unsupported math attribute ${key}.`);
}
function child(x: X, name: string): X {
  const c = kids(x).filter((c) => c.ns === NS.m && c.name === name);
  if (c.length !== 1)
    reject("INVALID_OMML", `${x.name} needs exactly one ${name}.`);
  return c[0];
}
function shape(x: X, expected: string[]) {
  const actual = mathKids(x);
  if (
    actual.some((n) => n.ns !== NS.m) ||
    actual.length !== expected.length ||
    actual.some((c, i) => c.name !== expected[i])
  )
    reject(
      "INVALID_OMML",
      `Expected ${x.name} children: ${expected.join(", ")}.`,
    );
}
function prop(x: X, container: string, name: string): string | undefined {
  const p = kids(x).find((n) => n.ns === NS.m && n.name === container);
  return p && kids(p).find((n) => n.name === name)
    ? attr(
        kids(p).find((n) => n.name === name)!,
        "val",
      )
    : undefined;
}
function tokens(s: string): Tree[] {
  const parts = s.match(/\d+(?:\.\d+)?|[A-Za-z]+|\p{L}|\s+|./gu) ?? [];
  return parts.map((v) =>
    /^\s+$/.test(v)
      ? t("mspace", [], { width: "0.2em" })
      : t(/^\d/.test(v) ? "mn" : /^[A-Za-z]+$|^\p{L}$/u.test(v) ? "mi" : "mo", [
          v,
        ]),
  );
}
export function ommlToMathML(x: X): Tree {
  if (x.ns !== NS.m)
    reject("UNSUPPORTED_OMML", `Expected Office math, got ${x.name}.`);
  validateAttributes(x);
  for (const p of kids(x).filter(
    (n) => propertyNames.has(n.name) || n.ns === NS.w,
  ))
    checkProperty(p);
  if (x.children.some((v) => typeof v === "string" && v.trim()))
    reject("INVALID_OMML", "Math text must be inside m:r/m:t.");
  const body = () => ml("mrow", ...mathKids(x).map(ommlToMathML));
  switch (x.name) {
    case "oMath":
    case "e":
    case "num":
    case "den":
    case "sub":
    case "sup":
    case "deg":
      return body();
    case "r": {
      const ts = kids(x).filter((c) => c.ns === NS.m && c.name === "t");
      if (
        ts.length !== 1 ||
        kids(x).some((c) => c !== ts[0] && !["rPr", "ctrlPr"].includes(c.name))
      )
        reject(
          "INVALID_OMML",
          "Math run needs one text node and supported properties.",
        );
      validateAttributes(ts[0]);
      if (kids(ts[0]).length)
        reject("INVALID_OMML", "m:t must contain text only.");
      return ml("mrow", ...tokens(content(ts[0])));
    }
    case "acc": {
      shape(x, ["e"]);
      const mark = prop(x, "accPr", "chr") || "^";
      return t("mover", [ommlToMathML(child(x, "e")), t("mo", [mark])], {
        accent: "true",
      });
    }
    case "f": {
      shape(x, ["num", "den"]);
      const kind = prop(x, "fPr", "type");
      if (kind && kind !== "bar")
        reject("UNSUPPORTED_OMML", "Only bar fractions are supported.");
      return ml(
        "mfrac",
        ommlToMathML(child(x, "num")),
        ommlToMathML(child(x, "den")),
      );
    }
    case "sSup":
    case "sSub":
    case "sSubSup": {
      const names =
        x.name === "sSup"
          ? ["e", "sup"]
          : x.name === "sSub"
            ? ["e", "sub"]
            : ["e", "sub", "sup"];
      shape(x, names);
      return ml(
        x.name === "sSup" ? "msup" : x.name === "sSub" ? "msub" : "msubsup",
        ...names.map((n) => ommlToMathML(child(x, n))),
      );
    }
    case "rad": {
      shape(x, ["deg", "e"]);
      const degree = child(x, "deg"),
        e = ommlToMathML(child(x, "e"));
      const hidden = prop(x, "radPr", "degHide");
      if (hidden && !["0", "1", "true", "false", "on", "off"].includes(hidden))
        reject("INVALID_OMML", "Invalid radical degree flag.");
      if (["1", "true", "on"].includes(hidden ?? "") && content(degree).trim())
        reject(
          "UNSUPPORTED_OMML",
          "A populated hidden radical degree is unsupported.",
        );
      if (["1", "true", "on"].includes(hidden ?? "") || !content(degree).trim())
        return ml("msqrt", e);
      return ml("mroot", e, ommlToMathML(degree));
    }
    case "d": {
      const cs = mathKids(x);
      if (!cs.length || cs.some((c) => c.name !== "e"))
        reject("INVALID_OMML", "Delimiter needs e arguments.");
      return t("mfenced", cs.map(ommlToMathML), {
        open: prop(x, "dPr", "begChr") ?? "(",
        close: prop(x, "dPr", "endChr") ?? ")",
        separators: prop(x, "dPr", "sepChr") ?? ",",
      });
    }
    case "nary": {
      shape(x, ["sub", "sup", "e"]);
      const op = prop(x, "naryPr", "chr") ?? "∫";
      if (!["∫", "∑", "∏"].includes(op))
        reject(
          "UNSUPPORTED_OMML",
          "Only integral, summation and product n-ary operators are supported.",
        );
      const lo = child(x, "sub"),
        hi = child(x, "sup");
      const lowHide = prop(x, "naryPr", "subHide"),
        highHide = prop(x, "naryPr", "supHide");
      for (const flag of [lowHide, highHide])
        if (
          flag !== undefined &&
          !["0", "1", "true", "false", "on", "off"].includes(flag)
        )
          reject("INVALID_OMML", "Invalid n-ary visibility flag.");
      if (
        (["1", "true", "on"].includes(lowHide ?? "") && content(lo).trim()) ||
        (["1", "true", "on"].includes(highHide ?? "") && content(hi).trim())
      )
        reject(
          "UNSUPPORTED_OMML",
          "Populated hidden n-ary limits are unsupported.",
        );
      const hasLow =
          !["1", "true", "on"].includes(lowHide ?? "") && !!content(lo).trim(),
        hasHigh =
          !["1", "true", "on"].includes(highHide ?? "") && !!content(hi).trim();
      const operator = t("mo", [op]);
      const scripted =
        hasLow && hasHigh
          ? ml("msubsup", operator, ommlToMathML(lo), ommlToMathML(hi))
          : hasLow
            ? ml("msub", operator, ommlToMathML(lo))
            : hasHigh
              ? ml("msup", operator, ommlToMathML(hi))
              : operator;
      return ml("mrow", scripted, ommlToMathML(child(x, "e")));
    }
    case "eqArr": {
      const rows = mathKids(x);
      if (!rows.length || rows.length > 20 ||
          rows.some(r => r.name !== "e" || r.ns !== NS.m || !mathKids(r).length))
        return reject("UNSUPPORTED_OMML", "Expected 1–20 nonempty equation rows.");
      return t("mtable", rows.map(r => ml("mtr", ml("mtd", ommlToMathML(r)))),
        { columnalign: "center" });
    }
    case "m": {
      const rows = mathKids(x);
      if (!rows.length || rows.length > 20 || rows.some((c) => c.name !== "mr"))
        reject("INVALID_OMML", "Matrix needs at most 20 rows.");
      const widths = rows.map((r) => mathKids(r).length);
      if (!widths[0] || widths[0] > 20 || widths.some((w) => w !== widths[0]))
        reject("INVALID_OMML", "Matrix must be rectangular, up to 20 columns.");
      return ml(
        "mtable",
        ...rows.map((r) => {
          const cells = mathKids(r);
          if (cells.some((c) => c.name !== "e" || c.ns !== NS.m))
            reject("INVALID_OMML", "Matrix rows need e cells.");
          return ml("mtr", ...cells.map((c) => ml("mtd", ommlToMathML(c))));
        }),
      );
    }
    default:
      return reject(
        "UNSUPPORTED_OMML",
        `Unsupported OMML construct m:${x.name}; no silent flattening.`,
      );
  }
}
export function mathParagraph(x: X): X[] {
  if (x.ns !== NS.m || x.name !== "oMathPara")
    reject("INVALID_OMML", "Expected Office math paragraph.");
  validateAttributes(x);
  if (x.children.some((v) => typeof v === "string" && v.trim()))
    reject("INVALID_OMML", "Text outside math objects.");
  const equations: X[] = [];
  for (const c of kids(x)) {
    if (c.ns === NS.m && c.name === "oMathParaPr") checkProperty(c);
    else if (c.ns === NS.m && c.name === "oMath") equations.push(c);
    else reject("UNSUPPORTED_OMML", "Unexpected math paragraph child.");
  }
  if (!equations.length) reject("INVALID_OMML", "Empty math paragraph.");
  return equations;
}
export function importOmml(
  node: X,
  mode: "inline" | "display",
  original = serializeOffice(node),
): MathRun {
  if (node.name !== "oMath" || node.ns !== NS.m)
    reject("INVALID_OMML", "Expected m:oMath.");
  const mlTree = t("math", [ommlToMathML(node)], {
    display: mode === "display" ? "block" : "inline",
  });
  checkMathML(mlTree);
  const converted = importMathMLNode(mlTree);
  const run = generatedMath(converted.source, original, "omml", mode);
  run.metadata.origin = "import:omml:generated-latex";
  return run;
}
const tag = (name: string, body: string) => `<m:${name}>${body}</m:${name}>`;
const run = (s: string) =>
  tag("r", `<m:t xml:space="preserve">${xmlText(s)}</m:t>`);
function nary(n: Tree): { op: string; sub: string; sup: string } | undefined {
  const cs = elements(n);
  if (
    !["msub", "msup", "msubsup", "munder", "mover", "munderover"].includes(
      n.name,
    ) ||
    n.attrs.accent === "true" ||
    !cs.length ||
    !["∫", "∑", "∏"].includes(text(cs[0]))
  )
    return;
  return {
    op: text(cs[0]),
    sub: ["msub", "msubsup", "munder", "munderover"].includes(n.name)
      ? mathMLToOmml(cs[1])
      : "",
    sup: ["msup", "mover"].includes(n.name)
      ? mathMLToOmml(cs[1])
      : ["msubsup", "munderover"].includes(n.name)
        ? mathMLToOmml(cs[2])
        : "",
  };
}
export function mathMLToOmml(n: Tree): string {
  const cs = elements(n);
  const join = () => cs.map(mathMLToOmml).join("");
  switch (n.name) {
    case "math":
    case "mrow":
    case "mstyle":
    case "mtd": {
      const big = cs[0] && nary(cs[0]);
      if (big && cs.length > 1)
        return tag(
          "nary",
          tag(
            "naryPr",
            `<m:chr m:val="${big.op}"/><m:limLoc m:val="subSup"/>`,
          ) +
            tag("sub", big.sub) +
            tag("sup", big.sup) +
            tag("e", cs.slice(1).map(mathMLToOmml).join("")),
        );
      return join();
    }
    case "semantics":
      return cs
        .filter((c) => c.name !== "annotation")
        .map(mathMLToOmml)
        .join("");
    case "annotation":
      return "";
    case "mi":
    case "mn":
    case "mo":
    case "mtext":
      return run(text(n));
    case "mspace":
      return run(" ");
    case "mfrac":
      return tag(
        "f",
        tag("num", mathMLToOmml(cs[0])) + tag("den", mathMLToOmml(cs[1])),
      );
    case "msup":
    case "msub":
    case "msubsup":
    case "munder":
    case "mover":
    case "munderover": {
      if (n.name === "mover" && n.attrs.accent === "true")
        return tag(
          "acc",
          tag("accPr", `<m:chr m:val="${accents[accentName(text(cs[1]))][0]}"/>`) +
            tag("e", mathMLToOmml(cs[0])),
        );
      const name = ["msup", "mover"].includes(n.name)
        ? "sSup"
        : ["msub", "munder"].includes(n.name)
          ? "sSub"
          : "sSubSup";
      return tag(
        name,
        tag("e", mathMLToOmml(cs[0])) +
          (name === "sSup"
            ? tag("sup", mathMLToOmml(cs[1]))
            : tag("sub", mathMLToOmml(cs[1])) +
              (name === "sSubSup" ? tag("sup", mathMLToOmml(cs[2])) : "")),
      );
    }
    case "msqrt":
      return tag(
        "rad",
        tag("radPr", '<m:degHide m:val="1"/>') +
          tag("deg", "") +
          tag("e", join()),
      );
    case "mroot":
      return tag(
        "rad",
        tag("radPr", '<m:degHide m:val="0"/>') +
          tag("deg", mathMLToOmml(cs[1])) +
          tag("e", mathMLToOmml(cs[0])),
      );
    case "mfenced":
      return tag(
        "d",
        tag(
          "dPr",
          `<m:begChr m:val="${xmlText(n.attrs.open ?? "(")}"/><m:endChr m:val="${xmlText(n.attrs.close ?? ")")}"/><m:sepChr m:val="${xmlText(n.attrs.separators ?? ",")}"/>`,
        ) + cs.map((c) => tag("e", mathMLToOmml(c))).join(""),
      );
    case "mtable":
      if (n.attrs.columnalign?.trim() === "center" && cs.every(r => elements(r).length === 1))
        return tag("eqArr", cs.map(r => tag("e", mathMLToOmml(elements(r)[0]))).join(""));
      return tag(
        "m",
        cs
          .map((r) =>
            tag(
              "mr",
              elements(r)
                .map((c) => tag("e", mathMLToOmml(c)))
                .join(""),
            ),
          )
          .join(""),
      );
    default:
      return reject("UNSUPPORTED_MATHML", `Cannot export ${n.name} to OMML.`);
  }
}
// MathLive presents fences as ordinary operators and a sum as the first
// element of a flat row. Give Office the same object boundaries as Writer.
function groupOfficeMath(node: Tree): Tree {
  const row = { ...node, children: node.children.map(c =>
    typeof c === "string" ? c : groupOfficeMath(c)) };
  if (row.name !== "mrow") return row;
  const cs = elements(row);
  if (cs.length === 3 && cs[1].name === "mtable" &&
      cs[0].name === "mo" && cs[2].name === "mo") {
    const open = text(cs[0]), close = text(cs[2]);
    if (["()", "[]", "||"].includes(open + close))
      return t("mfenced", [cs[1]], { open, close });
  }
  // Only a top-level relation ends the operand. The lower limit i=1
  // and relations inside nested expressions stay in their own rows.
  if (cs[0] && nary(cs[0])) {
    const end = cs.findIndex(c => c.name === "mo" && /^[=<>≤≥≠≈]$/.test(text(c)));
    if (end > 1) return ml("mrow", ml("mrow", ...cs.slice(0, end)), ...cs.slice(end));
  }
  return row;
}
export function exportOmml(run: MathRun, legacyGrouping = false): string {
  const tree = xmlTree(exportMathML(run));
  const mml = legacyGrouping ? tree : groupOfficeMath(tree);
  return `<m:oMath xmlns:m="${NS.m}">${mathMLToOmml(mml)}</m:oMath>`;
}
const conversion = () =>
  report("partial", "partial", "preserved", [
    "OMML notation converted through a bounded Presentation MathML subset; source/IDs/styles may change. No equivalence or Microsoft Word editability proof.",
  ]);
export const ommlAdapter = {
  ...adapter({
    id: "omml",
    mime: "application/vnd.mathbridge.omml+xml",
    extension: ".omml",
    mathOnly: true,
    constructs: [
      "variables",
      "fractions",
      "scripts",
      "radicals",
      "Greek",
      "grouping",
      "nary limits",
      "matrices",
      "accents",
      "equation arrays",
    ],
    limitations: [
      "Bounded Presentation OMML only; source notation regenerated.",
    ],
    encode(c) {
      const r = c as MathRun;
      const xml = exportOmml(r);
      return {
        value:
          r.mode === "display"
            ? `<m:oMathPara xmlns:m="${NS.m}">${xml}</m:oMathPara>`
            : xml,
        report: {
          ...conversion(),
          fidelity: {
            ...conversion().fidelity,
            editability: "partial" as const,
          },
        },
      };
    },
    decode(s) {
      const root = parseXml(s);
      let n = root,
        mode: "inline" | "display" = "inline";
      if (root.name === "oMathPara" && root.ns === NS.m) {
        const c = mathParagraph(root);
        if (c.length !== 1)
          reject("INVALID_OMML", "One display equation per OMML import.");
        n = c[0];
        mode = "display";
      }
      return { value: oneMath(importOmml(n, mode, s)), report: conversion() };
    },
  }),
  status: "experimental" as const,
};
