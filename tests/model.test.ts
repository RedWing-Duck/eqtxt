import { test } from "node:test";
import assert from "node:assert/strict";
import {
  emptySession,
  message,
  mathRun,
  textRun,
  validate,
} from "../src/model";
import { ChatState } from "../src/chat";
import { eqtxt, chatgpt, registry } from "../src/adapters";
import { corpus } from "./fixtures";
test("exact corpus round trip including modes and ordered prose", () => {
  const s = emptySession();
  const m = message();
  m.blocks[0].runs = [
    { ...textRun(), text: "The error is " },
    ...corpus.map((x, i) => ({
      ...mathRun(x),
      mode: i % 2 ? ("display" as const) : ("inline" as const),
    })),
    { ...textRun(), text: " at this parameter." },
  ];
  s.chats.A.push(m);
  assert.deepEqual(eqtxt.import!(eqtxt.export(s).value).value, s);
  assert.equal(registry.size, 2);
});
test("transfer has fresh ids and independent sources in both directions", () => {
  const s = new ChatState();
  s.drafts.A.blocks[0].runs.push(mathRun(corpus[0]));
  const a = s.send("A");
  const b = s.transfer(a, "B");
  assert.notEqual(a.id, b.id);
  (b.blocks[0].runs[1] as any).source = "x";
  assert.equal((a.blocks[0].runs[1] as any).source, corpus[0]);
  assert.equal(s.transfer(b, "A").blocks[0].runs.length, 2);
});
test("text fallback uses correct delimiters and order", () => {
  const m = message();
  m.blocks[0].runs = [
    { ...textRun(), text: "Before " },
    mathRun(corpus[0]),
    { ...textRun(), text: " after" },
  ];
  assert.equal(chatgpt.export(m).value, `Before \\(${corpus[0]}\\) after`);
  const r = mathRun(corpus[1]);
  r.mode = "display";
  assert.equal(chatgpt.export(r).value, `\\[${corpus[1]}\\]`);
  assert.equal(chatgpt.export(m).fidelity, "text-fallback");
});
test("reject malformed, unsupported, invalid and duplicate IDs", () => {
  assert.throws(() => eqtxt.import!("{"), /Malformed JSON/);
  assert.throws(
    () => validate({ ...emptySession(), version: 2 }),
    /Unsupported/,
  );
  const s = emptySession();
  const m = message();
  s.chats.A.push(m, m);
  assert.throws(() => validate(s), /unique/);
  assert.throws(
    () =>
      validate({
        ...emptySession(),
        chats: { A: [{ id: "x", blocks: [] }], B: [] },
      }),
    /blocks/,
  );
});
test("invalid math format/mode and metadata are rejected", () => {
  for (const patch of [
    { format: "math-json" },
    { mode: "block" },
    { source: 3 },
    { metadata: null },
  ]) {
    const s = emptySession();
    const m = message();
    m.blocks[0].runs.push(Object.assign(mathRun("x"), patch));
    s.chats.A.push(m);
    assert.throws(() => validate(s), /Invalid math/);
  }
});
test("unchanged rendering cannot alter original source metadata", () => {
  const r = mathRun(corpus[2]);
  assert.equal(r.metadata.originalSource, corpus[2]);
  assert.equal(r.metadata.edited, false);
});
