import "../single-chat/style.css";
import "../ai-chat/style.css";
import { MathfieldElement } from "mathlive";
import { Composer } from "../single-chat/composer";
import { hasContent } from "../single-chat/document";
import { copyAsText, parsePlain } from "../clipboard/representations";
import { stripLightMarkdown } from "../ai-chat/markdown";
import { message, textRun, transfer, type Message } from "../model";
import { HARNESS_INSTRUCTION } from "./harness-instruction";

export type ChatDraft = { text: string; latex: string[]; system: string };

export type SendResult = { connected: boolean; text: string };

/** Hook a model here. The shipped backend.js does not call one. */
export type SendToModel = (message: ChatDraft) => Promise<SendResult>;

type Stub = (userText: string) => string | Promise<string>;

declare global {
  interface Window {
    __eqtxtChatStub?: Stub;
    eqtxtSendToModel?: SendToModel;
  }
}

const NOT_CONNECTED = "Not connected. No model backend is configured.";

function el<K extends keyof HTMLElementTagNameMap>(tag: K, className: string, text?: string) {
  const node = document.createElement(tag);
  node.className = className;
  if (text) node.textContent = text;
  return node;
}

function latexOf(doc: Message) {
  const latex: string[] = [];
  for (const block of doc.blocks)
    for (const run of block.runs) if (run.kind === "math") latex.push(run.source);
  return latex;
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

/**
 * The browser chat. Same composer and reading bubbles as the old desktop window.
 * Pass sendToModel, or set window.eqtxtSendToModel before calling this.
 */
export function startChat(root: HTMLElement, sendToModel?: SendToModel) {
  MathfieldElement.fontsDirectory = new URL("./fonts/", document.baseURI).href;
  MathfieldElement.soundsDirectory = null;
  root.className = "chat-shell ai-shell";
  root.replaceChildren();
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

  async function ask(doc: Message): Promise<string> {
    const userText = copyAsText(doc, "dollars").trim();
    const stub = window.__eqtxtChatStub;
    if (typeof stub === "function") return String(await stub(userText));
    const send = sendToModel ?? window.eqtxtSendToModel;
    if (typeof send !== "function") return NOT_CONNECTED;
    const result = await send({ text: userText, latex: latexOf(doc), system: HARNESS_INSTRUCTION });
    return result.text?.trim() ? result.text : NOT_CONNECTED;
  }

  async function submit() {
    if (busy || !hasContent(composer.document)) return;
    const doc = transfer(composer.document);
    if (!copyAsText(doc, "dollars").trim()) return;
    busy = true;
    send.disabled = true;
    showMessage("user", doc);
    composer.clear();
    input.dataset.empty = "true";
    thinking.hidden = false;
    log.scrollTop = log.scrollHeight;
    const text = await ask(doc);
    thinking.hidden = true;
    busy = false;
    showMessage("assistant", replyMessage(text));
    send.disabled = !hasContent(composer.document);
    input.focus();
  }

  dock.addEventListener("submit", (event) => {
    event.preventDefault();
    void submit();
  });
  send.disabled = true;
}
