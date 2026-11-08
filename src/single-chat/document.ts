import { message, transfer, validateContent, type Message } from "../sdk";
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
/** Sent snapshots are detached and recursively frozen; readers receive detached copies. */
export class Conversation {
  private readonly sent: Message[] = [];
  get messages(): Message[] {
    return structuredClone(this.sent);
  }
  submit(input: unknown): Message {
    const valid = checkedMessage(input);
    if (!hasContent(valid))
      throw Error("Write a message or insert an equation first.");
    const snapshot = transfer(valid);
    const freeze = (o: object) => {
      Object.values(o).forEach((v) => {
        if (v && typeof v === "object") freeze(v);
      });
      Object.freeze(o);
    };
    freeze(snapshot);
    this.sent.push(snapshot);
    return structuredClone(snapshot);
  }
}
export const blankMessage = message;
