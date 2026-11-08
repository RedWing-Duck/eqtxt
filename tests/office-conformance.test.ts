import { test } from "node:test";
import assert from "node:assert/strict";
import { emptySession, message, mathRun, runConformance } from "../src/sdk";
import { ommlAdapter } from "../src/documents";
import { latexAdapter, createRecognitionRegistry } from "../src/recognition";
for (const a of [ommlAdapter, latexAdapter])
  test(`${a.id}: public adapter conformance with explicit fragment import sample`, () => {
    const s = emptySession(),
      m = message();
    m.blocks[0].runs = [mathRun(String.raw`\frac{1}{2}`)];
    s.chats.A = [m];
    const out = createRecognitionRegistry().export(
      a.id,
      "math",
      a.id,
      m.blocks[0].runs[0],
    );
    assert.ok(out.ok, JSON.stringify(out));
    const result = runConformance(a, {
      document: s,
      importSamples: { [a.id]: out.value },
      roundTrip: "validate-only",
    });
    assert.ok(result.passed, JSON.stringify(result));
  });
