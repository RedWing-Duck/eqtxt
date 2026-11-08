import assert from "node:assert/strict";
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { docxAdapter, decodeDocx, inspectDocx } from "../src/documents";
import { exportBinary, importBinary } from "../src/sdk";
const input = new Uint8Array(
  readFileSync("tests/fixtures/stage3-9/synthetic-corpus.docx"),
);
const first = importBinary(docxAdapter, input);
assert.ok(first.ok, JSON.stringify(first));
const maths = (s: typeof first.value) =>
  [...s.chats.A, ...s.chats.B]
    .flatMap((m) => m.blocks.flatMap((b) => b.runs))
    .filter((r) => r.kind === "math");
assert.equal(maths(first.value).length, 12);
const encoded = exportBinary(docxAdapter, first.value, "session");
assert.ok(encoded.ok, JSON.stringify(encoded));
const second = decodeDocx(encoded.value);
assert.equal(maths(second).length, 12);
const root = process.env.MATHBRIDGE_EVIDENCE_DIR ?? "test-results/evidence";
mkdirSync(root, { recursive: true });
writeFileSync(`${root}/corpus-export.docx`, encoded.value);
writeFileSync(
  `${root}/fraction-export.docx`,
  (
    exportBinary(
      docxAdapter,
      decodeDocx(
        new Uint8Array(
          readFileSync("tests/fixtures/stage3-9/synthetic-fraction.docx"),
        ),
      ),
      "session",
    ) as { ok: true; value: Uint8Array }
  ).value,
);
console.log(
  JSON.stringify(
    {
      result: "VERIFIED",
      fixture: "synthetic: Python stdlib ZIP + hand-authored OMML",
      equations: 12,
      parts: [...inspectDocx(encoded.value).parts.keys()],
      sources: maths(first.value).map((r) => r.source),
      recovered: maths(second).map((r) => r.source),
      wordEditability: "NOT YET VERIFIED",
    },
    null,
    2,
  ),
);
