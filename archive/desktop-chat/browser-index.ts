/* ARCHIVED. This file used to be src/ai-chat/index.ts. The app does not load it.
 * Imports below are the old paths and are not updated.
 */
import "../single-chat/style.css";
import "./style.css";
import { MathfieldElement } from "mathlive";
import { Composer } from "../single-chat/composer";
import { hasContent } from "../single-chat/document";
import { copyAsText, parsePlain } from "../clipboard/representations";
import { stripLightMarkdown } from "./markdown";
import { message, textRun, transfer, type Message } from "../model";

// Same directory as the notepad. An absolute "/fonts" is file:///fonts in the
// packaged window, so \neq and the KaTeX faces never load.
MathfieldElement.fontsDirectory = new URL("./fonts/", window.location.href).href;
MathfieldElement.soundsDirectory = null;

type Stub = (userText: string) => string | Promise<string>;

declare global {
  interface Window {
    __eqtxtChatStub?: Stub;
    eqtxtChatResult?: (ok: boolean, textB64: string, errorB64: string) => void;
  }
}

type Bridge = { postMessage: (value: string) => void };

function shellBridge(): Bridge | undefined {
  return (
    window as unknown as {
      webkit?: { messageHandlers?: { eqtxt?: Bridge } };
    }
  ).webkit?.messageHandlers?.eqtxt;
}

function decode64(value: string) {
  if (!value) return "";
  const bytes = Uint8Array.from(atob(value), (char) => char.charCodeAt(0));
  return new TextDecoder().decode(bytes);
}

function askCodex(userText: string): Promise<{ ok: true; text: string } | { ok: false; error: string }> {
  const stub = window.__eqtxtChatStub;
  if (stub) {
    return Promise.resolve(stub(userText)).then((text) => ({ ok: true as const, text }));
  }
  const bridge = shellBridge();
  if (!bridge) {
    return Promise.resolve({
      ok: false as const,
      error: "Open this chat with eqtxt --chat so it can reach Codex.",
    });
  }
  return new Promise((resolve) => {
    const timer = window.setTimeout(() => {
      resolve({ ok: false, error: "The reply took too long and was stopped." });
    }, 190_000);
    window.eqtxtChatResult = (ok, textB64, errorB64) => {
      window.clearTimeout(timer);
      resolve(
        ok
          ? { ok: true, text: decode64(textB64) }
          : { ok: false, error: decode64(errorB64) || "Codex could not answer." },
      );
    };
    bridge.postMessage("chat:" + userText);
  });
}

function el<K extends keyof HTMLElementTagNameMap>(tag: K, className: string, text?: string) {
  const node = document.createElement(tag);
  node.className = className;
  if (text) node.textContent = text;
  return node;
}

const root = document.querySelector<HTMLDivElement>("#app")!;
root.className = "chat-shell ai-shell";
const title = el("div", "ai-title", "EQtxt");
const log = el("div", "ai-log");
const thread = el("div", "ai-thread");
const empty = el("div", "ai-empty", "Ask a math question.");
const thinking = el("div", "thinking");
thinking.hidden = true;
thinking.innerHTML = `thinking<span>…</span>`;
thread.append(empty, thinking);
log.append(thread);
const dock = el("form", "ai-dock");
const input = el("div", "composer");
input.id = "composer";
input.dataset.placeholder = "Write a message…";
input.dataset.notepad = "true";
input.dataset.empty = "true";
const send = el("button", "ai-send", "Send");
send.type = "submit";
send.setAttribute("aria-label", "Send");
dock.append(input, send);
root.append(title, log, dock);

let busy = false;

function showMessage(role: "user" | "assistant", doc: Message) {
  empty.hidden = true;
  const turn = el("article", `turn ${role}`);
  turn.append(el("div", "who", role === "user" ? "You" : "EQtxt"));
  const bubble = el("div", "bubble");
  const body = el("div", "composer");
  body.dataset.reading = "true";
  body.dataset.notepad = "true";
  bubble.append(body);
  turn.append(bubble);
  thread.insertBefore(turn, thinking);
  const view = new Composer(body, () => {}, () => {}, () => {}, () => {});
  view.loadDocument(transfer(doc));
  log.scrollTop = log.scrollHeight;
}

function showError(text: string) {
  empty.hidden = true;
  const turn = el("article", "turn error");
  turn.append(el("div", "who", "EQtxt"), el("div", "bubble", text));
  thread.insertBefore(turn, thinking);
  log.scrollTop = log.scrollHeight;
}

function replyMessage(text: string): Message {
  try {
    return parsePlain(stripLightMarkdown(text)).message;
  } catch {
    const fallback = message();
    fallback.blocks[0].runs = [{ ...textRun(), text }];
    return fallback;
  }
}

const composer = new Composer(
  input,
  () => {
    input.dataset.empty = String(!hasContent(composer.document));
    send.disabled = busy || !hasContent(composer.document);
  },
  () => {},
  () => {},
  () => {
    void submit();
  },
);

async function submit() {
  if (busy || !hasContent(composer.document)) return;
  const doc = transfer(composer.document);
  const userText = copyAsText(doc, "dollars").trim();
  if (!userText) return;
  busy = true;
  send.disabled = true;
  showMessage("user", doc);
  composer.clear();
  input.dataset.empty = "true";
  thinking.hidden = false;
  log.scrollTop = log.scrollHeight;
  const result = await askCodex(userText);
  thinking.hidden = true;
  busy = false;
  if (!result.ok) showError(result.error);
  else if (!result.text.trim()) showError("Codex returned an empty reply.");
  else showMessage("assistant", replyMessage(result.text));
  send.disabled = !hasContent(composer.document);
  input.focus();
}

dock.addEventListener("submit", (event) => {
  event.preventDefault();
  void submit();
});
send.disabled = true;
