import type { TextStyle, Run } from "./types";

/** Drop empty flags so an unformatted run stays a plain text run. */
export function cleanStyle(style: TextStyle | undefined): TextStyle | undefined {
  if (!style) return;
  const out: TextStyle = {};
  if (style.bold) out.bold = true;
  if (style.italic) out.italic = true;
  if (style.underline) out.underline = true;
  if (style.strike) out.strike = true;
  return Object.keys(out).length ? out : undefined;
}

export function sameStyle(a?: TextStyle, b?: TextStyle) {
  return JSON.stringify(cleanStyle(a) ?? null) === JSON.stringify(cleanStyle(b) ?? null);
}

export function mergedRuns(runs: Run[], omitUnderline = false): Run[] {
  const result: Run[] = [];
  for (const run of runs) {
    if (run.kind === "math") {
      result.push(run);
      continue;
    }
    if (!run.text) continue;
    const style = cleanStyle(omitUnderline ? { ...run.style, underline: false } : run.style);
    const last = result.at(-1);
    if (last?.kind === "text" && sameStyle(last.style, style)) last.text += run.text;
    else {
      const copy = { ...run };
      if (style) copy.style = style;
      else delete copy.style;
      result.push(copy);
    }
  }
  return result;
}
