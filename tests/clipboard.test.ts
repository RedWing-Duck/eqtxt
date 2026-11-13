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
test("clipboard rejects empty, unsupported-only and multiple-message payloads", () => {
  assert.throws(() => recover({}));
  assert.throws(() => recover({ "text/plain": "" }));
  const s = payload();
  s.chats.B = [message()];
  assert.throws(() => recover({ [CUSTOM]: JSON.stringify(s) }), /exactly one/);
});
