/** Visual text formatting. It is not mathematical structure. */
export type TextStyle = {
  code?: boolean;
  bold?: boolean;
  italic?: boolean;
  underline?: boolean;
  strike?: boolean;
  fontFamily?: string;
  fontSizePt?: number;
  color?: string;
  highlight?: string;
  href?: string;
};
export type TextRun = {
  id: string;
  kind: "text";
  text: string;
  style?: TextStyle;
};
export type MathRun = {
  id: string;
  kind: "math";
  source: string;
  format: "latex";
  mode: "inline" | "display";
  metadata: { origin: string; originalSource: string; edited: boolean };
  alternates?: AlternateRepresentation[];
};
export type Run = TextRun | MathRun;
export type Block = {
  id: string;
  kind: "paragraph";
  runs: Run[];
  list?: { kind: "bullet" | "number"; level: number };
  codeBlock?: boolean;
  heading?: number;
  align?: "left" | "center" | "right";
};
export type Message = { id: string; blocks: Block[] };
export type Session = {
  format: "mathbridge";
  version: 1;
  chats: { A: Message[]; B: Message[] };
};

/** Opaque, non-executable source alongside the authoritative original LaTeX. */
export type AlternateRepresentation = {
  format: string;
  source: string;
  metadata?: { origin: string };
};
export type Content = Session | Message | MathRun;
export type ContentKind = "session" | "message" | "math";
export const SCHEMA_VERSION = 1 as const;
