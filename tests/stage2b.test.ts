import { validateSession } from "../src/model/validation";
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

const typography = { fontFamily: "Georgia", fontSizePt: 14, color: "123456", highlight: "yellow" };
function fonts<T>(read: (value: T) => Message, save: (doc: Message) => T) {
  const doc = read(save(fixture("fonts")));
  const run = doc.blocks[0].runs[0];
  assert.equal(run.kind, "text");
  run.text += " edited";
  const saved = save(doc);
  const reopened = read(saved);
  const first = reopened.blocks[0].runs[0];
  assert.equal(first.kind, "text");
  assert.equal(first.text, "One edited");
  assert.deepEqual(first.style, typography);
  assert.deepEqual(save(reopened), saved);
}
test("LibreOffice mixed fonts, shading and resaved highlights", () => {
  for (const name of ["fonts", "fonts-resaved"])
    assert.deepEqual(fixture(name).blocks[0].runs.map(r => r.kind === "text" && r.style),
      [typography, { fontFamily: "Arial", fontSizePt: 18, color: "FF0000" }]);
});
test("DOCX font edits", () => fonts(docxToMessage, messageToDocx));
test("Typst font edits", () => fonts(importTypst, exportTypst));
test("native font edits", () => fonts(readNative, native));
test("Markdown drops font properties while keeping emphasis", () => {
  const doc = fixture("fonts");
  const run = doc.blocks[0].runs[0];
  assert.equal(run.kind, "text");
  run.style!.bold = true;
  assert.equal(markdown(doc), "**One**Two");
});
test("native validation rejects invalid font properties", () => {
  for (const style of [{ fontFamily: "" }, { fontSizePt: -1 }, { color: "#abcdef" }, { highlight: "purple" }]) {
    const session = emptySession();
    const doc = readMarkdown("invalid");
    Object.assign(doc.blocks[0].runs[0], { style });
    session.chats.A.push(doc);
    assert.equal(validateSession(session).ok, false);
  }
});

function checkCode(doc: Message, edited = "") {
  const inline = doc.blocks[0].runs[0];
  assert.equal(inline.kind, "text");
  assert.equal(inline.style?.code, true);
  assert.equal(inline.text, "item" + edited);
  assert.equal(doc.blocks[1].codeBlock, true);
  assert.deepEqual(doc.blocks[1].runs.map(r => r.kind === "text" && r.text), ["$x$\n  literal" + edited]);
}
function codeRoundTrip<T>(read: (value: T) => Message, save: (doc: Message) => T) {
  const doc = read(save(readMarkdown("`item`\n\n```js\n$x$\n  literal\n```")));
  checkCode(doc);
  for (const block of doc.blocks) {
    const run = block.runs[0];
    assert.equal(run.kind, "text");
    run.text += " edited";
  }
  const saved = save(doc);
  const reopened = read(saved);
  checkCode(reopened, " edited");
  assert.deepEqual(save(reopened), saved);
  return saved;
}
test("LibreOffice preserves both named code styles", () => checkCode(fixture("code")));
test("native code edits", () => { codeRoundTrip(readNative, native); });
test("DOCX code edits", () => { codeRoundTrip(docxToMessage, messageToDocx); });
test("Typst code edits", () => { codeRoundTrip(importTypst, exportTypst); });
test("Markdown code edits drop fence info", () => {
  assert.equal(codeRoundTrip(readMarkdown, markdown), "`item edited`\n\n```\n$x$\n  literal edited\n```");
});
test("Typst inline raw keeps dollar signs literal alongside prose", () => {
  const doc = importTypst("`raw $x$` and $x$");
  const [raw, , math] = doc.blocks[0].runs;
  assert.equal(raw.kind, "text");
  assert.equal(raw.style?.code, true);
  assert.equal(raw.text, "raw $x$");
  assert.equal(math.kind, "math");
});
