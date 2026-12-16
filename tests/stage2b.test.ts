import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { eqtxt } from "../src/adapters";
import { emptySession, type Message } from "../src/model";
import { exportMarkdownDocument as markdown, importMarkdownDocument as readMarkdown } from "../src/formats/markdown";
import { exportTypst, importTypst } from "../src/formats/typst";
import { docxToMessage, messageToDocx } from "../src/notepad/office";
function native(doc: Message) {
  const session = emptySession();
  session.chats.A.push(doc);
  return eqtxt.export(session).value;
}
function readNative(source: string) {
  return eqtxt.import!(source).value.chats.A[0];
}

function fixture(name: string) {
  return docxToMessage(readFileSync(new URL("./fixtures/stage2b/" + name + ".docx", import.meta.url)));
}
const numbered = { kind: "number", level: 0 } as const;
const nested = { ...numbered, level: 1 };
const bullet = { kind: "bullet", level: 0 } as const;
const restarted = [numbered, nested, numbered, undefined, numbered];

test("LibreOffice lists and resaved numbering restart", () => {
  assert.deepEqual(fixture("lists").blocks.map(b => b.list), [bullet, { ...bullet, level: 1 }, numbered, numbered]);
  assert.deepEqual(fixture("restart").blocks.map(b => b.list), restarted);
});

function lists<T>(read: (value: T) => Message, save: (doc: Message) => T) {
  const doc = read(save(readMarkdown("1. One\n  1. Sub\n2. Two\n\nGap\n\n1. Three\n\n- Bullet")));
  const run = doc.blocks[0].runs[0];
  assert.equal(run.kind, "text");
  run.text += " edited";
  const saved = save(doc);
  const reopened = read(saved);
  assert.deepEqual(reopened.blocks.map(b => b.list), [...restarted, bullet]);
  assert.deepEqual(save(reopened), saved);
  return saved;
}
test("Markdown list edits and restart", () => {
  assert.equal(lists(readMarkdown, markdown), "1. One edited\n\n  1. Sub\n\n2. Two\n\nGap\n\n1. Three\n\n- Bullet");
});
test("Typst list edits and restart", () => { lists(importTypst, exportTypst); });
test("DOCX list edits and restart", () => { lists(docxToMessage, messageToDocx); });
test("native list edits and restart", () => { lists(readNative, native); });
test("two-space ordered nesting reaches level two and clamps deeper items", () => {
  const doc = readMarkdown("1. A\n\n  1. B\n\n    1. C\n\n      1. D");
  assert.deepEqual(doc.blocks.map(b => b.list?.level), [0, 1, 2, 2]);
});
