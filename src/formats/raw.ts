import type { Run } from "../model";

function delimiter(text: string, minimum: number) {
  let length = minimum;
  for (const match of text.matchAll(/`+/g)) length = Math.max(length, match[0].length + 1);
  return "`".repeat(length);
}

export function fence(runs: Run[]) {
  const text = runs.map(run => run.kind === "text" ? run.text : run.source).join("");
  const ticks = delimiter(text, 3);
  return ticks + "\n" + text + "\n" + ticks;
}

export function codeSpan(text: string, typst = false) {
  const ticks = delimiter(text, typst && text.includes("`") ? 3 : 1);
  const pad = /^`|`$/.test(text) || (!typst && /^ .* $/.test(text) && text.trim());
  return ticks + (pad ? " " + text + " " : text) + ticks;
}
