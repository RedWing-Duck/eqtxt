import assert from "node:assert/strict";
import { test } from "node:test";
import { exportTypst, importTypst } from "../src/formats/typst";
import { exportMarkdownDocument, importMarkdownDocument } from "../src/formats/markdown";
import { textRun, type TextStyle } from "../src/model";

for (const [name, read, write, source] of [
  ["Markdown", importMarkdownDocument, exportMarkdownDocument, "**a** *b* ~~c~~ ***d***"],
  ["Typst", importTypst, exportTypst, "*a* _b_ #strike[c] *_d_* #underline[e]"],
] as const) {
  test(name + " marks survive editing, escaping and a second save", () => {
    const doc = read(source);
    const runs = doc.blocks[0].runs;
    const styles: TextStyle[] = [{ bold: true }, { italic: true }, { strike: true }, { bold: true, italic: true }];
    if (name === "Typst") styles.push({ underline: true });
    assert.deepEqual(runs.flatMap(r => r.kind === "text" && r.style ? [r.style] : []), styles);
    runs.splice(1, 0, { ...textRun(), text: "*_z", style: { bold: true } });
    runs.push({ ...textRun(), text: " end", style: { underline: true } });
    const saved = write(doc);
    assert.ok(saved.startsWith(name === "Markdown" ? "**a\\*\\_z**" : "*a\\*\\_z*"));
    const reopened = read(saved);
    const marked = reopened.blocks[0].runs.flatMap(r => r.kind === "text" && r.style ? [r] : []);
    assert.deepEqual(marked.map(r => r.style), styles);
    assert.equal(marked[0].text, "a*_z");
    assert.equal(write(reopened), saved);
  });
}
