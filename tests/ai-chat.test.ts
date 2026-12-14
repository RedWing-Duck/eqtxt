import { createSubmission } from "../src/chat-page/submit";
import { test } from "node:test";
import assert from "node:assert/strict";
import { mathRun, message, textRun } from "../src/model";
import { copyAsText, parsePlain } from "../src/clipboard/representations";
import { stripLightMarkdown } from "../src/ai-chat/markdown";

test("a sent equation serializes as dollar LaTeX", () => {
  const note = message();
  const lead = textRun();
  lead.text = "See ";
  const inline = mathRun("E=mc^2");
  const display = mathRun(String.raw`\int_0^1 x^2\,dx`);
  display.mode = "display";
  note.blocks = [
    { id: "p1", kind: "paragraph", runs: [lead, inline] },
    { id: "p2", kind: "paragraph", runs: [display] },
  ];
  assert.equal(
    copyAsText(note, "dollars"),
    ["See $E=mc^2$", "$$", String.raw`\int_0^1 x^2\,dx`, "$$"].join("\n"),
  );
});

test("an assistant reply becomes inline and display math", () => {
  const reply = ["The energy is $E=mc^2$.", "$$", String.raw`\int_0^1 x^2\,dx = \frac{1}{3}`, "$$", "Done."].join(
    "\n",
  );
  const parsed = parsePlain(reply).message.blocks.map((block) =>
    block.runs.map((run) => (run.kind === "text" ? run.text : `${run.mode}:${run.source}`)),
  );
  assert.deepEqual(parsed, [
    ["The energy is ", "inline:E=mc^2", "."],
    [String.raw`display:\int_0^1 x^2\,dx = \frac{1}{3}`],
    ["Done."],
  ]);
});

test("light Markdown around LaTeX is removed before the reply is rendered", () => {
  const raw = [
    "# Work",
    "**The energy** is $E=mc^2$.",
    "```",
    "ignore",
    "```",
    "$$",
    String.raw`\int_0^1 x^2\,dx`,
    "$$",
    "- Done with `notes` and __extra__.",
    "| a | b |",
    "| --- | --- |",
  ].join("\n");
  const cleaned = stripLightMarkdown(raw);
  assert.equal(cleaned.includes("**"), false);
  assert.equal(cleaned.includes("`"), false);
  assert.equal(cleaned.includes("#"), false);
  assert.equal(cleaned.includes("|"), false);
  assert.equal(cleaned.includes("$E=mc^2$"), true);
  assert.equal(cleaned.includes("$$"), true);
  const parsed = parsePlain(cleaned).message.blocks.map((block) =>
    block.runs.map((run) => (run.kind === "text" ? run.text : `${run.mode}:${run.source}`)),
  );
  assert.deepEqual(parsed[0], ["Work"]);
  assert.deepEqual(parsed[1], ["The energy is ", "inline:E=mc^2", "."]);
  assert.equal(
    parsed.some((block) => block.some((run) => run.startsWith("display:") && run.includes("int_0^1"))),
    true,
  );
});

const welcomeLines = [
  "$$",
  "\\boxed{",
  "\\displaystyle",
  "\\lim_{\\mathrm{FUTURE} \\to \\infty}",
  "\\frac{",
  "\\displaystyle \\int_{\\mathrm{WELCOME}}^{\\mathrm{TO}}",
  "\\sqrt{\\frac{x^2 + \\mathrm{THE}}{x + 1}} \\, dx",
  "}{",
  "\\displaystyle \\sum_{n=1}^{\\infty} \\frac{1}{n^2}",
  "}",
  "}",
  "$$",
];

test("the welcome formula stays one boxed display equation", () => {
  const versions = [
    welcomeLines.join("\n"),
    welcomeLines.join("\n\n"),
    String.raw`$$\boxed{\displaystyle\lim_{\mathrm{FUTURE}\to\infty}\frac{\displaystyle\int_{\mathrm{WELCOME}}^{\mathrm{TO}}\sqrt{\frac{x^2+\mathrm{THE}}{x+1}}\,dx}{\displaystyle\sum_{n=1}^{\infty}\frac{1}{n^2}}}$$`,
  ];
  for (const source of versions) {
    const blocks = parsePlain(source).message.blocks;
    const runs = blocks.flatMap((block) => block.runs);
    assert.equal(runs.length, 1);
    const run = runs[0];
    assert.equal(run.kind, "math");
    if (run.kind !== "math") continue;
    assert.equal(run.mode, "display");
    assert.match(run.source, /\\boxed\{/);
    assert.match(run.source, /\\mathrm\{FUTURE\}/);
    assert.match(run.source, /\\mathrm\{WELCOME\}/);
    assert.match(run.source, /\\mathrm\{TO\}/);
    assert.match(run.source, /\\mathrm\{THE\}/);
    assert.match(run.source, /\\sqrt\{/);
    assert.match(run.source, /\\sum_/);
    assert.equal(run.source.includes("\\rm "), false);
  }
});

test("chat accepts a second submission after the model rejects", async () => {
  const composer = {
    document: parsePlain("first").message,
    clear() { this.document = message(); },
  };
  const users: string[] = [];
  const replies: string[] = [];
  const states: boolean[] = [];
  let calls = 0;
  const submit = createSubmission(
    composer,
    async () => {
      if (++calls === 1) throw Error("offline");
      return "success";
    },
    doc => users.push(copyAsText(doc, "dollars")),
    text => replies.push(text),
    busy => states.push(busy),
  );
  await submit();
  composer.document = parsePlain("second").message;
  await submit();
  assert.deepEqual(users, ["first", "second"]);
  assert.deepEqual(states, [true, false, true, false]);
  assert.deepEqual(replies, ["Could not reach the model. Please try again.", "success"]);
});
