import { validateContent, type Message } from "../sdk";
export function hasContent(m: Message): boolean {
  return m.blocks.some((b) =>
    b.runs.some((r) =>
      r.kind === "math" ? !!r.source.trim() : !!r.text.trim(),
    ),
  );
}
export function checkedMessage(input: unknown): Message {
  const result = validateContent(input, "message");
  if (!result.ok)
    throw Error(result.errors.map((e) => `${e.path}: ${e.message}`).join("; "));
  return result.value as Message;
}
