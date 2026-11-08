import { test } from "node:test";
import assert from "node:assert/strict";
import { mathRun, message, textRun } from "../src/sdk";
import { decodeNotepad, encodeNotepad } from "../src/notepad/store";

test("notepad document keeps prose around an inline equation", () => {
  const draft = message();
  const math = mathRun(String.raw`\frac{5}{6}`);
  draft.blocks[0].runs = [
    { ...textRun(), text: "The result is " },
    math,
    { ...textRun(), text: " for this example." },
  ];
  const restored = decodeNotepad(encodeNotepad(draft));
  assert.deepEqual(
    restored.blocks[0].runs.map((run) =>
      run.kind === "math" ? run.source : run.text,
    ),
    ["The result is ", String.raw`\frac{5}{6}`, " for this example."],
  );
  const equation = restored.blocks[0].runs[1];
  assert.equal(equation.kind, "math");
  if (equation.kind === "math") assert.equal(equation.mode, "inline");
});

test("a damaged notepad document is rejected instead of partially applied", () => {
  assert.throws(() => decodeNotepad("{"), /JSON/);
  assert.throws(
    () => decodeNotepad(JSON.stringify({ format: "eqtxt-notepad", version: 2, document: {} })),
    /unsupported format/,
  );
  assert.throws(
    () =>
      decodeNotepad(
        JSON.stringify({ format: "eqtxt-notepad", version: 1, document: { blocks: [] } }),
      ),
    /blocks/,
  );
});
