import { test } from "node:test";
import assert from "node:assert/strict";
import { emptySession, message, mathRun, textRun } from "../src/model";
import {
  CUSTOM,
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
});
test("clipboard rejects empty, unsupported-only and multiple-message payloads", () => {
  assert.throws(() => recover({}));
  assert.throws(() => recover({ "text/plain": "" }));
  const s = payload();
  s.chats.B = [message()];
  assert.throws(() => recover({ [CUSTOM]: JSON.stringify(s) }), /exactly one/);
});
