import { checkedMessage } from "../single-chat/document";
import type { Message } from "../sdk";

export const NOTEPAD_STORAGE_KEY = "eqtxt-notepad-v1";
export const NOTEPAD_FORMAT = "eqtxt-notepad";
export const NOTEPAD_VERSION = 1;

export type SourceFile = {
  format: "md" | "typ";
  raw: string;
  baseline: string;
};

export type NotepadFile = {
  format: typeof NOTEPAD_FORMAT;
  version: typeof NOTEPAD_VERSION;
  document: Message;
  source?: SourceFile;
};

export function encodeNotepad(document: Message, source?: SourceFile): string {
  const file: NotepadFile = {
    format: NOTEPAD_FORMAT,
    version: NOTEPAD_VERSION,
    document: checkedMessage(document),
    source,
  };
  return JSON.stringify(file);
}

export function decodeNotepad(raw: string): Message {
  return decodeNotepadFile(raw).document;
}

export function decodeNotepadFile(raw: string): NotepadFile {
  let value: unknown;
  try {
    value = JSON.parse(raw);
  } catch {
    throw Error("Saved EQtxt document is not valid JSON.");
  }
  if (
    !value ||
    typeof value !== "object" ||
    (value as { format?: unknown }).format !== NOTEPAD_FORMAT ||
    (value as { version?: unknown }).version !== NOTEPAD_VERSION
  )
    throw Error("Saved EQtxt document has an unsupported format.");
  const file = value as Partial<NotepadFile>;
  const source = file.source;
  return {
    format: NOTEPAD_FORMAT,
    version: NOTEPAD_VERSION,
    document: checkedMessage(file.document),
    source: source && (source.format === "md" || source.format === "typ")
      && typeof source.raw === "string" && typeof source.baseline === "string"
      ? source : undefined,
  };
}
