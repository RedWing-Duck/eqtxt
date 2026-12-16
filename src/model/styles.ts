import type { TextStyle, Run } from "./types";

export const highlights: Record<string, string> = {
  yellow: "FFFF00", green: "00FF00", cyan: "00FFFF", magenta: "FF00FF",
  blue: "0000FF", red: "FF0000", darkBlue: "000080", darkCyan: "008080",
  darkGreen: "008000", darkMagenta: "800080", darkRed: "800000", darkYellow: "808000",
  darkGray: "808080", lightGray: "C0C0C0", black: "000000", white: "FFFFFF",
};
export function highlightName(hex?: string) {
  return Object.keys(highlights).find(name => highlights[name] === hex?.toUpperCase());
}

export function safeHref(value: unknown): string | undefined {
  if (typeof value === "string" && /^(?:https?|mailto):/i.test(value) &&
      !/[\u0000-\u001f\u007f]/.test(value)) return value;
}

/** Drop empty flags so an unformatted run stays a plain text run. */
export function cleanStyle(style: TextStyle | undefined): TextStyle | undefined {
  if (!style) return;
  const out: TextStyle = {};
  if (style.code) out.code = true;
  if (style.bold) out.bold = true;
  if (style.italic) out.italic = true;
  if (style.underline) out.underline = true;
  if (style.strike) out.strike = true;
  if (style.fontFamily) out.fontFamily = style.fontFamily;
  if (style.fontSizePt) out.fontSizePt = style.fontSizePt;
  if (style.color) out.color = style.color;
  if (style.highlight) out.highlight = style.highlight;
  const href = safeHref(style.href);
  if (href) out.href = href;
  return Object.keys(out).length ? out : undefined;
}

export function sameStyle(a?: TextStyle, b?: TextStyle) {
  return JSON.stringify(cleanStyle(a) ?? null) === JSON.stringify(cleanStyle(b) ?? null);
}

export function mergedRuns(runs: Run[], markdown = false): Run[] {
  const result: Run[] = [];
  for (const run of runs) {
    if (run.kind === "math") {
      result.push(run);
      continue;
    }
    if (!run.text) continue;
    const style = cleanStyle(markdown ? { ...run.style, underline: false, fontFamily: undefined, fontSizePt: undefined, color: undefined, highlight: undefined } : run.style);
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
