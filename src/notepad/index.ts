import "../single-chat/style.css";
import "./style.css";
import { MathfieldElement } from "mathlive";
import { highlights, safeHref } from "../model/styles";
import { Composer } from "../single-chat/composer";
import { hasContent } from "../single-chat/document";
import {
  NOTEPAD_STORAGE_KEY,
  decodeNotepadFile,
  type SourceFile,
  encodeNotepad,
} from "./store";
import { documentFromOfficeResult, messageToDocx, officeBridge, requestOfficeFile } from "./office";
import { downloadFile, exportSource, exportText, openDocument } from "./files";
import { renderMessage } from "../single-chat/render";
import type { Message } from "../sdk";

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
const frame = el("main", "notepad-frame");
const label = el("div", "app-label", "EQtxt");
const card = el("div", "composer-card");
const input = el("div", "composer");
input.id = "composer";
input.dataset.placeholder = "Write…";
input.dataset.notepad = "true";
const tools = el("div", "notepad-ribbon");
tools.setAttribute("aria-label", "Formatting");
let displayMode = false;

function svg(paths: string) {
  const holder = document.createElement("div");
  holder.innerHTML = `<svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true">${paths}</svg>`;
  return holder.firstElementChild!;
}
function iconButton(name: string, tip: string, graphic: Node, action: () => void) {
  const control = document.createElement("button");
  control.type = "button";
  control.className = "ribbon-command";
  control.title = tip;
  control.setAttribute("aria-label", name);
  control.append(graphic);
  control.addEventListener("mousedown", (event) => event.preventDefault());
  control.addEventListener("click", action);
  return control;
}
function glyph(text: string, name: string, tip: string, className: string, action: () => void) {
  const control = iconButton(name, tip, document.createTextNode(text), action);
  control.classList.add(className);
  return control;
}
const stroke =
  'fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"';
const undo = iconButton(
  "Undo",
  "Undo (Ctrl+Z)",
  svg(`<path ${stroke} d="M6 6.5H11a2.5 2.5 0 0 1 0 5H8"/><path ${stroke} d="M6 4.2 3.8 6.5 6 8.8"/>`),
  () => composer.undo(),
);
const redo = iconButton(
  "Redo",
  "Redo (Ctrl+Y)",
  svg(`<path ${stroke} d="M10 6.5H5a2.5 2.5 0 0 0 0 5h3"/><path ${stroke} d="M10 4.2 12.2 6.5 10 8.8"/>`),
  () => composer.redo(),
);
const cut = iconButton(
  "Cut",
  "Cut (Ctrl+X)",
  svg(`<circle ${stroke} cx="5.2" cy="11.2" r="1.5"/><circle ${stroke} cx="5.2" cy="4.8" r="1.5"/><path ${stroke} d="M6.5 6.2 13 12.2M6.5 9.8 13 3.8"/>`),
  () => composer.cutSelection(),
);
const copy = iconButton(
  "Copy",
  "Copy (Ctrl+C)",
  svg(`<rect ${stroke} x="6" y="3" width="7" height="8" rx="1"/><path ${stroke} d="M4 5.5v7.5h7"/>`),
  () => composer.copySelection(),
);
const paste = iconButton(
  "Paste",
  "Paste (Ctrl+V)",
  svg(`<path ${stroke} d="M5 4.5h6v9H5z"/><path ${stroke} d="M7 4.5V3h2v1.5M6.5 8h3M6.5 10.5h3"/>`),
  () => void composer.pasteClipboard(),
);
const bold = glyph("B", "Bold", "Bold (Ctrl+B)", "mark-bold", () => composer.bold());
const italic = glyph("I", "Italic", "Italic (Ctrl+I)", "mark-italic", () => composer.italic());
const underline = glyph("U", "Underline", "Underline (Ctrl+U)", "mark-underline", () =>
  composer.underline(),
);
const strike = glyph("S", "Strikethrough", "Strikethrough", "mark-strike", () =>
  composer.strike(),
);
const clear = iconButton(
  "Clear formatting",
  "Clear formatting",
  svg(`<path ${stroke} d="M3 13h6M5 3l5 10M8.2 8.2 12 4.5l1.2 1.2"/>`),
  () => composer.clearFormatting(),
);
const alignLeft = iconButton(
  "Align left",
  "Align left",
  svg(`<path ${stroke} d="M3 4h10M3 8h7M3 12h10"/>`),
  () => composer.align("left"),
);
const alignCenter = iconButton(
  "Align center",
  "Align center",
  svg(`<path ${stroke} d="M3 4h10M4.5 8h7M3 12h10"/>`),
  () => composer.align("center"),
);
const alignRight = iconButton(
  "Align right",
  "Align right",
  svg(`<path ${stroke} d="M3 4h10M6 8h7M3 12h10"/>`),
  () => composer.align("right"),
);
const display = iconButton(
  "Display equation",
  "Toggle display equation",
  svg(`<path ${stroke} d="M3 4h10M5 8h6M3 12h10"/>`),
  () => {
    displayMode = !displayMode;
    display.setAttribute("aria-pressed", String(displayMode));
  },
);
function insertEquation(source: string) {
  composer.equation(source, displayMode ? "display" : "inline");
}
const fraction = iconButton(
  "Insert fraction",
  "Insert fraction",
  svg(`<path ${stroke} d="M3.5 8h9M6 4.5h4M6 11.5h4"/>`),
  () => insertEquation(String.raw`\frac{#0}{#?}`),
);
const power = iconButton(
  "Insert power",
  "Insert power",
  svg(`<path ${stroke} d="M3 12 7 4M9.2 4.2h2.4l-2.2 2.4h2.6"/>`),
  () => insertEquation("x^2"),
);
const subscript = iconButton(
  "Insert subscript",
  "Insert subscript",
  svg(`<path ${stroke} d="M3 5 7 12M9 11.2h2.2l-2 2.2h2.4"/>`),
  () => insertEquation("x_i"),
);
const radical = iconButton(
  "Insert square root",
  "Insert square root",
  svg(`<path ${stroke} d="M3 9.2 5 12 8.2 4H13"/>`),
  () => insertEquation(String.raw`\sqrt{#0}`),
);
const matrix = iconButton(
  "Insert matrix",
  "Insert matrix",
  svg(`<path ${stroke} d="M5 3.5 3.2 8 5 12.5M11 3.5 12.8 8 11 12.5M6.2 6.2h.1M9.2 6.2h.1M6.2 9.8h.1M9.2 9.8h.1"/>`),
  () => insertEquation(String.raw`\begin{bmatrix}#0&#?\\#?&#?\end{bmatrix}`),
);
const before = iconButton(
  "Text before equation",
  "Write before the equation",
  svg(`<path ${stroke} d="M8 4 4 8l4 4M4.5 8H13"/>`),
  () => composer.textBefore(),
);
const after = iconButton(
  "Text after equation",
  "Write after the equation",
  svg(`<path ${stroke} d="M8 4l4 4-4 4M3 8h9"/>`),
  () => composer.continueText(),
);
const mathTools = iconButton(
  "Math tools",
  "Select an equation, then open its mathematical tools",
  svg(`<circle ${stroke} cx="8" cy="8" r="4.5"/>`),
  () => composer.openMathTools(),
);
mathTools.classList.add("touch-math-tools");
mathTools.disabled = true;
function sep() {
  const node = el("span", "ribbon-sep");
  node.setAttribute("aria-hidden", "true");
  return node;
}
function showError(error: unknown) {
  notify(error instanceof Error ? error.message : String(error));
}
function loadDocument(document: Message, source?: SourceFile) {
  composer.loadDocument(document);
  sourceFile = source;
  restored = true;
}

const picker = el("input", "");
picker.type = "file";
picker.accept = ".docx,.md,.typ";
picker.hidden = true;
picker.setAttribute("aria-label", "Document file");
picker.addEventListener("change", () => {
  const file = picker.files?.[0];
  picker.value = "";
  if (!file) return;
  void openDocument(file).then(({ document, source }) => {
    loadDocument(document, source);
    notify(`Opened ${file.name}.`);
  }).catch(showError);
});
const openFile = iconButton(
  "Open Word, Markdown, or Typst document",
  "Open .docx, .md, or .typ",
  svg(`<path ${stroke} d="M2 4h4l1.5 2H14v6.5H2z"/>`),
  () => {
    if (!officeBridge()) {
      picker.click();
      return;
    }
    void requestOfficeFile("open").then((result) => {
      const { document, source } = documentFromOfficeResult(result);
      loadDocument(document, source);
      notify(result.name ? `Opened ${result.name}.` : "Opened the document.");
    }).catch(showError);
  },
);
const saveFile = iconButton(
  "Save Word document",
  "Save .docx",
  svg(`<path ${stroke} d="M3 2.5h7l3 3V13.5H3zM5 2.5V6h5M5 13.5v-4h6v4"/>`),
  () => {
    try {
      if (officeBridge()) {
        void requestOfficeFile("save", composer.document)
          .then(() => notify("Saved the Word document."))
          .catch(showError);
      } else {
        const bytes = new Uint8Array(messageToDocx(composer.document));
        downloadFile("document.docx", bytes, "application/vnd.openxmlformats-officedocument.wordprocessingml.document");
      }
    } catch (error) {
      showError(error);
    }
  },
);

const printView = el("dialog", "notepad-print-view");
printView.setAttribute("aria-label", "Print preview");
const printContent = el("article", "notepad-print-content");
const closePrint = el("button", "notepad-print-close", "Close print preview");
closePrint.type = "button";
closePrint.addEventListener("click", () => printView.close());
printView.append(closePrint, printContent);

async function printDocument(document: Message) {
  printContent.replaceChildren(renderMessage(document));
  printView.showModal();
  // Lay out the visible preview before waiting for the math fonts.
  printContent.getBoundingClientRect();
  await window.document.fonts.ready;
  if (printView.open) window.print();
}

const saveAs = el("select", "notepad-save-as");
saveAs.setAttribute("aria-label", "Save as");
for (const [value, name] of [
  ["", "Save as…"],
  ["md", "Save as Markdown"],
  ["typ", "Save as Typst"],
  ["txt", "Save as text"],
  ["pdf", "Print to PDF"],
]) {
  const option = el("option", "", name);
  option.value = value;
  saveAs.append(option);
}
saveAs.addEventListener("change", () => {
  const format = saveAs.value;
  saveAs.value = "";
  try {
    const document = composer.document;
    if (format === "md" || format === "typ")
      downloadFile(`document.${format}`, exportSource(document, format), format === "md" ? "text/markdown" : "text/plain");
    else if (format === "txt")
      downloadFile("document.txt", exportText(document, sourceFile), "text/plain");
    else if (format === "pdf")
      void printDocument(document).catch(showError);
  } catch (error) {
    showError(error);
  }
});
function fontSelect(label: string, values: string[], apply: (value: string) => void) {
  const select = el("select", "font-select");
  select.setAttribute("aria-label", label);
  select.add(new Option("Default", ""));
  for (const value of values) select.add(new Option(value, value));
  select.addEventListener("change", () => apply(select.value));
  return select;
}
const family = fontSelect("Font family", ["Arial", "Georgia", "Times New Roman", "Verdana", "Courier New"],
  value => composer.applyStyle({ fontFamily: value || undefined }));
const size = fontSelect("Font size", "9 10 11 12 14 16 18 24 36".split(" "),
  value => composer.applyStyle({ fontSizePt: Number(value) || undefined }));

function palette(key: "color" | "highlight", label: string) {
  const panel = el("div", "swatches");
  panel.hidden = true;
  panel.setAttribute("role", "group");
  panel.setAttribute("aria-label", label + " palette");
  document.body.append(panel);
  const button = glyph(key === "color" ? "A" : "▰", label, label, "palette", () => {
    panel.hidden = !panel.hidden;
    const box = button.getBoundingClientRect();
    panel.style.left = Math.max(0, Math.min(box.left, innerWidth - 160)) + "px";
    panel.style.top = box.bottom + "px";
  });
  for (const [name, hex] of Object.entries({ Default: "", ...highlights })) {
    const value = key === "color" ? hex : name;
    const swatch = glyph(hex ? "" : "×", label + " " + name, name, "swatch", () => {
      composer.applyStyle({ [key]: hex ? value : undefined });
      panel.hidden = true;
    });
    if (hex) swatch.style.backgroundColor = "#" + hex;
    swatch.dataset.value = hex ? value : "";
    panel.append(swatch);
  }
  document.addEventListener("mousedown", event => {
    if (event.target !== button && !panel.contains(event.target as Node)) panel.hidden = true;
  });
  return { button, update(value?: string) {
    button.style.borderBottom = "3px solid " + (value ? "#" + (key === "color" ? value : highlights[value]) : "transparent");
    for (const swatch of panel.querySelectorAll<HTMLElement>("button"))
      swatch.setAttribute("aria-pressed", String(swatch.dataset.value === (value ?? "")));
  } };
}
const color = palette("color", "Text color");
const highlight = palette("highlight", "Highlight");
function openLink() {
  const original = composer.styleRange();
  const range = original?.cloneRange();
  const node = range?.startContainer;
  const link = (node instanceof Element ? node : node?.parentElement)?.closest<HTMLElement>("[data-href]");
  if (range?.collapsed && link) {
    range.selectNodeContents(link);
    getSelection()?.removeAllRanges();
    getSelection()?.addRange(range);
  }
  const dialog = el("dialog", "link-dialog");
  dialog.setAttribute("aria-label", "Link");
  const form = el("form", "link-form");
  const label = el("label", "", "URL");
  const url = el("input", "");
  url.value = link?.dataset.href ?? "";
  url.spellcheck = false;
  url.autocomplete = "off";
  label.append(url);
  const error = el("p", "link-error");
  error.role = "alert";
  const actions = el("div", "link-actions");
  const apply = el("button", "", "Apply");
  const remove = el("button", "", "Remove");
  const cancel = el("button", "", "Cancel");
  remove.type = cancel.type = "button";
  remove.disabled = !range || range.collapsed || ![...input.querySelectorAll("[data-href]")].some(n => range.intersectsNode(n));
  let changed = false;
  function finish(href?: string) {
    if (!range || range.collapsed || !range.toString()) {
      error.textContent = "Select text in the document first.";
      return;
    }
    changed = true;
    dialog.close();
    composer.applyStyle({ href }, range);
  }
  form.addEventListener("submit", event => {
    event.preventDefault();
    const href = safeHref(url.value.trim());
    if (!href) {
      error.textContent = "Use a URL starting with http:, https: or mailto:.";
      url.focus();
      return;
    }
    finish(href);
  });
  remove.addEventListener("click", () => finish());
  cancel.addEventListener("click", () => dialog.close());
  dialog.addEventListener("close", () => {
    dialog.remove();
    if (!changed && original) {
      input.focus();
      getSelection()?.removeAllRanges();
      getSelection()?.addRange(original);
    }
  });
  actions.append(apply, remove, cancel);
  form.append(label, error, actions);
  dialog.append(form);
  root.append(dialog);
  dialog.showModal();
  url.select();
}
const linkButton = iconButton("Link", "Link", svg(
  `<path ${stroke} d="M6 10l4-4M7 5l2-2a3 3 0 0 1 4 4l-2 2M9 11l-2 2a3 3 0 0 1-4-4l2-2"/>`
), openLink);
const code = glyph("<>", "Inline code", "Inline code", "code", () =>
  composer.applyStyle({ code: !composer.formatState().code }));
const codeBlock = glyph("{}", "Code block", "Code block", "code-block", () => composer.toggleCodeBlock());
const bullets = glyph("•", "Bullet list", "Bullet list", "bullet-list", () => composer.toggleList("bullet"));
const numbers = glyph("1.", "Number list", "Number list", "number-list", () => composer.toggleList("number"));
const heading = el("select", "notepad-heading");
heading.setAttribute("aria-label", "Heading");
for (let level = 0; level <= 6; level++)
  heading.add(new Option(level ? "Heading " + level : "Normal", String(level)));
heading.addEventListener("change", () => composer.heading(Number(heading.value)));
tools.append(
  openFile, saveFile, saveAs, sep(),
  undo, redo, sep(),
  cut, copy, paste, sep(),
  family, size, color.button, highlight.button, bold, italic, underline, strike, clear, sep(),
  linkButton, code, codeBlock, bullets, numbers, heading, alignLeft, alignCenter, alignRight, sep(),
  fraction, power, subscript, radical, matrix, display, before, after, mathTools,
);
card.append(input);
const status = el("p", "chat-status", "Right-click to insert math");
status.role = "status";
frame.append(label, tools, card, status);
root.append(frame, picker, printView);

const notify = (text: string) => {
  status.textContent = text;
};
let saveTimer = 0;
let restored = false;
let sourceFile: SourceFile | undefined;
function persist() {
  window.clearTimeout(saveTimer);
  saveTimer = window.setTimeout(persistNow, 200);
}
function persistNow() {
  window.clearTimeout(saveTimer);
  try {
    const document = composer.document;
    if (!restored && !hasContent(document)) return;
    localStorage.setItem(NOTEPAD_STORAGE_KEY, encodeNotepad(document, sourceFile));
  } catch (error) {
    notify(
      `Could not save this document: ${error instanceof Error ? error.message : String(error)}`,
    );
  }
}
window.addEventListener("pagehide", persistNow);
window.addEventListener("beforeunload", persistNow);

function refreshRibbon() {
  const state = composer.formatState();
  family.value = state.fontFamily ?? "";
  size.value = String(state.fontSizePt ?? "");
  color.update(state.color);
  highlight.update(state.highlight);
  linkButton.setAttribute("aria-pressed", String(!!state.href));
  code.setAttribute("aria-pressed", String(!!state.code));
  codeBlock.setAttribute("aria-pressed", String(state.codeBlock));
  bullets.setAttribute("aria-pressed", String(state.list?.kind === "bullet"));
  numbers.setAttribute("aria-pressed", String(state.list?.kind === "number"));
  heading.value = String(state.heading ?? 0);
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
input.setAttribute("aria-label", "Document");
input.dataset.empty = "true";

function restore() {
  const raw = localStorage.getItem(NOTEPAD_STORAGE_KEY);
  if (!raw) return;
  try {
    const file = decodeNotepadFile(raw);
    loadDocument(file.document, file.source);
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
