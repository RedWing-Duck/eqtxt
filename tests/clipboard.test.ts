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
test("clipboard rejects empty, unsupported-only and multiple-message payloads", () => {
  assert.throws(() => recover({}));
  assert.throws(() => recover({ "text/plain": "" }));
  const s = payload();
  s.chats.B = [message()];
  assert.throws(() => recover({ [CUSTOM]: JSON.stringify(s) }), /exactly one/);
});
