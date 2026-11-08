import "./style.css";
import { Composer } from "./composer";
import { Conversation, hasContent } from "./document";
import { renderMessage } from "./render";
import { selectedMessage } from "./selection";
import { writeStructured, writeCopy, type Report } from "../clipboard/interop";

document.title = "MathBridge — Chat";
const root = document.querySelector<HTMLDivElement>("#app")!;
root.className = "chat-shell";
function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  className: string,
  text?: string,
) {
  const n = document.createElement(tag);
  n.className = className;
  if (text) n.textContent = text;
  return n;
}
function button(text: string, className: string, action: () => void) {
  const b = el("button", className, text);
  b.type = "button";
  b.onclick = action;
  return b;
}
const header = el("header", "chat-header");
const brand = el("a", "brand", "MathBridge");
brand.href = "/chat";
const badge = el("span", "local-badge", "Local demo");
const lab = el("a", "lab-link", "Open lab ↗");
lab.href = "/";
header.append(brand, badge, lab);
const history = el("main", "conversation");
history.setAttribute("aria-label", "Conversation");
history.tabIndex = 0;
const list = el("div", "message-list");
const empty = el("div", "empty-chat");
empty.append(
  el("div", "bridge-mark", "m"),
  el("h1", "", "Make room for the maths."),
  el("p", "", "Write a thought. Add an equation. Keep them together."),
  el(
    "p",
    "empty-hint",
    "This is your local conversation — no AI replies, no account, no upload.",
  ),
);
history.append(empty, list);
const footer = el("footer", "composer-dock");
const form = el("div", "composer-card");
const input = el("div", "composer");
input.id = "composer";
input.dataset.placeholder = "Write a message…";
const tools = el("div", "composer-tools");
const templates = el("select", "template-select");
templates.setAttribute("aria-label", "Equation structure");
const options = [
  ["Fraction", String.raw`\frac{1}{2}`],
  ["Powers", "x^2+y^2"],
  ["Subscript", "x_i"],
  ["Nested fraction", String.raw`\frac{1}{1+\frac{x}{2}}`],
  ["Integral", String.raw`\int_0^1 x^2\,dx`],
  ["Matrix", String.raw`\begin{bmatrix}1&2\\3&4\end{bmatrix}`],
];
for (const [label, value] of options) {
  const o = el("option", "", label);
  o.value = value;
  templates.append(o);
}
const mode = el("select", "mode-select");
mode.setAttribute("aria-label", "Equation placement");
for (const [value, label] of [
  ["inline", "Inline"],
  ["display", "Display"],
]) {
  const o = el("option", "", label);
  o.value = value;
  mode.append(o);
}
const insert = button("＋ Insert equation", "insert-equation", () =>
  composer.equation(templates.value, mode.value as "inline" | "display"),
);
const prose = button("Text →", "text-control", () => composer.continueText());
prose.title = "Continue writing after an equation (or press Escape in it)";
const mathTools = button("Math tools", "touch-math-tools", () =>
  composer.openMathTools(),
);
mathTools.title = "Select an equation, then open its mathematical tools";
mathTools.disabled = true;
mathTools.addEventListener("mousedown", (e) => e.preventDefault());
const send = button("Send ↑", "send-button", submit);
send.setAttribute("aria-label", "Send message");
send.disabled = true;
for (const b of [insert, prose])
  b.addEventListener("mousedown", (e) => e.preventDefault());
tools.append(templates, mode, insert, prose, mathTools, send);
form.append(input, tools);
const status = el(
  "p",
  "chat-status",
  "Enter to send · Shift+Enter for a new paragraph · Escape leaves an equation",
);
status.role = "status";
footer.append(form, status);
root.append(header, history, footer);
const conversation = new Conversation();
let clipboardReport: Report | undefined;
// Detached read-only component observations; no clipboard transport uses these properties.
Object.defineProperty(input, "clipboardReport", {
  get: () => clipboardReport && structuredClone(clipboardReport),
});
const notify = (text: string) => {
  status.textContent = text;
};
const composer = new Composer(
  input,
  () => {
    mathTools.disabled = !input.querySelector("math-field");
    try {
      send.disabled = !hasContent(composer.document);
    } catch {
      send.disabled = false;
    }
    input.dataset.empty = String(
      !input.textContent && !input.querySelector("math-field"),
    );
  },
  notify,
  (report) => {
    clipboardReport = report;
  },
  submit,
);
input.dataset.empty = "true";
function submit() {
  try {
    const snapshot = conversation.submit(composer.document);
    const article = el("article", "chat-message");
    article.setAttribute(
      "aria-label",
      `Your message ${list.childElementCount + 1}`,
    );
    Object.defineProperty(article, "document", {
      get: () => structuredClone(snapshot),
    });
    const messageHeader = el("div", "message-header");
    messageHeader.append(
      el("span", "avatar", "M"),
      el("span", "author", "You"),
    );
    const copy = button("Copy", "copy-message", () => {
      void writeStructured(snapshot)
        .then((r) => {
          clipboardReport = r;
          copy.textContent = "Copied ✓";
          notify("Message copied. Paste it into the composer to keep editing.");
          setTimeout(() => {
            copy.textContent = "Copy";
          }, 2500);
        })
        .catch((e) => {
          notify(
            `Copy failed: ${e instanceof Error ? e.message : String(e)} Select the complete message and use Ctrl+C.`,
          );
        });
    });
    copy.setAttribute("aria-label", "Copy message");
    messageHeader.append(copy);
    const body = renderMessage(snapshot);
    article.append(messageHeader, body);
    list.append(article);
    empty.hidden = true;
    composer.clear();
    window.scrollTo(0, 0);
    notify("Message sent. Your conversation stays in this tab.");
    history.scrollTo({
      top: history.scrollHeight,
      behavior: matchMedia("(prefers-reduced-motion: reduce)").matches
        ? "instant"
        : "smooth",
    });
  } catch (e) {
    notify(e instanceof Error ? e.message : String(e));
  }
}
document.addEventListener("copy", (event) => {
  const selection = getSelection();
  if (!selection?.rangeCount || selection.isCollapsed) return;
  const node = selection.anchorNode;
  const element = node instanceof Element ? node : node?.parentElement;
  const body = element?.closest<HTMLElement>(".message-body");
  if (!body) return;
  const article = body.closest("article") as HTMLElement & {
    document: import("../sdk").Message;
  };
  try {
    const fragment = selectedMessage(
      body,
      article.document,
      selection.getRangeAt(0),
    );
    if (fragment) {
      clipboardReport = writeCopy(event, fragment);
      notify("Copied selected mathematical content.");
    }
  } catch (e) {
    event.preventDefault();
    notify(e instanceof Error ? e.message : String(e));
  }
});

window.mathVirtualKeyboard.addEventListener("geometrychange", () => {
  root.style.paddingBottom = `${window.mathVirtualKeyboard.boundingRect.height}px`;
  window.scrollTo(0, 0);
});
