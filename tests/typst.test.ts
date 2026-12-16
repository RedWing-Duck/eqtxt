import assert from "node:assert/strict";
import { test } from "node:test";
import { exportTypst, importTypst } from "../src/formats/typst";
import { mathRun, message, type MathRun } from "../src/sdk";

const accentsAndMatrices = [
  ["$hat(x) + macron(y) + arrow(v)$", String.raw`\hat{x} + \bar{y} + \vec{v}`],
  ["$dot(x) + dot.double(x) + tilde(x)$", String.raw`\dot{x} + \ddot{x} + \tilde{x}`],
  ["$mat(a, b; c, d)$", String.raw`\begin{matrix}a&b\\c&d\end{matrix}`],
  ['$ mat(delim: "(", 1, 2; 3, 4) $', String.raw`\begin{pmatrix}1&2\\3&4\end{pmatrix}`],
  ['$mat(delim: "[", hat(x), frac(a, b); alpha, x_i)$',
    String.raw`\begin{bmatrix}\hat{x}&\frac{a}{b}\\\alpha&x_{i}\end{bmatrix}`],
] as const;

const fixtures = [
  ["$x dot (y + z)$", String.raw`x \cdot (y + z)`],
  ...accentsAndMatrices,
  ["$frac(a, b)$", String.raw`\frac{a}{b}`],
  ["$frac(frac(a, b), sqrt(c))$", String.raw`\frac{\frac{a}{b}}{\sqrt{c}}`],
  ["$x_i + x^2 + x_i^2$", "x_{i} + x^{2} + x_{i}^{2}"],
  ["$ x_(i + 1)^(n - 1) $", "x_{i + 1}^{n - 1}"],
  ["$ sum_(i = 1)^n x_i $", String.raw`\sum_{i = 1}^{n} x_{i}`],
  ["$ integral_0^(infinity) sqrt(x) d x $", String.raw`\int_{0}^{\infty} \sqrt{x} d x`],
  ["$lim_(x arrow.r 0) sin(x) + cos(pi) + log(x)$", String.raw`\lim_{x \to 0} \sin(x) + \cos(\pi) + \log(x)`],
  ["$tan(x) + ln(x) + exp(x)$", String.raw`\tan(x) + \ln(x) + \exp(x)`],
  ["$alpha + beta + Gamma + theta.alt + omicron$", String.raw`\alpha + \beta + \Gamma + \vartheta + ο`],
  ["$pi lt.eq infinity arrow.l x gt.eq 3.14$", String.raw`\pi \leq \infty \leftarrow x \geq 3.14`],
  ["$x times y dot z plus.minus a eq.not b$", String.raw`x \times y \cdot z \pm a \neq b`],
  ["$x subset.eq y union z arrow.r.double a in.not emptyset$", String.raw`x \subseteq y \cup z \Rightarrow a \notin \emptyset`],
  ["$(a + b) : x ! | y . z$", "(a + b) : x ! | y . z"],
  [String.raw`$frac(a \, b, c)$`, String.raw`\frac{a , b}{c}`],
] as const;

for (const [typst, latex] of fixtures) {
  test(`Typst math fixture ${typst}`, () => {
    const document = importTypst(typst);
    const [run] = document.blocks[0].runs as MathRun[];
    assert.equal(run.kind, "math");
    assert.equal(run.source, latex);
    assert.equal(run.mode, typst.startsWith("$ ") ? "display" : "inline");
    assert.equal(exportTypst(document), typst);

    const authored = message();
    const equation = mathRun(latex);
    equation.mode = run.mode;
    authored.blocks[0].runs = [equation];
    assert.equal(exportTypst(authored), typst);
  });
}

test("headings, paragraphs and math survive a source round trip", () => {
  const canonical = "= Notes\n\nA formula $frac(x_i, y^2)$\n\n== Next\n\n$ sqrt(2) $";
  const document = importTypst(canonical);
  assert.deepEqual(document.blocks.map((block) => block.heading), [1, undefined, 2, undefined]);
  assert.equal(exportTypst(document), canonical);
  assert.equal(exportTypst(importTypst(exportTypst(document))), canonical);
});

test("noncanonical whitespace and symbol aliases stabilize after the first export", () => {
  const document = importTypst("= Notes\r\nThe answer $sum_(i=1)^n  x_i -> oo$.");
  const canonical = exportTypst(document);
  assert.equal(canonical, "= Notes\n\nThe answer $sum_(i = 1)^n x_i arrow.r infinity$\\.");
  assert.equal(exportTypst(importTypst(canonical)), canonical);
});

test("unsupported math, markup and escaped dollars stay literal", () => {
  const source = [
    "#let example = [\n\n$frac(1, 2)$\n]\n// $x^2$\n/* outer /* nested */ $x$ */",
    "$unknown(x)$ or $a/b$ or $frac(a, b, c)$ or $op(\"$x$\")$",
    "literal \\$price and unmatched $x",
  ].join("\n\n");
  const document = importTypst(source);
  assert.deepEqual(document.blocks.flatMap((block) => block.runs.map((run) =>
    run.kind === "text" ? run.text : { math: run.source },
  )), source.replace("\\$price", "$price").split(/\n\n(?!\$frac)/));
  const exported = exportTypst(document);
  assert.equal(exportTypst(importTypst(exported)), exported);
});

test("unsupported LaTeX exports as its literal source", () => {
  const document = message();
  document.blocks[0].runs = [mathRun(String.raw`\begin{vmatrix}x&y\end{vmatrix}`)];
  const [run] = importTypst(exportTypst(document)).blocks[0].runs;
  assert.equal(run.kind, "text");
  if (run.kind === "text")
    assert.equal(run.text, String.raw`$\begin{vmatrix}x&y\end{vmatrix}$`);
});

test("common TeX fraction and parenthesis aliases export to the supported syntax", () => {
  const authored = message();
  authored.blocks[0].runs = [mathRun(String.raw`\dfrac{1}{\left(x+2\right)}`)];
  assert.equal(exportTypst(authored), "$frac(1, (x + 2))$");
});

function editTypst(input: string, expected: string, mode: MathRun["mode"] = "inline") {
  const doc = importTypst(input);
  const [run] = doc.blocks[0].runs;
  assert.equal(run.kind, "math");
  assert.equal(run.source, expected);
  assert.equal(run.mode, mode);
  run.source += " + z";
  const saved = exportTypst(doc);
  const reopened = importTypst(saved);
  const [again] = reopened.blocks[0].runs;
  assert.equal(again.kind, "math");
  assert.equal(again.source, run.source);
  assert.equal(again.mode, mode);
  assert.equal(exportTypst(reopened), saved);
  return saved;
}

test("Typst multi-letter identifiers", () => {
  editTypst('$max(sin(alpha), cosh(x)) + "speed2"_i + det(A)$',
    String.raw`\max(\sin(\alpha) , \cosh(x)) + \mathrm{speed2}_{i} + \det(A)`);
  editTypst('$op("cost")(x) + sinc(y) + x y$', String.raw`\operatorname{cost} (x) + \operatorname{sinc} (y) + x y`);
  const literal = "$unknown(x) + sin(y)$";
  const [run] = importTypst(literal).blocks[0].runs;
  assert.equal(run.kind, "text");
  assert.equal(run.text, literal);
});

test("Typst Greek, relations, arrows and sets", () => {
  editTypst("$Alpha + Beta + Rho + omega lt.double Chi$", String.raw`Α + Β + Ρ + \omega \ll Χ`);
  editTypst("$x in RR mapsto y arrow.r.long ZZ without NN$", String.raw`x \in ℝ \mapsto y \longrightarrow ℤ \setminus ℕ`);
  editTypst("$A subset.eq.not B union.big C tilde.eq D$", String.raw`A \nsubseteq B \bigcup C \simeq D`);
  const source = "$alpha arrow.unmapped beta$";
  const doc = importTypst(source);
  const [run] = doc.blocks[0].runs;
  assert.equal(run.kind, "text");
  assert.equal(run.text, source);
  const saved = exportTypst(doc);
  assert.equal(exportTypst(importTypst(saved)), saved);
});

test("Typst display spacing", () => {
  for (const input of ["$ x^2$", "$x^2 $", "$\tx^2\t$", "$\r\n  x^2\r\n$", "$\nx^2$"])
    assert.equal(editTypst(input, "x^{2}", "display"), "$ x^2 + z $");
  assert.equal(editTypst("$x^2$", "x^{2}"), "$x^2 + z$");
  const [run] = importTypst("$ unknown(x)$").blocks[0].runs;
  assert.equal(run.kind, "text");
  assert.equal(run.text, "$ unknown(x)$");
});

test("Typst accents and matrices stay editable after saving and reopening", () => {
  for (const [typst, latex] of accentsAndMatrices)
    editTypst(typst, latex, typst.startsWith("$ ") ? "display" : "inline");
});

test("unsupported delimiters and malformed matrices stay literal", () => {
  for (const input of ['$mat(delim: "|", a, b)$', "$mat(a, b; c)$", "$mat(a,, b)$"]) {
    const [run] = importTypst(input).blocks[0].runs;
    assert.equal(run.kind, "text");
    assert.equal(run.text, input);
  }
});
