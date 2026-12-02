import { sendToModel } from "./backend.js";

const log = document.querySelector("#log");
const empty = document.querySelector("#empty");
const composer = document.querySelector("#composer");

const editor = window.Eqtxt.attachEqtxt(composer, {
  variant: "chat",
  fontsDirectory: "../1-renderer/fonts/",
  placeholder: "Write a message…",
  onSend: () => {
    void submit();
  },
});

document.querySelector("#send").addEventListener("click", () => {
  void submit();
});

async function submit() {
  const draft = editor.getDraft();
  if (!draft.text.trim() && draft.latex.length === 0) return;
  empty.hidden = true;
  addBubble("you", draft.text || draft.latex.join(" "));
  const reply = await sendToModel(draft);
  addBubble("reply", reply.text);
}

function addBubble(kind, text) {
  const item = document.createElement("article");
  item.className = kind;
  item.textContent = text;
  log.append(item);
  log.scrollTop = log.scrollHeight;
}
