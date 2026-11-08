import "./style.css";
import { Composer } from "./composer";
import { Conversation, hasContent } from "./document";
import { renderMessage } from "./render";
import { selectedMessage } from "./selection";
import { writeStructured, writeCopy, type Report } from "../clipboard/interop";
import { requestExchange, requestExchangeStatus } from "../exchange/client";
import { MISSING_KEY_MESSAGE } from "../exchange/transcript";
import type { Message } from "../sdk";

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
const badge = el("span", "local-badge", "Checking API");
badge.id = "exchange-badge";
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
    "Equations stay editable in the composer. An assistant reply is requested from the server-side xAI API and is shown only when that call succeeds.",
  ),
);
const exchangeNote = el("p", "exchange-note");
exchangeNote.id = "exchange-note";
exchangeNote.hidden = true;
history.append(empty, list, exchangeNote);
void requestExchangeStatus().then((status) => {
  if (status.configured) {
    badge.textContent = "API key set";
    const provider = status.provider === "openai" ? "OpenAI" : "xAI";
    badge.title = status.model
      ? `Server-side ${provider} model ${status.model}. A reply is live only after a successful exchange.`
      : `A server-side ${provider} key is set. A reply is live only after a successful exchange.`;
    return;
  }
  badge.textContent = "No API key";
  badge.title = MISSING_KEY_MESSAGE;
});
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
const turns: { role: "user" | "assistant"; message: Message }[] = [];
let requestGen = 0;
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
function showExchange(text: string, live: boolean) {
  exchangeNote.hidden = false;
  exchangeNote.dataset.live = String(live);
  exchangeNote.textContent = text;
}
function scrollConversation() {
  history.scrollTo({
    top: history.scrollHeight,
    behavior: matchMedia("(prefers-reduced-motion: reduce)").matches
      ? "instant"
      : "smooth",
  });
}
function appendArticle(role: "user" | "assistant", snapshot: Message) {
  const article = el("article", "chat-message");
  article.dataset.author = role;
  article.setAttribute(
    "aria-label",
    `${role === "user" ? "Your" : "Assistant"} message ${list.childElementCount + 1}`,
  );
  Object.defineProperty(article, "document", {
    get: () => structuredClone(snapshot),
  });
  const messageHeader = el("div", "message-header");
  messageHeader.append(
    el("span", "avatar", role === "user" ? "M" : "A"),
    el("span", "author", role === "user" ? "You" : "Assistant"),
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
  article.append(messageHeader, renderMessage(snapshot));
  list.append(article);
  empty.hidden = true;
}
function submit() {
  try {
    const snapshot = conversation.submit(composer.document);
    appendArticle("user", snapshot);
    turns.push({ role: "user", message: structuredClone(snapshot) });
    composer.clear();
    window.scrollTo(0, 0);
    notify("Message sent. Your conversation stays in this tab.");
    scrollConversation();
    const generation = ++requestGen;
    const payload = turns.map((turn) => ({
      role: turn.role,
      message: structuredClone(turn.message),
    }));
    showExchange("Checking the mathematics service…", false);
    void requestExchange(payload).then((result) => {
      if (generation !== requestGen) return;
      if (!result.ok) {
        showExchange(result.message, false);
        scrollConversation();
        return;
      }
      turns.push({ role: "assistant", message: structuredClone(result.message) });
      appendArticle("assistant", result.message);
      showExchange(
        `Live reply from ${result.provider === "openai" ? "OpenAI" : "xAI"} (${result.model}). The equation above is readable. Keep editing in the composer.`,
        true,
      );
      scrollConversation();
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
