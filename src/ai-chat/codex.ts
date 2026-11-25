/** Kept in lockstep with the argv and instruction in desktop/eqtxt.c. */
export const CODEX_INSTRUCTION =
  "You are a concise math chat assistant. Write all math as LaTeX in $...$ or $$...$$. Do not run commands or edit files.";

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
