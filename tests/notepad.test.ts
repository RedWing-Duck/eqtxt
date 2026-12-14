import { test } from "node:test";
import assert from "node:assert/strict";
import { mathRun, message, textRun } from "../src/sdk";
import { openBytes } from "../src/notepad/files";
import { documentFromOfficeResult, messageToDocx, requestOfficeFile } from "../src/notepad/office";
import { decodeNotepad, encodeNotepad } from "../src/notepad/store";
import { isParagraphPaste, spacesBesideMath } from "../src/single-chat/spacing";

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

test("notepad formatting survives a save and is omitted when absent", () => {
  const draft = message();
  draft.blocks[0].align = "center";
  draft.blocks[0].runs = [
    { ...textRun(), text: "Hello ", style: { bold: true, italic: true } },
    mathRun("x^2"),
    { ...textRun(), text: " there", style: { underline: true, strike: true } },
  ];
  const restored = decodeNotepad(encodeNotepad(draft));
  assert.equal(restored.blocks[0].align, "center");
  const [before, equation, after] = restored.blocks[0].runs;
  assert.equal(before.kind, "text");
  if (before.kind === "text")
    assert.deepEqual(before.style, { bold: true, italic: true });
  assert.equal(equation.kind, "math");
  assert.equal(after.kind, "text");
  if (after.kind === "text")
    assert.deepEqual(after.style, { underline: true, strike: true });

  const plain = message();
  plain.blocks[0].runs = [{ ...textRun(), text: "Plain" }];
  const round = decodeNotepad(encodeNotepad(plain));
  const run = round.blocks[0].runs[0];
  assert.equal(run.kind, "text");
  if (run.kind === "text") assert.equal(run.style, undefined);
  assert.equal(round.blocks[0].align, undefined);
});

test("a multi-word paste is its own paragraph and a single word stays inline", () => {
  const text = (value: string) => [{ runs: [{ kind: "text", text: value }] }];
  assert.equal(isParagraphPaste(text("The result is plain.")), true);
  assert.equal(isParagraphPaste(text("hello world")), true);
  assert.equal(isParagraphPaste(text("X")), false);
  assert.equal(isParagraphPaste(text("Q")), false);
  assert.equal(
    isParagraphPaste([
      { runs: [{ kind: "text", text: "End." }] },
      { runs: [{ kind: "text", text: "Next" }] },
    ]),
    true,
  );
});

test("an equation inserted against a word gains one space and does not double an existing space", () => {
  assert.deepEqual(spacesBesideMath("s", " "), { before: true, after: false });
  assert.deepEqual(spacesBesideMath(" ", "f"), { before: false, after: true });
  assert.deepEqual(spacesBesideMath("s", "f"), { before: true, after: true });
  assert.deepEqual(spacesBesideMath(" ", " "), { before: false, after: false });
  assert.deepEqual(spacesBesideMath("", ""), { before: false, after: false });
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

test("opening DOCX bytes imports a Word document", () => {
  const draft = message();
  draft.blocks[0].runs = [{ ...textRun(), text: "Word document" }];
  const bytes = messageToDocx(draft);
  const { document, source } = openBytes("example.DOCX", bytes);
  assert.deepEqual(
    document.blocks[0].runs.map(({ id: _id, ...run }) => run),
    draft.blocks[0].runs.map(({ id: _id, ...run }) => run),
  );
  assert.equal(source, undefined);
});

test("opening Markdown bytes imports headings and preserves the source", () => {
  const raw = "# Café\n";
  const { document, source } = openBytes("example.md", new TextEncoder().encode(raw));
  assert.equal(document.blocks[0].heading, 1);
  const run = document.blocks[0].runs[0];
  assert.equal(run.kind, "text");
  assert.equal(run.text, "Café");
  assert.equal(source?.format, "md");
  assert.equal(source?.raw, raw);
});

test("opening Typst bytes imports headings and preserves the source", () => {
  const raw = "= Café\n";
  const { document, source } = openBytes("example.typ", new TextEncoder().encode(raw));
  assert.equal(document.blocks[0].heading, 1);
  const run = document.blocks[0].runs[0];
  assert.equal(run.kind, "text");
  assert.equal(run.text, "Café");
  assert.equal(source?.format, "typ");
  assert.equal(source?.raw, raw);
});

test("opening bytes with an unknown extension reports the supported types", () => {
  assert.throws(() => openBytes("example.txt", new Uint8Array()), {
    message: "Choose a .docx, .md, or .typ file.",
  });
});

test("the native Open reply routes by basename and preserves text source", () => {
  const raw = "= Typst heading\n";
  const { document, source } = documentFromOfficeResult({
    ok: true, op: "open", name: "example.typ", data: btoa(raw),
  });
  assert.equal(document.blocks[0].heading, 1);
  assert.equal(source?.raw, raw);
});

test("the native Open reply without a basename still opens DOCX", () => {
  const draft = message();
  draft.blocks[0].runs = [{ ...textRun(), text: "Legacy Word document" }];
  const data = Buffer.from(messageToDocx(draft)).toString("base64");
  const { document } = documentFromOfficeResult({ ok: true, op: "open", data });
  assert.deepEqual(
    document.blocks[0].runs.map(({ id: _id, ...run }) => run),
    draft.blocks[0].runs.map(({ id: _id, ...run }) => run),
  );
});

test("overlapping Office open and save requests receive their own results in order", async (t) => {
  type Result = Awaited<ReturnType<typeof requestOfficeFile>>;
  const posts: string[] = [];
  const bridge = { postMessage: (payload: string) => posts.push(payload.split(":")[0]) };
  const fake = {
    webkit: { messageHandlers: { eqtxt: bridge } },
    eqtxtOfficeResult: undefined as undefined | ((result: Result) => void),
  };
  const previous = Object.getOwnPropertyDescriptor(globalThis, "window");
  Object.defineProperty(globalThis, "window", { configurable: true, value: fake });
  t.after(() => {
    if (previous) Object.defineProperty(globalThis, "window", previous);
    else Reflect.deleteProperty(globalThis, "window");
  });

  const opening = requestOfficeFile("open");
  const saving = requestOfficeFile("save", message());
  await Promise.resolve();
  assert.deepEqual(posts, ["open"]);
  const opened = { ok: true, op: "open", name: "first.docx" } as const;
  fake.eqtxtOfficeResult!(opened);
  assert.equal(await opening, opened);
  await Promise.resolve();
  assert.deepEqual(posts, ["open", "save"]);
  const saved = { ok: true, op: "save", name: "second.docx" } as const;
  fake.eqtxtOfficeResult!(saved);
  assert.equal(await saving, saved);
  assert.equal(fake.eqtxtOfficeResult, undefined);

  const cancelled = requestOfficeFile("open");
  const failed = requestOfficeFile("save", message());
  await Promise.resolve();
  fake.eqtxtOfficeResult!({ ok: false, op: "open" });
  await assert.rejects(cancelled, /cancelled/);
  fake.eqtxtOfficeResult!({ ok: false, op: "save", error: "disk full" });
  await assert.rejects(failed, /disk full/);
  assert.equal(fake.eqtxtOfficeResult, undefined);
});
