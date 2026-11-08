import { mathjsonSpec } from "./mathjson-meta";
import {
  ComputeEngine,
  type MathJsonExpression,
} from "@cortex-js/compute-engine";
import { adapter, generatedMath, oneMath, report, reject } from "./common";
import { checkLatex } from "./mathml";
import type { MathRun } from "../sdk";
const engine = new ComputeEngine();
const arities: Record<string, [number, number]> = {
  Add: [1, 100],
  Multiply: [1, 100],
  Subtract: [2, 2],
  Divide: [2, 2],
  Rational: [2, 2],
  Power: [2, 2],
  Negate: [1, 1],
  Equal: [2, 2],
  Sin: [1, 1],
  Cos: [1, 1],
  Tan: [1, 1],
  Log: [1, 2],
  Ln: [1, 1],
  Exp: [1, 1],
  Sqrt: [1, 1],
  Root: [2, 2],
  Abs: [1, 1],
  Integrate: [2, 2],
  Sum: [2, 2],
  Tuple: [1, 3],
  List: [0, 100],
  Matrix: [1, 2],
  E: [1, 1],
  Delimiter: [1, 2],
};
export function checkMathJSON(
  value: unknown,
  depth = 0,
  budget = { nodes: 0 },
): void {
  if (depth > 24 || ++budget.nodes > 2000)
    reject("LIMIT", "MathJSON exceeds depth 24 or 2000 nodes.");
  if (typeof value === "number") {
    if (!Number.isFinite(value))
      reject("INVALID_MATHJSON", "Nonfinite numbers are unsupported.");
    return;
  }
  if (typeof value === "string") {
    if (
      value.length > 100 ||
      !(
        /^[A-Za-z][A-Za-z0-9_]*$/.test(value) ||
        /^\p{Script=Greek}$/u.test(value) ||
        ["'[]'", "'()'"].includes(value)
      )
    )
      reject("UNSUPPORTED_MATHJSON", "Unsupported symbol/string literal.");
    return;
  }
  if (Array.isArray(value)) {
    const [head, ...args] = value;
    if (typeof head !== "string" || !Object.hasOwn(arities, head))
      reject(
        "UNSUPPORTED_MATHJSON",
        `Unsupported MathJSON head ${String(head)}.`,
      );
    const [min, max] = arities[head];
    if (args.length < min || args.length > max)
      reject("INVALID_MATHJSON", `Invalid arity for ${head}.`);
    for (const arg of args) checkMathJSON(arg, depth + 1, budget);
    if (head === "Matrix") {
      const rows = args[0];
      if (
        !Array.isArray(rows) ||
        rows[0] !== "List" ||
        rows.length < 2 ||
        rows.length > 21
      )
        reject(
          "INVALID_MATHJSON",
          "Matrix requires a nonempty List of at most 20 rows.",
        );
      let width = 0;
      for (const row of rows.slice(1)) {
        if (
          !Array.isArray(row) ||
          row[0] !== "List" ||
          row.length < 2 ||
          row.length > 21 ||
          (width && width !== row.length)
        )
          reject(
            "INVALID_MATHJSON",
            "Matrix requires rectangular List rows up to 20 cells.",
          );
        width = row.length;
      }
    }
    if (["Integrate", "Sum"].includes(head)) {
      const range = args[1];
      if (!(
        typeof range === "string" ||
        (Array.isArray(range) &&
          range[0] === "Tuple" &&
          typeof range[1] === "string")
      ))
        reject(
          "INVALID_MATHJSON",
          "Integral/sum needs a variable or Tuple range.",
        );
    }
    return;
  }
  if (
    value &&
    typeof value === "object" &&
    Object.keys(value).length === 1 &&
    "num" in value &&
    typeof value.num === "string" &&
    value.num.length <= 100 &&
    /^[+-]?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?$/.test(value.num)
  )
    return;
  reject(
    "INVALID_MATHJSON",
    "Expected supported MathJSON number, symbol, numeric object or function array.",
  );
}
export const mathjsonAdapter = adapter({
  ...mathjsonSpec,
  encode(c) {
    const r = c as MathRun;
    checkLatex(r.source);
    const parsed = engine.parse(r.source, { form: "raw" })?.json;
    checkMathJSON(parsed);
    const conversionReport = report("partial", "partial", "unsupported", [
      "MathJSON is semantic data without presentation. Raw parsing does not prove equivalence or preserve original LaTeX spelling, spacing, display mode, metadata or external editability.",
    ]);
    conversionReport.fidelity.visualFidelity = "unsupported";
    return { value: JSON.stringify(parsed, null, 2), report: conversionReport };
  },
  decode(s) {
    let value: unknown;
    try {
      value = JSON.parse(s);
    } catch {
      return reject("MALFORMED_JSON", "Malformed MathJSON JSON text.");
    }
    checkMathJSON(value);
    const boxed = engine.box(value as MathJsonExpression, { form: "raw" });
    const latex = boxed.latex;
    checkLatex(latex);
    return {
      value: oneMath(generatedMath(latex, s, "mathjson")),
      report: report("partial", "partial", "preserved", [
        "LaTeX was serialized from MathJSON. No original LaTeX was available; current notation is a new baseline. MathJSON is retained as alternate source. No evaluation or equivalence proof was performed.",
      ]),
    };
  },
});
