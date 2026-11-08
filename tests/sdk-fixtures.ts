import {
  emptySession,
  message,
  textRun,
  mathRun,
  type Session,
} from "../src/sdk";
import { corpus } from "./fixtures";
export function sdkFixture(): Session {
  const s = emptySession();
  const m = message();
  m.blocks[0].runs = [
    { ...textRun(), text: "The error is " },
    ...corpus
      .concat([String.raw`\alpha+\beta`, String.raw`x_i^{n+1}`])
      .map((source, i) => ({
        ...mathRun(source),
        mode: i % 2 ? ("display" as const) : ("inline" as const),
      })),
    { ...textRun(), text: " at this parameter." },
  ];
  s.chats.A = [m];
  s.chats.B = [message()];
  return s;
}
