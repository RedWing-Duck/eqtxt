import type { TextStyle } from "../model";

export type { TextStyle };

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

/** Marks contributed by one element, added to the marks inherited from its parent. */
export function styleFromElement(node: HTMLElement, base: TextStyle = {}): TextStyle {
  const next: TextStyle = { ...base };
  const tag = node.tagName;
  if (tag === "B" || tag === "STRONG") next.bold = true;
  if (tag === "I" || tag === "EM") next.italic = true;
  if (tag === "U") next.underline = true;
  if (tag === "S" || tag === "STRIKE" || tag === "DEL") next.strike = true;
  const weight = node.style.fontWeight;
  if (weight === "bold" || weight === "bolder" || Number(weight) >= 600) next.bold = true;
  if (node.style.fontStyle === "italic" || node.style.fontStyle === "oblique")
    next.italic = true;
  const deco = `${node.style.textDecorationLine} ${node.style.textDecoration}`;
  if (/\bunderline\b/.test(deco)) next.underline = true;
  if (/line-through/.test(deco)) next.strike = true;
  return next;
}

export function paintStyle(node: HTMLElement, style: TextStyle | undefined) {
  const marks = cleanStyle(style);
  node.style.fontWeight = marks?.bold ? "700" : "400";
  node.style.fontStyle = marks?.italic ? "italic" : "normal";
  const decoration = [
    marks?.underline ? "underline" : "",
    marks?.strike ? "line-through" : "",
  ]
    .filter(Boolean)
    .join(" ");
  node.style.textDecoration = decoration || "none";
}
