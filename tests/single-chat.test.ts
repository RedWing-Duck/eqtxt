import { test } from "node:test";
import assert from "node:assert/strict";
import { Conversation, hasContent } from "../src/single-chat/document";
import { message, textRun, mathRun } from "../src/sdk";
test("single chat submission preserves structured order/source and detaches immutable history", () => {
  const draft = message();
  draft.blocks[0].runs = [
    { ...textRun(), text: "Consider the function " },
    mathRun(String.raw`\frac{1}{2}`),
    { ...textRun(), text: " and compare it with " },
    mathRun("x^2+y^2"),
  ];
  const chat = new Conversation();
  const sent = chat.submit(draft);
  assert.deepEqual(
    sent.blocks[0].runs.map((r) => (r.kind === "math" ? r.source : r.text)),
    [
      "Consider the function ",
      String.raw`\frac{1}{2}`,
      " and compare it with ",
      "x^2+y^2",
    ],
  );
  assert.notEqual(sent.id, draft.id);
  const copy = chat.messages;
  const r = copy[0].blocks[0].runs[1];
  if (r.kind === "math") r.source = String.raw`\frac{3}{4}`;
  chat.submit(copy[0]);
  assert.equal(
    (chat.messages[0].blocks[0].runs[1] as any).source,
    String.raw`\frac{1}{2}`,
  );
  assert.equal(
    (chat.messages[1].blocks[0].runs[1] as any).source,
    String.raw`\frac{3}{4}`,
  );
  assert.equal((draft.blocks[0].runs[1] as any).metadata.edited, false);
});
test("empty/invalid single chat submissions fail without changing history", () => {
  const chat = new Conversation();
  assert.equal(hasContent(message()), false);
  assert.throws(() => chat.submit(message()), /Write a message/);
  assert.throws(() => chat.submit({ blocks: [] }));
  const draft = message();
  draft.blocks[0].runs = [{ ...textRun(), text: "  \n " }];
  assert.throws(() => chat.submit(draft));
  assert.equal(chat.messages.length, 0);
});
