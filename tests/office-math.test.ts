import { test } from "node:test";
import assert from "node:assert/strict";
import { mathRun, message, textRun } from "../src/sdk";
import { exportOmml } from "../src/documents/omml";
import { docxToMessage, messageToDocx } from "../src/notepad/office";
import { readZip, writeZip } from "../src/documents/zip";
import { isParagraphPaste } from "../src/single-chat/spacing";

const constructs = [
  ["fraction", String.raw`\frac{1}{2}`],
  ["binomial", String.raw`\binom{n}{k}`],
  ["square root", String.raw`\sqrt{x}`],
  ["nth root", String.raw`\sqrt[3]{x}`],
  ["superscript", "x^2"],
  ["subscript", "x_i"],
  ["subsuperscript", "x_i^2"],
  ["sum", String.raw`\sum_{i=1}^{n} i`],
  ["integral", String.raw`\int_{0}^{1} x^{2} \, dx`],
  ["function", String.raw`\sin x`],
  ["delimiters", String.raw`\left(x+1\right)`],
  ["matrix", String.raw`\begin{bmatrix}1&2\\3&4\end{bmatrix}`],
  ["accent", String.raw`\hat{x}`],
  ["greek", String.raw`\alpha+\beta`],
  ["text", String.raw`\text{hello}`],
  ["times", String.raw`a\times b`],
  ["unsupported", String.raw`\underbrace{a+b}_{n}`],
] as const;

function restored(source: string) {
  const run = mathRun(source);
  const document = message();
  document.blocks[0].runs = [run];
  const back = docxToMessage(messageToDocx(document));
  return back.blocks[0].runs.find((item) => item.kind === "math");
}

test("Office Math round trip keeps editable LaTeX for the supported set", () => {
  const table: Record<string, string> = {};
  for (const [name, source] of constructs) {
    let exported = true;
    try {
      exportOmml(mathRun(source));
    } catch {
      exported = false;
    }
    const math = restored(source);
    if (!exported || !math || math.kind !== "math") {
      table[name] = "lossy";
      continue;
    }
    if (math.source === source) table[name] = "identical";
    else {
      try {
        table[name] =
          exportOmml(mathRun(math.source)) === exportOmml(mathRun(source))
            ? "canonicalized"
            : "lossy";
      } catch {
        table[name] = "lossy";
      }
    }
  }
  assert.equal(table.fraction, "identical");
  assert.equal(table["square root"], "identical");
  assert.equal(table.superscript, "identical");
  assert.equal(table.subscript, "identical");
  assert.equal(table.sum, "identical");
  assert.equal(table.matrix, "identical");
  assert.equal(table.greek, "identical");
  assert.equal(table.unsupported, "lossy");
  assert.ok(["identical", "canonicalized", "lossy"].includes(table.binomial));
  assert.ok(["identical", "canonicalized", "lossy"].includes(table.accent));
  assert.ok(["identical", "canonicalized", "lossy"].includes(table.delimiters));
  assert.ok(["identical", "canonicalized", "lossy"].includes(table.function));
  assert.ok(["identical", "canonicalized", "lossy"].includes(table.text));
  assert.ok(["identical", "canonicalized", "lossy"].includes(table.integral));
  assert.ok(["identical", "canonicalized"].includes(table.times));
  assert.deepEqual(table, {
    fraction: "identical",
    binomial: "identical",
    "square root": "identical",
    "nth root": "identical",
    superscript: "identical",
    subscript: "identical",
    subsuperscript: "identical",
    sum: "identical",
    integral: "identical",
    function: "identical",
    delimiters: "identical",
    matrix: "identical",
    accent: "identical",
    greek: "identical",
    text: "identical",
    times: "identical",
    unsupported: "lossy",
  });
});

test("Word prose keeps bold italic underline strike and alignment around math", () => {
  const document = message();
  document.blocks[0].align = "center";
  document.blocks[0].runs = [
    { ...textRun(), text: "The ", style: { bold: true } },
    mathRun(String.raw`\frac{5}{6}`),
    { ...textRun(), text: " result", style: { italic: true, underline: true, strike: true } },
  ];
  const back = docxToMessage(messageToDocx(document));
  assert.equal(back.blocks[0].align, "center");
  const [before, equation, after] = back.blocks[0].runs;
  assert.equal(before.kind, "text");
  if (before.kind === "text") assert.deepEqual(before.style, { bold: true });
  assert.equal(equation.kind, "math");
  if (equation.kind === "math") {
    assert.equal(equation.source, String.raw`\frac{5}{6}`);
    assert.equal(equation.metadata.origin, "import:omml:original-latex");
  }
  assert.equal(after.kind, "text");
  if (after.kind === "text")
    assert.deepEqual(after.style, { italic: true, underline: true, strike: true });
});

test("a changed equation discards stored LaTeX that no longer matches", () => {
  const document = message();
  document.blocks[0].runs = [mathRun(String.raw`\frac{1}{2}`)];
  const parts = readZip(messageToDocx(document));
  const files: Record<string, string> = {};
  for (const [name, data] of parts) files[name] = new TextDecoder().decode(data);
  files["word/document.xml"] = files["word/document.xml"]
    .replaceAll(">1</m:t>", ">3</m:t>")
    .replaceAll(">2</m:t>", ">4</m:t>");
  const back = docxToMessage(writeZip(files));
  const equation = back.blocks[0].runs.find((run) => run.kind === "math");
  assert.equal(equation?.kind, "math");
  if (equation?.kind === "math") {
    assert.notEqual(equation.source, String.raw`\frac{1}{2}`);
    assert.notEqual(equation.metadata.origin, "import:omml:original-latex");
  }
});

test("paragraph paste classification stays separate from a one-word fragment", () => {
  assert.equal(isParagraphPaste([{ runs: [{ kind: "text", text: "The result is plain." }] }]), true);
  assert.equal(isParagraphPaste([{ runs: [{ kind: "text", text: "X" }] }]), false);
});

test("Office Math exports operators, relations, arrows, ellipses and prime", () => {
  for (const [command, glyph] of Object.entries({
    pm: "±", mp: "∓", div: "÷", neq: "≠", approx: "≈", prod: "∏",
    nabla: "∇", in: "∈", subset: "⊂", cup: "∪", cap: "∩",
    rightarrow: "→", Rightarrow: "⇒", leftarrow: "←",
    ldots: "…", cdots: "⋯", prime: "′",
  })) {
    const omml = exportOmml(mathRun("\\" + command));
    assert.ok(omml.includes(">" + glyph + "</m:t>"), command);
  }
  assert.match(exportOmml(mathRun(String.raw`\prod_{i=1}^{n} i`)), /<m:nary>/);
});

test("the display quadratic formula exports a native fraction and radical", () => {
  const run = mathRun(String.raw`\frac{-b \pm \sqrt{b^2 - 4ac}}{2a}`);
  run.mode = "display";
  const omml = exportOmml(run);
  assert.match(omml, /<m:f>/);
  assert.match(omml, /<m:rad>/);
  assert.ok(omml.includes("±"));
});

test("the Word-test sum ends before the equality and the matrix has scalable fences", () => {
  const sum = String.raw`\sum_{i=1}^{n} i = \frac{n(n+1)}{2}`;
  const matrix = String.raw`\begin{pmatrix} a & b \\ c & d \end{pmatrix}`;
  const document = message();
  const display = mathRun(matrix);
  display.mode = "display";
  document.blocks[0].runs = [{ ...textRun(), text: "Sum: " }, mathRun(sum), display];
  const bytes = messageToDocx(document);
  const xml = new TextDecoder().decode(readZip(bytes).get("word/document.xml"));
  const [sumXml, matrixXml] = xml.split("<m:oMathPara>");
  assert.match(sumXml, /<m:sub>.*>=<.*<\/m:sub>/);
  assert.match(sumXml, />i<\/m:t><\/m:r><\/m:e><\/m:nary><m:r><m:t[^>]*>=<\/m:t><\/m:r><m:f>/);
  assert.ok(matrixXml.includes('<m:d><m:dPr><m:begChr m:val="("/><m:endChr m:val=")"/>'));
  assert.ok(matrixXml.includes("</m:dPr><m:e><m:m>"));
  const runs = docxToMessage(bytes).blocks.flatMap(b => b.runs);
  assert.deepEqual(runs.flatMap(r => r.kind === "math" ? [r.source] : []), [sum, matrix]);
});

test("function letters keep their base and primes in native Office scripts", () => {
  const square = exportOmml(mathRun("x^2"));
  const powerXml = (base: string, exponent: string) =>
    '<m:sSup><m:e><m:r><m:t xml:space="preserve">' + base +
    '</m:t></m:r></m:e><m:sup><m:r><m:t xml:space="preserve">' + exponent +
    '</m:t></m:r></m:sup></m:sSup>';
  assert.equal(square,
    '<m:oMath xmlns:m="http://schemas.openxmlformats.org/officeDocument/2006/math">' +
    powerXml("x", "2") + "</m:oMath>");
  for (const letter of ["f", "g", "h"]) {
    for (const power of ["^2", "^{2}"])
      assert.equal(exportOmml(mathRun(letter + power)), square.replace(">x<", ">" + letter + "<"));
    assert.match(exportOmml(mathRun(letter + "_i")), /<m:sSub>/);
    assert.match(exportOmml(mathRun(letter + "_i^2")), /<m:sSubSup>/);
  }
  for (const source of ["f'(x)", "f''(x)", "g'(t)", String.raw`f^{\prime}`]) {
    const xml = exportOmml(mathRun(source));
    assert.ok(xml.includes(powerXml(source[0], source.includes("''") ? "′′" : "′")), source);
  }
});
