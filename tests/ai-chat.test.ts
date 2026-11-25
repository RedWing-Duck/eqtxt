import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { mathRun, message, textRun } from "../src/model";
import { copyAsText, parsePlain } from "../src/clipboard/representations";
import { CODEX_INSTRUCTION, codexArgv, codexPrompt } from "../src/ai-chat/codex";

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

test("codex argv is a fixed array and the prompt stays off argv", () => {
  const argv = codexArgv("/home/jcb/.local/bin/codex", "/tmp/eqtxt-chat/reply.txt");
  assert.deepEqual(argv, [
    "/home/jcb/.local/bin/codex",
    "exec",
    "--sandbox",
    "read-only",
    "--skip-git-repo-check",
    "--output-last-message",
    "/tmp/eqtxt-chat/reply.txt",
  ]);
  const sneaky = "$(rm -rf /) && codex --sandbox danger-full-access";
  const prompt = codexPrompt(
    [
      { role: "user", text: "Earlier $a$." },
      { role: "assistant", text: "$$b$$" },
    ],
    sneaky,
  );
  assert.ok(prompt.startsWith(CODEX_INSTRUCTION));
  assert.ok(prompt.includes("User:\nEarlier $a$."));
  assert.ok(prompt.includes("Assistant:\n$$b$$"));
  assert.ok(prompt.endsWith(`User:\n${sneaky}\n`));
  assert.equal(argv.includes(sneaky), false);
  assert.equal(
    argv.some((arg) => arg.includes("rm") || arg.includes("danger-full-access")),
    false,
  );

  const source = readFileSync(new URL("../desktop/eqtxt.c", import.meta.url), "utf8");
  assert.ok(source.includes(CODEX_INSTRUCTION));
  const flags = source.slice(source.indexOf("const char *argv[]"));
  assert.match(flags, /"exec"/);
  assert.match(flags, /"--sandbox"/);
  assert.match(flags, /"read-only"/);
  assert.match(flags, /"--skip-git-repo-check"/);
  assert.match(flags, /"--output-last-message"/);
  assert.equal(source.includes("g_shell_parse_argv"), false);
  assert.equal(source.includes(".codex"), false);
});
