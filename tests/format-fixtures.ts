import { emptySession, message, mathRun, textRun } from "../src/sdk";
import { corpus } from "./fixtures";
export const formatCorpus = [
  ...corpus,
  String.raw`\alpha+\beta`,
  String.raw`x_i^{n+1}`,
  String.raw`\sum_{i=1}^n i^2`,
  String.raw`\sin(x)+\cos(\theta)`,
];
export const formatFixture = () => {
  const s = emptySession();
  const m = message();
  m.blocks[0].runs = [
    { ...textRun(), text: "Before " },
    ...formatCorpus.map((source, i) => ({
      ...mathRun(source),
      mode: i % 2 ? ("display" as const) : ("inline" as const),
    })),
    { ...textRun(), text: " after." },
  ];
  s.chats.A = [m];
  return s;
};
