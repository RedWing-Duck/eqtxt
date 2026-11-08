export * from "./types";
export * from "./validation";
import type { TextRun, MathRun, Message, Session } from "./types";
export const id = () => crypto.randomUUID();
export const textRun = (): TextRun => ({ id: id(), kind: "text", text: "" });
export const mathRun = (source: string): MathRun => ({
  id: id(),
  kind: "math",
  source,
  format: "latex",
  mode: "inline",
  metadata: { origin: "local", originalSource: source, edited: false },
});
export const message = (): Message => ({
  id: id(),
  blocks: [{ id: id(), kind: "paragraph", runs: [textRun()] }],
});
export const emptySession = (): Session => ({
  format: "mathbridge",
  version: 1,
  chats: { A: [], B: [] },
});
export function transfer(m: Message): Message {
  const copy = structuredClone(m);
  copy.id = id();
  for (const b of copy.blocks) {
    b.id = id();
    for (const r of b.runs) r.id = id();
  }
  return copy;
}
