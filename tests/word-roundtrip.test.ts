import assert from "node:assert/strict";
import { test } from "node:test";
import { message, type Message } from "../src/sdk";
import { docxToMessage, messageToDocx } from "../src/notepad/office";
import { readZip, writeZip } from "../src/documents/zip";

// Synthetic package with independent Word body markup and no source sidecar.
function openBody(body: string) {
  const parts = Object.fromEntries([...readZip(messageToDocx(message()))]
    .map(([key, value]) => [key, new TextDecoder().decode(value)]));
  parts["word/document.xml"] = parts["word/document.xml"]
    .replace(/<w:body>.*<\/w:body>/s, `<w:body>${body}</w:body>`);
  return docxToMessage(writeZip(parts));
}

function snapshot(doc: Message) {
  return doc.blocks.map(b => b.runs.map(r => r.kind === "math" ? [r.mode, r.source] : r.text));
}

function roundTrip(doc: Message) {
  const saved = messageToDocx(doc);
  const reopened = docxToMessage(saved);
  assert.deepEqual(snapshot(reopened), snapshot(doc));
  assert.deepEqual(messageToDocx(reopened), saved);
  return new TextDecoder().decode(readZip(saved).get("word/document.xml"));
}

const math = (x: string) => `<m:r><m:t>${x}</m:t></m:r>`;
const equation = (body: string) => `<m:oMath>${body}</m:oMath>`;
const accent = (mark: string) =>
  `<m:acc><m:accPr><m:chr m:val="${mark}"/></m:accPr><m:e>${math("x")}</m:e></m:acc>`;

test("DOCX accents", () => {
  for (const [mark, name] of Object.entries({
    "̂": "hat", "̅": "bar", "̇": "dot", "̈": "ddot", "̃": "tilde",
    "⃗": "vec", "̌": "check", "́": "acute", "̀": "grave", "̆": "breve",
  })) {
    const doc = openBody(`<w:p>${equation(accent(mark))}</w:p>`);
    const [run] = doc.blocks[0].runs;
    assert.equal(run.kind, "math");
    assert.equal(run.source, `\\${name}{x}`);
    run.source = `\\${name}{y}`;
    assert.ok(roundTrip(doc).includes(`<m:acc><m:accPr><m:chr m:val="${mark}"`));
  }
});

test("DOCX unsupported math remains literal", () => {
  for (const body of [accent("★"), `<m:box><m:e>${math("x")}</m:e></m:box>`]) {
    const doc = openBody(`<w:p>${equation(body)}</w:p>`);
    const [run] = doc.blocks[0].runs;
    assert.equal(run.kind, "text");
    assert.match(run.text, /^\[unsupported Office Math: .*<m:t>x<\/m:t>/);
    run.text += " edited";
    roundTrip(doc);
  }
});
