/** Archived. The live desktop program no longer launches Codex.
 * These helpers are the argv and instruction the old window used.
 */
export const CODEX_INSTRUCTION =
  "You are a concise math chat assistant. The user may write plain LaTeX. Reply in plain prose with LaTeX math in $...$ or $$...$$ only. Do not use Markdown headings, bold, bullets, code fences, or tables. The app renders the LaTeX. Do not run commands or edit files.";

export type ChatTurn = { role: "user" | "assistant"; text: string };

/** Codex CLI arguments. The prompt is never placed here; it is written to stdin. */
export function codexArgv(bin: string, outputFile: string): string[] {
  return [
    bin,
    "exec",
    "--sandbox",
    "read-only",
    "--skip-git-repo-check",
    "--output-last-message",
    outputFile,
  ];
}

/** Last few turns, then the new user message. The instruction is always first. */
export function codexPrompt(history: readonly ChatTurn[], user: string): string {
  const recent = history.slice(-6);
  const lines = [CODEX_INSTRUCTION, ""];
  for (const turn of recent) {
    lines.push(turn.role === "user" ? "User:" : "Assistant:", turn.text, "");
  }
  lines.push("User:", user, "");
  return lines.join("\n");
}
