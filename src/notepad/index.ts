import "../single-chat/style.css";
import "./style.css";
import { MathfieldElement } from "mathlive";
import { Composer } from "../single-chat/composer";
import { hasContent } from "../single-chat/document";
import {
  NOTEPAD_STORAGE_KEY,
  decodeNotepad,
  encodeNotepad,
} from "./store";

MathfieldElement.fontsDirectory = new URL("./fonts/", window.location.href).href;
MathfieldElement.soundsDirectory = null;

document.title = "EQtxt";
const root = document.querySelector<HTMLDivElement>("#app")!;
root.className = "chat-shell notepad-shell";

function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  className: string,
  text?: string,
) {
  const node = document.createElement(tag);
  node.className = className;
  if (text) node.textContent = text;
  return node;
}
function button(text: string, className: string, action: () => void) {
  const control = el("button", className, text);
  control.type = "button";
  control.onclick = action;
  return control;
}

const header = el("header", "chat-header");
header.append(
  el("span", "brand", "EQtxt"),
  el("span", "local-badge", "Local document"),
);
const frame = el("main", "notepad-frame");
const card = el("div", "composer-card");
const input = el("div", "composer");
input.id = "composer";
input.dataset.placeholder = "Write…";
const tools = el("div", "notepad-ribbon");
tools.setAttribute("aria-label", "Formatting");
const templates = el("select", "template-select");
templates.setAttribute("aria-label", "Equation structure");
for (const [label, value] of [
  ["Fraction", String.raw`\frac{1}{2}`],
  ["Powers", "x^2+y^2"],
  ["Subscript", "x_i"],
  ["Nested fraction", String.raw`\frac{1}{1+\frac{x}{2}}`],
  ["Integral", String.raw`\int_0^1 x^2\,dx`],
  ["Matrix", String.raw`\begin{bmatrix}1&2\\3&4\end{bmatrix}`],
] as const) {
  const option = el("option", "", label);
  option.value = value;
  templates.append(option);
}
const mode = el("select", "mode-select");
mode.setAttribute("aria-label", "Equation placement");
for (const [value, label] of [
  ["inline", "Inline"],
  ["display", "Display"],
] as const) {
  const option = el("option", "", label);
  option.value = value;
  mode.append(option);
}
const insert = button("Insert", "insert-equation", () =>
  composer.equation(templates.value, mode.value as "inline" | "display"),
);
insert.title = "Insert equation";
insert.setAttribute("aria-label", "Insert equation");
const prose = button("Text →", "text-control", () => composer.continueText());
prose.title = "Continue writing after an equation (or press Escape in it)";
const before = button("← Text", "text-control", () => composer.textBefore());
before.title = "Write ordinary text before the equation";
const mathTools = button("Math tools", "touch-math-tools", () =>
  composer.openMathTools(),
);
mathTools.title = "Select an equation, then open its mathematical tools";
mathTools.disabled = true;

function command(
  label: string,
  title: string,
  action: () => void,
  className = "",
) {
  const control = button(label, `ribbon-command ${className}`.trim(), action);
  control.title = title;
  control.setAttribute("aria-label", title);
  return control;
}
const undo = command("Undo", "Undo (Ctrl+Z)", () => composer.undo());
const redo = command("Redo", "Redo (Ctrl+Y)", () => composer.redo());
const cut = command("Cut", "Cut (Ctrl+X)", () => composer.cutSelection());
const copy = command("Copy", "Copy (Ctrl+C)", () => composer.copySelection());
const paste = command("Paste", "Paste (Ctrl+V)", () => void composer.pasteClipboard());
const bold = command("B", "Bold (Ctrl+B)", () => composer.bold(), "mark-bold");
const italic = command("I", "Italic (Ctrl+I)", () => composer.italic(), "mark-italic");
const underline = command("U", "Underline (Ctrl+U)", () => composer.underline(), "mark-underline");
const strike = command("S", "Strikethrough", () => composer.strike(), "mark-strike");
const clear = command("Clear", "Clear formatting", () => composer.clearFormatting());
const alignLeft = command("Left", "Align left", () => composer.align("left"));
const alignCenter = command("Center", "Align center", () => composer.align("center"));
const alignRight = command("Right", "Align right", () => composer.align("right"));
for (const control of [
  undo, redo, cut, copy, paste, bold, italic, underline, strike, clear,
  alignLeft, alignCenter, alignRight, insert, prose, before, mathTools,
])
  control.addEventListener("mousedown", (event) => event.preventDefault());

function sep() {
  const node = el("span", "ribbon-sep");
  node.setAttribute("aria-hidden", "true");
  return node;
}
tools.append(
  undo, redo, sep(),
  cut, copy, paste, sep(),
  bold, italic, underline, strike, clear, sep(),
  alignLeft, alignCenter, alignRight, sep(),
  templates, mode, insert, before, prose, mathTools,
);
card.append(input);
const status = el(
  "p",
  "chat-status",
  "Right-click anywhere to insert math · Ctrl+B I U · Ctrl+Z undo",
);
status.role = "status";
frame.append(tools, card, status);
root.append(header, frame);

const notify = (text: string) => {
  status.textContent = text;
};
let saveTimer = 0;
let restored = false;
function persist() {
  window.clearTimeout(saveTimer);
  saveTimer = window.setTimeout(() => {
    try {
      const document = composer.document;
      if (!restored && !hasContent(document)) return;
      localStorage.setItem(NOTEPAD_STORAGE_KEY, encodeNotepad(document));
    } catch (error) {
      notify(
        `Could not save this document: ${error instanceof Error ? error.message : String(error)}`,
      );
    }
  }, 200);
}
function refreshRibbon() {
  const state = composer.formatState();
  bold.setAttribute("aria-pressed", String(state.bold));
  italic.setAttribute("aria-pressed", String(state.italic));
  underline.setAttribute("aria-pressed", String(state.underline));
  strike.setAttribute("aria-pressed", String(state.strike));
  alignLeft.setAttribute("aria-pressed", String(state.align === "left"));
  alignCenter.setAttribute("aria-pressed", String(state.align === "center"));
  alignRight.setAttribute("aria-pressed", String(state.align === "right"));
}
const composer = new Composer(
  input,
  () => {
    mathTools.disabled = !input.querySelector("math-field");
    input.dataset.empty = String(
      !input.textContent?.trim() && !input.querySelector("math-field"),
    );
    refreshRibbon();
    persist();
  },
  notify,
  () => {},
  () => {},
);
document.addEventListener("selectionchange", () => refreshRibbon());
input.dataset.empty = "true";

function restore() {
  const raw = localStorage.getItem(NOTEPAD_STORAGE_KEY);
  if (!raw) return;
  try {
    composer.loadDocument(decodeNotepad(raw));
    restored = true;
    notify("Restored the local document.");
  } catch (error) {
    localStorage.setItem(`${NOTEPAD_STORAGE_KEY}.bak`, raw);
    notify(
      `Saved document was not restored: ${error instanceof Error ? error.message : String(error)} A copy was kept.`,
    );
  }
}
restore();

window.mathVirtualKeyboard.addEventListener("geometrychange", () => {
  root.style.paddingBottom = `${window.mathVirtualKeyboard.boundingRect.height}px`;
});
