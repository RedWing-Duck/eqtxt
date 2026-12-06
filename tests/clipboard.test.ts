import { test } from "node:test";
import assert from "node:assert/strict";
import { emptySession, id, message, mathRun, textRun } from "../src/model";
import {
  CUSTOM,
  copyAsText,
  recover,
  parsePlain,
  MAX_BYTES,
} from "../src/clipboard/representations";
import { corpus } from "./fixtures";
const payload = () => {
  const s = emptySession();
  const m = message();
  m.blocks[0].runs = [
    { ...textRun(), text: "Before " },
    ...corpus.map((s, i) => ({
      ...mathRun(s),
      mode: i % 2 ? ("display" as const) : ("inline" as const),
    })),
    { ...textRun(), text: " after" },
  ];
  s.chats.A = [m];
  return s;
};
test("clipboard native validates and preserves canonical source, modes, metadata and order", () => {
  const s = payload();
  const recovered = recover({ [CUSTOM]: JSON.stringify(s) });
  assert.deepEqual(recovered.message, s.chats.A[0]);
  assert.equal(recovered.report.nativeStructureRecovered, true);
  assert.equal(recovered.report.fidelity.originalSource, "preserved");
  assert.equal(recovered.report.fidelity.visualFidelity, "partial");
});
test("clipboard rejects malformed, unsupported, oversized and invalid metadata without downgrading", () => {
  for (const text of [
    "{",
    JSON.stringify({ ...payload(), version: 77 }),
    "x".repeat(MAX_BYTES + 1),
  ])
    assert.throws(() =>
      recover({ [CUSTOM]: text, "text/plain": "safe fallback" }),
    );
  const s = payload();
  (s.chats.A[0].blocks[0].runs[1] as any).metadata.edited = "yes";
  assert.throws(() => recover({ [CUSTOM]: JSON.stringify(s) }), /Invalid math/);
});
test("plain text reconstructs only explicit delimiters and retains exact source", () => {
  const input = String.raw`Before \(\frac{1}{2}\) after \[x^2\]`;
  const r = recover({ "text/plain": input });
  assert.deepEqual(
    r.message.blocks[0].runs.map((r) =>
      r.kind === "text" ? r.text : r.source,
    ),
    ["Before ", String.raw`\frac{1}{2}`, " after ", "x^2"],
  );
  assert.equal(r.report.fidelity.originalSource, "partial");
  assert.equal(r.report.nativeStructureRecovered, false);
  assert.equal(parsePlain("ordinary x/2 prose").math, false);
  assert.equal(parsePlain(String.raw`unclosed \(x`).math, false);
});
function flat(source: string) {
  return parsePlain(source).message.blocks.map((block) =>
    block.runs.map((run) =>
      run.kind === "text" ? run.text : `${run.mode}:${run.source}`,
    ),
  );
}
test("dollar delimiters become equations only when they are closed and tight", () => {
  assert.deepEqual(flat("$5 and $10"), [["$5 and $10"]]);
  assert.deepEqual(flat("costs $5, $10, or $20"), [["costs $5, $10, or $20"]]);
  assert.deepEqual(flat("$x$"), [["inline:x"]]);
  assert.deepEqual(flat("$ x $"), [["$ x $"]]);
  assert.deepEqual(flat("\\$"), [["$"]]);
  assert.deepEqual(flat("a $ b"), [["a $ b"]]);
  assert.deepEqual(flat("price $5"), [["price $5"]]);
  const display = flat("before\n$$\\int_0^1 x^2\\,dx = \\frac13$$\nafter");
  assert.deepEqual(display, [
    ["before"],
    ["display:\\int_0^1 x^2\\,dx = \\frac13"],
    ["after"],
  ]);
  const multiline = flat("$$\n\\int_0^1 x^2\\,dx = \\frac13\n$$");
  assert.deepEqual(multiline, [["display:\\int_0^1 x^2\\,dx = \\frac13"]]);
});
test("a mixed Gemini-style note keeps prose order and both equation styles", () => {
  const sample = [
    "Einstein wrote $E=mc^2$ in 1905.",
    "A ratio is $\\frac{a}{b}$.",
    "",
    "$$",
    "\\int_0^1 x^2\\,dx = \\frac13",
    "$$",
    "That is the whole note.",
  ].join("\n");
  assert.deepEqual(flat(sample), [
    ["Einstein wrote ", "inline:E=mc^2", " in 1905."],
    ["A ratio is ", "inline:\\frac{a}{b}", "."],
    ["display:\\int_0^1 x^2\\,dx = \\frac13"],
    ["That is the whole note."],
  ]);
});
test("old font switches become MathLive commands in every delimiter", () => {
  const kin = String.raw`\mathcal L_{\rm kin}=\frac12\partial_\mu\varphi\partial^\mu\varphi`;
  const roman = String.raw`\mathcal L_{\mathrm{kin}}=\frac12\partial_\mu\varphi\partial^\mu\varphi`;
  assert.deepEqual(flat(`$${kin}$`), [[`inline:${roman}`]]);
  assert.deepEqual(flat(String.raw`\(` + kin + String.raw`\)`), [[`inline:${roman}`]]);
  assert.deepEqual(flat(String.raw`\[` + kin + String.raw`\]`), [[`display:${roman}`]]);
  assert.deepEqual(flat(`$$${kin}$$`), [[`display:${roman}`]]);
  assert.deepEqual(flat("$" + String.raw`{\rm X}` + "$"), [[String.raw`inline:\mathrm{X}`]]);
  assert.deepEqual(flat("$" + String.raw`_{\rm kin}` + "$"), [[String.raw`inline:_{\mathrm{kin}}`]]);
  assert.deepEqual(flat(String.raw`$_{\it ab}$`), [[String.raw`inline:_{\mathit{ab}}`]]);
  assert.deepEqual(flat(String.raw`$_{\bf ab}$`), [[String.raw`inline:_{\mathbf{ab}}`]]);
  assert.deepEqual(flat(String.raw`$_{\sf ab}$`), [[String.raw`inline:_{\mathsf{ab}}`]]);
  assert.deepEqual(flat(String.raw`$_{\tt ab}$`), [[String.raw`inline:_{\mathtt{ab}}`]]);
  assert.deepEqual(flat(String.raw`$_{\cal ab}$`), [[String.raw`inline:_{\mathcal{ab}}`]]);
  assert.deepEqual(flat("$" + String.raw`{hello \rm kin}` + "$"), [
    [String.raw`inline:{hello \mathrm{kin}}`],
  ]);
  assert.deepEqual(flat(String.raw`$\mathcal{L}$`), [[String.raw`inline:\mathcal{L}`]]);
  assert.deepEqual(flat(String.raw`$\mathrm{kin}$`), [[String.raw`inline:\mathrm{kin}`]]);
});
test("bare bracket lines become display equations when the inside is LaTeX", () => {
  const first = String.raw`\mathcal L_{\rm kin}=\frac12\partial_\mu\varphi\partial^\mu\varphi`;
  const second = [
    String.raw`\mathcal L_{\rm kin}=`,
    String.raw`-\frac{a_0^2}{8\pi G}`,
    String.raw`\mathcal F\left(\frac{(\partial\varphi)^2}{a_0^2}\right)`,
  ].join("\n");
  const shown = (source: string) => source.replaceAll(String.raw`_{\rm kin}`, String.raw`_{\mathrm{kin}}`);
  const sample = [
    "Original:",
    "[",
    first,
    "]",
    "Proposed replacement:",
    "[",
    ...second.split("\n"),
    "]",
    "With weak-field behavior:",
  ].join("\n");
  assert.deepEqual(flat(sample), [
    ["Original:"],
    [`display:${shown(first)}`],
    ["Proposed replacement:"],
    [`display:${shown(second)}`],
    ["With weak-field behavior:"],
  ]);
  assert.match(shown(first), /\\mathrm\{kin\}/);
  assert.match(shown(second), /\\mathrm\{kin\}/);
  const spaced = ["  [  ", String.raw`x^{2}+y_{i}`, "  ]  "].join("\n");
  assert.deepEqual(flat(spaced), [["display:x^{2}+y_{i}"]]);
  const oneLine = String.raw`[ \frac{1}{2} ]`;
  assert.deepEqual(flat(oneLine), [[String.raw`display:\frac{1}{2}`]]);
});
test("bare brackets stay prose when the inside is not LaTeX", () => {
  assert.deepEqual(
    flat(["- [ ] milk", "- [x] done"].join("\n")),
    [["- [ ] milk"], ["- [x] done"]],
  );
  assert.deepEqual(flat(["[", "item one", "]"].join("\n")), [
    ["["],
    ["item one"],
    ["]"],
  ]);
  const json = ["[", '  {"a": 1}', "]"].join("\n");
  assert.deepEqual(flat(json), [["["], ['  {"a": 1}'], ["]"]]);
  assert.deepEqual(flat(["[", "x^2 + y^2", "]"].join("\n")), [
    ["["],
    ["x^2 + y^2"],
    ["]"],
  ]);
  assert.deepEqual(flat(String.raw`See (\frac{1}{2}) today.`), [
    [String.raw`See (\frac{1}{2}) today.`],
  ]);
  assert.deepEqual(flat("A note [see \\ref{eq}] in prose."), [
    ["A note [see \\ref{eq}] in prose."],
  ]);
  assert.deepEqual(flat(String.raw`Before \(\frac{1}{2}\) after \[x^2\]`), [
    ["Before ", String.raw`inline:\frac{1}{2}`, " after ", "display:x^2"],
  ]);
  assert.deepEqual(
    flat(["before", "\\[", String.raw`\int_0^1 x^2\,dx`, "\\]", "after"].join("\n")),
    [["before"], [String.raw`display:\int_0^1 x^2\,dx`], ["after"]],
  );
  assert.deepEqual(flat(String.raw`See \\(x\\) and \\[y\\] today.`), [
    [String.raw`See \(x\) and \[y\] today.`],
  ]);
});
test("clipboard rejects empty, unsupported-only and multiple-message payloads", () => {
  assert.throws(() => recover({}));
  assert.throws(() => recover({ "text/plain": "" }));
  const s = payload();
  s.chats.B = [message()];
  assert.throws(() => recover({ [CUSTOM]: JSON.stringify(s) }), /exactly one/);
});
function paragraph(runs: ReturnType<typeof textRun | typeof mathRun>[]) {
  return { id: id(), kind: "paragraph" as const, runs };
}
function shape(source: string) {
  return parsePlain(source).message.blocks.map((block) =>
    block.runs.map((run) =>
      run.kind === "text"
        ? { kind: "text" as const, text: run.text }
        : { kind: "math" as const, mode: run.mode, source: run.source },
    ),
  );
}
function documentShape(doc: ReturnType<typeof message>) {
  return doc.blocks.map((block) =>
    block.runs.map((run) =>
      run.kind === "text"
        ? { kind: "text" as const, text: run.text }
        : { kind: "math" as const, mode: run.mode, source: run.source },
    ),
  );
}
test("copy as serializes mixed math, literal dollars, literal delimiters, and empty text", () => {
  const empty = message();
  assert.equal(copyAsText(empty, "dollars"), "");
  assert.equal(copyAsText(empty, "parens"), "");
  assert.equal(copyAsText(empty, "latex"), "");
  const blank = message();
  blank.blocks = [];
  assert.equal(copyAsText(blank, "dollars"), "");
  assert.equal(copyAsText(blank, "latex"), "");

  const prose = message();
  const proseRun = textRun();
  proseRun.text = "price $5 and \\(x\\) plus $y$";
  prose.blocks[0].runs = [proseRun];
  assert.equal(copyAsText(prose, "dollars"), String.raw`price \$5 and \(x\) plus \$y\$`);
  assert.equal(copyAsText(prose, "parens"), String.raw`price $5 and \\(x\\) plus \$y\$`);
  assert.equal(copyAsText(prose, "latex"), "");

  const inline = message();
  inline.blocks[0].runs = [mathRun("E=mc^2")];
  assert.equal(copyAsText(inline, "dollars"), "$E=mc^2$");
  assert.equal(copyAsText(inline, "parens"), String.raw`\(E=mc^2\)`);
  assert.equal(copyAsText(inline, "latex"), "E=mc^2");

  const display = mathRun(String.raw`\int_0^1 x^2\,dx`);
  display.mode = "display";
  const only = message();
  only.blocks = [paragraph([display])];
  assert.equal(
    copyAsText(only, "dollars"),
    ["$$", String.raw`\int_0^1 x^2\,dx`, "$$"].join("\n"),
  );
  assert.equal(
    copyAsText(only, "parens"),
    ["\\[", String.raw`\int_0^1 x^2\,dx`, "\\]"].join("\n"),
  );
  assert.equal(copyAsText(only, "latex"), String.raw`\int_0^1 x^2\,dx`);

  const lead = textRun();
  lead.text = "Cost $5 and ";
  const middle = mathRun("E=mc^2");
  const tail = textRun();
  tail.text = " today.";
  tail.style = { bold: true };
  const shown = mathRun(String.raw`\int_0^1 x^2\,dx`);
  shown.mode = "display";
  const mixed = message();
  mixed.blocks = [paragraph([lead, middle, tail]), paragraph([shown])];
  assert.equal(
    copyAsText(mixed, "dollars"),
    [
      String.raw`Cost \$5 and $E=mc^2$ today.`,
      "$$",
      String.raw`\int_0^1 x^2\,dx`,
      "$$",
    ].join("\n"),
  );
  const literal = textRun();
  literal.text = String.raw` today \(not\) and \[y\].`;
  const parenMixed = message();
  parenMixed.blocks = [paragraph([lead, middle, literal]), paragraph([structuredClone(shown)])];
  assert.equal(
    copyAsText(parenMixed, "parens"),
    [
      String.raw`Cost $5 and \(E=mc^2\) today \\(not\\) and \\[y\\].`,
      "\\[",
      String.raw`\int_0^1 x^2\,dx`,
      "\\]",
    ].join("\n"),
  );
  assert.equal(copyAsText(parenMixed, "latex"), ["E=mc^2", String.raw`\int_0^1 x^2\,dx`].join("\n"));
});
test("dollar and parenthesis copy as text paste back with the same structure", () => {
  const lead = textRun();
  lead.text = "Cost $5 and ";
  const middle = mathRun("E=mc^2");
  const tail = textRun();
  tail.text = " today.";
  tail.style = { bold: true };
  const shown = mathRun(String.raw`\int_0^1 x^2\,dx`);
  shown.mode = "display";
  const dollars = message();
  dollars.blocks = [paragraph([lead, middle, tail]), paragraph([shown]), paragraph([Object.assign(textRun(), { text: "Done." })])];
  const dollarText = copyAsText(dollars, "dollars");
  const dollarParsed = parsePlain(dollarText).message;
  assert.deepEqual(shape(dollarText), documentShape(dollars));
  assert.equal(dollarParsed.blocks[0].runs[2].kind === "text" && dollarParsed.blocks[0].runs[2].style, undefined);
  assert.equal(copyAsText(dollarParsed, "dollars"), dollarText);

  const literal = textRun();
  literal.text = String.raw` today \(not\) and \[y\].`;
  const parens = message();
  parens.blocks = [paragraph([lead, middle, literal]), paragraph([structuredClone(shown)])];
  const parenText = copyAsText(parens, "parens");
  assert.deepEqual(shape(parenText), documentShape(parens));
  assert.equal(copyAsText(parsePlain(parenText).message, "parens"), parenText);

  const before = textRun();
  before.text = "See ";
  const shownInline = mathRun("x^2");
  shownInline.mode = "display";
  const after = textRun();
  after.text = " later";
  const shared = message();
  shared.blocks = [paragraph([before, shownInline, after])];
  for (const format of ["dollars", "parens"] as const) {
    const once = copyAsText(shared, format);
    const again = copyAsText(parsePlain(once).message, format);
    assert.equal(again, once);
    assert.deepEqual(shape(once), [
      [{ kind: "text", text: "See " }],
      [{ kind: "math", mode: "display", source: "x^2" }],
      [{ kind: "text", text: " later" }],
    ]);
  }
});

test("markdown display paste keeps one paragraph boundary on each side", () => {
  const lead = "The quadratic formula says:";
  const equation = String.raw`x = \frac{-b \pm \sqrt{b^2 - 4ac}}{2a}`;
  const tail = "Euler's identity, $e^{i\\pi} + 1 = 0$, ties together five constants.";
  const display = "$$" + equation + "$$";
  const leadRow = [{ kind: "text", text: lead }];
  const displayRow = [{ kind: "math", mode: "display", source: equation }];
  const tailRow = [
    { kind: "text", text: "Euler's identity, " },
    { kind: "math", mode: "inline", source: String.raw`e^{i\pi} + 1 = 0` },
    { kind: "text", text: ", ties together five constants." },
  ];

  assert.deepEqual(shape([lead, display, tail].join("\n\n")), [leadRow, displayRow, tailRow]);
  assert.deepEqual(shape([display, tail].join("\n\n")), [displayRow, tailRow]);
  assert.deepEqual(shape([lead, display, ""].join("\n\n")), [leadRow, displayRow]);
  assert.deepEqual(shape([lead, tail].join("\n\n")), [
    leadRow,
    [{ kind: "text", text: "" }],
    tailRow,
  ]);
  assert.deepEqual(shape([lead, "Five constants."].join("\n\n")), [
    leadRow,
    [{ kind: "text", text: "" }],
    [{ kind: "text", text: "Five constants." }],
  ]);
});

test("plain paste consumes any number of newlines after a display equation", () => {
  for (const display of ["$$x^2$$", String.raw`\[x^2\]`]) {
    for (const count of [2, 3, 4, 12]) {
      const separator = "\n".repeat(count);
      const source = `Before\n\n${display}${separator}After\n\n\nLast`;
      const recovered = recover({ "text/plain": source });
      assert.equal(recovered.report.selectedRepresentation, "text/plain");
      assert.deepEqual(
        recovered.message.blocks.map((block) =>
          block.runs.map((run) => run.kind === "text" ? run.text : `${run.mode}:${run.source}`),
        ),
        [["Before"], ["display:x^2"], ["After"], [""], [""], ["Last"]],
        JSON.stringify(source),
      );
      assert.deepEqual(flat(`${display}${separator}After`), [["display:x^2"], ["After"]]);
      assert.deepEqual(flat(`Before\n\n${display}${separator}`), [["Before"], ["display:x^2"]]);
    }
  }
});
