/** Reimport the artifact saved by actual LibreOffice; no DOM or Office runtime needed. */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { decodeDocx } from "../src/documents";
const session = decodeDocx(
  new Uint8Array(
    readFileSync("docs/evidence/stage3-9/libreoffice-edited.docx"),
  ),
);
const runs = session.chats.A.flatMap((m) =>
  m.blocks.flatMap((b) => b.runs),
).filter((r) => r.kind === "math");
assert.equal(runs.length, 1);
assert.equal(runs[0].source, String.raw`\frac{3}{4}`);
console.log(
  JSON.stringify(
    {
      result: "VERIFIED",
      producer: "LibreOffice 25.2.3.2, from labeled synthetic ancestry",
      word: "NOT YET VERIFIED",
      session,
    },
    null,
    2,
  ),
);
