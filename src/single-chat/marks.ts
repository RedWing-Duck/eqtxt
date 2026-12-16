import type { TextStyle } from "../model";

export type { TextStyle };

import { highlights, cleanStyle, safeHref } from "../model/styles";
export { cleanStyle, sameStyle } from "../model/styles";

/** Marks contributed by one element, added to the marks inherited from its parent. */
export function styleFromElement(node: HTMLElement, base: TextStyle = {}): TextStyle {
  const next: TextStyle = { ...base };
  const href = safeHref(node.dataset.href);
  if (href) next.href = href;
  const { fontFamily, fontSizePt, color, highlight } = node.dataset;
  if (fontFamily) next.fontFamily = fontFamily;
  if (fontSizePt) next.fontSizePt = Number(fontSizePt);
  if (color) next.color = color;
  if (highlight) next.highlight = highlight;
  if (node.dataset.code) next.code = true;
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
  // Inert spans let the browser place a caret without a navigation target.
  if (marks?.href) {
    node.dataset.href = marks.href;
    node.setAttribute("role", "link");
    node.style.color = "#155bb0";
    node.style.borderBottom = "1px solid currentColor";
  }
  if (marks?.fontFamily) node.style.fontFamily = node.dataset.fontFamily = marks.fontFamily;
  if (marks?.code) {
    node.dataset.code = "true";
    node.style.fontFamily = "Consolas, monospace";
  }
  if (marks?.fontSizePt) {
    node.dataset.fontSizePt = String(marks.fontSizePt);
    node.style.fontSize = marks.fontSizePt + "pt";
  }
  if (marks?.color) node.style.color = "#" + (node.dataset.color = marks.color);
  if (marks?.highlight) node.style.backgroundColor = "#" + highlights[node.dataset.highlight = marks.highlight];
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
