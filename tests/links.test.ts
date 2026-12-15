import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { eqtxt } from "../src/adapters";
import { emptySession, type Message } from "../src/model";
import { exportMarkdownDocument as markdown, importMarkdownDocument as readMarkdown } from "../src/formats/markdown";
import { exportTypst, importTypst } from "../src/formats/typst";
import { docxToMessage, messageToDocx } from "../src/notepad/office";
import { readZip, writeZip } from "../src/documents/zip";

const fixture = readFileSync(new URL("./fixtures/stage2a/links.docx", import.meta.url));
const href = "https://example.org/a b)?a=1&b=2";
const email = "mailto:test@example.org";

function snapshot(doc: Message) {
  return doc.blocks[0].runs.map(run => {
    assert.equal(run.kind, "text");
    return [run.text, run.style];
  });
}

function native(doc: Message) {
  const session = emptySession();
  session.chats.A.push(doc);
  return eqtxt.export(session).value;
}

function readNative(source: string) {
  return eqtxt.import!(source).value.chats.A[0];
}

function roundTrip<T>(read: (source: T) => Message, save: (doc: Message) => T) {
  const doc = read(save(readMarkdown("## [**One**](<" + href + ">)[Two](" + email + ")")));
  const first = doc.blocks[0].runs[0];
  assert.equal(first.kind, "text");
  first.text += " edited";
  const saved = save(doc);
  const reopened = read(saved);
  assert.deepEqual(snapshot(reopened), [
    ["One edited", { bold: true, href }], ["Two", { href: email }],
  ]);
  assert.deepEqual(save(reopened), saved);
  return saved;
}

test("Markdown linked labels and angle destinations survive edits", () => {
  assert.match(roundTrip(readMarkdown, markdown), /\(<https:\/\/example.org\/a b\)/);
});
test("Typst linked labels survive edits", () => {
  assert.ok(roundTrip(importTypst, exportTypst).includes('#link("' + href + '")[*One edited*]'));
});
test("native JSON links survive edits", () => { roundTrip(readNative, native); });
test("DOCX links coexist with heading styles and survive edits", () => {
  roundTrip(docxToMessage, messageToDocx);
});
test("LibreOffice HTML anchors import as distinct adjacent links", () => {
  assert.deepEqual(snapshot(docxToMessage(fixture)), [
    ["One", { href: "https://example.org/one" }], ["Two", { href: email }],
  ]);
});
test("unsafe link schemes leave the label in every format", () => {
  const bad = "javascript:alert(1)";
  const parts = Object.fromEntries([...readZip(fixture)].map(([name, bytes]) =>
    [name, new TextDecoder().decode(bytes).replace("https://example.org/one", bad)]));
  for (const doc of [
    readMarkdown("[One](" + bad + ")"),
    importTypst('#link("' + bad + '")[One]'),
    readNative(native(readMarkdown("[One](http://example.org)")).replace("http://example.org", bad)),
    docxToMessage(writeZip(parts)),
  ]) assert.deepEqual(snapshot(doc)[0], ["One", undefined]);
});

test("the DOCX hyperlink exception does not permit external images", () => {
  const parts = Object.fromEntries([...readZip(fixture)].map(([name, bytes]) =>
    [name, new TextDecoder().decode(bytes).replace("/relationships/hyperlink", "/relationships/image")]));
  assert.throws(() => docxToMessage(writeZip(parts)), /External non-link relationships/);
});
