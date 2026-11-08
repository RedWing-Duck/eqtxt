import "./style.css";
import { ChatState } from "./chat";
import { field } from "./editor";
import {
  mathRun,
  textRun,
  message,
  type Message,
  type MathRun,
  type Run,
} from "./model";
import { eqtxt, chatgpt } from "./adapters";
import { copyText } from "./clipboard";
import {
  prepare,
  writeStructured,
  readStructured,
  readPaste,
  writeCopy,
  errorReport,
  type Report,
  type Recovery,
} from "./clipboard/interop";
import { transfer } from "./model";
const state = new ChatState();
let selected: Message | MathRun | undefined;
const root = document.querySelector<HTMLDivElement>("#app")!;
function el<K extends keyof HTMLElementTagNameMap>(tag: K, text?: string) {
  const e = document.createElement(tag);
  if (text) e.textContent = text;
  return e;
}
function button(label: string, fn: () => void) {
  const b = el("button", label);
  b.type = "button";
  b.onclick = fn;
  return b;
}
const status = el(
  "p",
  "Ready. Sessions stay in memory; export to keep your work.",
);
status.role = "status";
const preview = el("textarea");
preview.readOnly = true;
preview.setAttribute("aria-label", "ChatGPT text preview");
const rawSource = el("textarea");
rawSource.readOnly = true;
rawSource.setAttribute("aria-label", "Exact stored LaTeX source");
const inspector = el("pre", "Select an equation to inspect its stored source.");
function refresh() {
  rawSource.value = selected && "kind" in selected ? selected.source : "";
  if (!selected) {
    preview.value = "";
    return;
  }
  preview.value = chatgpt.export(selected).value;
  if ("kind" in selected)
    inspector.textContent = JSON.stringify(
      {
        id: selected.id,
        source: selected.source,
        format: selected.format,
        mode: selected.mode,
        metadata: selected.metadata,
      },
      null,
      2,
    );
  else
    inspector.textContent =
      "Message selected. Select an equation for source metadata.";
}
function select(x: Message | MathRun) {
  selected = x;
  refresh();
}
function notify(s: string) {
  status.textContent = s;
}
const header = el("header");
header.append(
  el("h1", "MathBridge — Local Lab"),
  el("p", "Structured math · two local chats · explicit text export"),
);
const toolbar = el("nav");
toolbar.setAttribute("aria-label", "Session tools");
const file = el("input");
file.type = "file";
file.accept = ".eqtxt,application/json";
file.setAttribute("aria-label", "Import .eqtxt session");
file.onchange = async () => {
  const f = file.files?.[0];
  if (!f) return;
  try {
    if (f.size > 5000000) throw Error("File exceeds 5 MB.");
    const next = eqtxt.import!(await f.text()).value;
    state.session = next;
    state.drafts = { A: message(), B: message() };
    selected = undefined;
    renderChats();
    refresh();
    inspector.textContent = "Session imported. Select an equation.";
    notify("Session imported successfully.");
  } catch (e) {
    notify((e as Error).message);
  }
  file.value = "";
};
toolbar.append(
  button("Export .eqtxt", () => {
    const blob = new Blob([eqtxt.export(state.session).value], {
      type: "application/json",
    });
    const url = URL.createObjectURL(blob);
    const a = el("a");
    a.href = url;
    a.download = "mathbridge.eqtxt";
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    notify("Session exported. Unsent drafts are not included.");
  }),
  file,
);
const chats = el("main");
chats.className = "chats";
const tools = el("aside");
tools.append(
  el("h2", "Source inspector"),
  el("p", "Exact stored LaTeX source"),
  rawSource,
  inspector,
  el("h2", "Copy for ChatGPT"),
  el(
    "p",
    "Text fallback with LaTeX delimiters. Rich mathematical editing is not guaranteed.",
  ),
  preview,
  button("Copy for ChatGPT", () => {
    if (!selected) {
      notify("Select a message or equation first.");
      return;
    }
    void copyText(preview.value).then((s) => {
      notify(s);
      preview.focus();
      preview.select();
    });
  }),
);
const clipboardTools = el("aside");
const clipboardOutput = el("output");
clipboardOutput.setAttribute("aria-label", "Clipboard inspector");
clipboardOutput.className = "clipboard-report";
clipboardOutput.textContent = "No clipboard operation yet.";
const pasteChat = el("select");
pasteChat.setAttribute("aria-label", "Paste into chat");
for (const name of ["A", "B"]) {
  const option = el("option", `Chat ${name}`);
  option.value = name;
  pasteChat.append(option);
}
const fallback = el("textarea");
fallback.readOnly = true;
fallback.setAttribute("aria-label", "Clipboard keyboard fallback");
fallback.placeholder =
  "Focus here: Ctrl+C copies the selected object; Ctrl+V imports clipboard content into the chosen chat.";
function showClipboard(report: Report) {
  clipboardOutput.textContent = JSON.stringify(report, null, 2);
}
function clipboardFailure(operation: "copy" | "paste", error: unknown) {
  const report = errorReport(operation, error);
  showClipboard(report);
  notify(report.warnings.join(" "));
  fallback.focus();
}
function insertClipboard(recovery: Recovery) {
  const chat = pasteChat.value as "A" | "B";
  const copy = transfer(recovery.message);
  state.session.chats[chat].push(copy);
  select(copy);
  renderChats();
  showClipboard(recovery.report);
  notify(
    `Clipboard message pasted into Chat ${chat}. See the clipboard fidelity report.`,
  );
}
fallback.oncopy = (event) => {
  if (!selected) return;
  try {
    showClipboard(writeCopy(event, selected));
    notify("Copied HTML and plain text through the system copy event.");
  } catch (error) {
    event.preventDefault();
    clipboardFailure("copy", error);
  }
};
fallback.onpaste = (event) => {
  event.preventDefault();
  try {
    if (!event.clipboardData) throw Error("No clipboard data available.");
    insertClipboard(readPaste(event.clipboardData));
  } catch (error) {
    clipboardFailure("paste", error);
  }
};
clipboardTools.append(
  el("h2", "Structured clipboard"),
  el(
    "p",
    "Copy between independent MathBridge pages using the system clipboard. Paste appends a new editable message and leaves drafts intact.",
  ),
  button("Copy structured", () => {
    if (!selected) {
      notify("Select a message or equation first.");
      return;
    }
    try {
      fallback.value = prepare(selected)["text/plain"];
    } catch (error) {
      clipboardFailure("copy", error);
      return;
    }
    void writeStructured(selected)
      .then((report) => {
        showClipboard(report);
        notify("Copied structured clipboard representations.");
      })
      .catch((error) => clipboardFailure("copy", error));
  }),
  pasteChat,
  button("Paste structured", () => {
    void readStructured()
      .then(insertClipboard)
      .catch((error) => clipboardFailure("paste", error));
  }),
  el(
    "p",
    "If permission or APIs are unavailable, focus the field below and use Ctrl+C or Ctrl+V (the standard Copy/Paste menu also works). Plain text in other applications may lose native equation editability.",
  ),
  fallback,
  el("h2", "Clipboard inspector and fidelity report"),
  clipboardOutput,
);
const chatDemoLink = el("a", "Open single-chat demo ↗");
chatDemoLink.href = "/chat";
header.append(chatDemoLink);
root.append(header, toolbar, status, chats, tools, clipboardTools);
const examples: Record<string, string> = {
  Fraction: "\\frac{1}{2}",
  Error: "E(\\Pi)=F+\\frac{\\sigma^2}{1+\\Pi}",
  Integral: "\\int_0^1 x^2\\,dx",
  Matrix: "\\begin{bmatrix}1&2\\\\3&4\\end{bmatrix}",
  "Nested fraction": "\\frac{1}{1+\\frac{x}{2}}",
  Power: "x^2",
  Greek: "\\sigma",
};
function renderRuns(m: Message, parent: HTMLElement) {
  for (const block of m.blocks) {
    const row = el("div");
    row.className = "runs";
    parent.append(row);
    for (const run of block.runs) {
      const wrap = el("div");
      wrap.className = "run " + run.kind;
      wrap.dataset.runId = run.id;
      row.append(wrap);
      if (run.kind === "text") {
        const t = el("textarea");
        t.value = run.text;
        t.placeholder = "Write prose…";
        t.setAttribute("aria-label", "Message prose");
        t.rows = 2;
        t.oninput = () => {
          run.text = t.value;
          refresh();
        };
        t.onfocus = () => select(m);
        wrap.append(t);
      } else {
        const mf = field(run, refresh, () => select(run));
        const mode = el("select");
        mode.setAttribute("aria-label", "Equation display mode");
        for (const v of ["inline", "display"]) {
          const o = el("option", v);
          o.value = v;
          mode.append(o);
        }
        mode.value = run.mode;
        mode.onchange = () => {
          run.mode = mode.value as MathRun["mode"];
          select(run);
          wrap.classList.toggle("display", run.mode === "display");
        };
        wrap.classList.toggle("display", run.mode === "display");
        wrap.append(
          mf,
          mode,
          button("Inspect equation", () => select(run)),
        );
      }
      wrap.append(
        button("Remove run", () => {
          if (block.runs.length === 1) {
            notify("Keep at least one run.");
            return;
          }
          block.runs.splice(block.runs.indexOf(run), 1);
          selected = undefined;
          refresh();
          renderChats();
        }),
      );
    }
  }
}
function renderChats() {
  chats.replaceChildren();
  for (const chat of ["A", "B"] as const) {
    const panel = el("section");
    panel.setAttribute("aria-label", `Chat ${chat}`);
    panel.addEventListener("focusin", () => {
      pasteChat.value = chat;
    });
    panel.append(el("h2", `Chat ${chat}`));
    const history = el("div");
    history.className = "history";
    if (!state.session.chats[chat].length)
      history.append(el("p", "No messages yet. Compose below."));
    for (const [i, m] of state.session.chats[chat].entries()) {
      const card = el("article");
      card.dataset.messageId = m.id;
      card.append(
        el("h3", `Message ${i + 1}`),
        button("Select message", () => select(m)),
        button(`Transfer to Chat ${chat === "A" ? "B" : "A"}`, () => {
          const copy = state.transfer(m, chat === "A" ? "B" : "A");
          select(copy);
          renderChats();
          notify(
            "Structured local transfer complete. Both messages are independently editable.",
          );
        }),
      );
      renderRuns(m, card);
      history.append(card);
    }
    const composer = el("div");
    composer.className = "composer";
    composer.append(el("h3", "Compose"));
    renderRuns(state.drafts[chat], composer);
    const controls = el("div");
    controls.className = "controls";
    const pick = el("select");
    pick.setAttribute("aria-label", "Equation template");
    for (const label of Object.keys(examples)) {
      const o = el("option", label);
      pick.append(o);
    }
    controls.append(
      button("Add prose", () => {
        state.drafts[chat].blocks.at(-1)!.runs.push(textRun());
        renderChats();
      }),
      pick,
      button("Insert equation", () => {
        const r = mathRun(examples[pick.value]);
        state.drafts[chat].blocks.at(-1)!.runs.push(r, textRun());
        renderChats();
        select(r);
      }),
      button(`Send in Chat ${chat}`, () => {
        try {
          select(state.send(chat));
          renderChats();
          notify(`Message sent in Chat ${chat}.`);
        } catch (e) {
          notify((e as Error).message);
        }
      }),
    );
    composer.append(controls);
    panel.append(history, composer);
    chats.append(panel);
  }
}
renderChats();

const formatHost = el("section");
formatHost.setAttribute("aria-label", "Format Lab");
formatHost.className = "format-lab";
const openLab = button("Open Format Lab", () => {
  openLab.disabled = true;
  openLab.textContent = "Loading format adapters…";
  void import("./lab")
    .then(({ mountFormatLab }) =>
      mountFormatLab(formatHost, {
        selected: () => selected,
        commit(session, target) {
          let last: Message | undefined;
          for (const m of [...session.chats.A, ...session.chats.B])
            last = state.transfer(m, target);
          if (last) select(last);
          renderChats();
        },
      }),
    )
    .catch((error) => {
      openLab.disabled = false;
      openLab.textContent = "Open Format Lab";
      notify(`Format Lab could not load: ${String(error)}`);
    });
});
formatHost.append(
  el("h2", "Format Lab"),
  el(
    "p",
    "Test MathML, MathJSON, HTML and Markdown conversions. Adapters load when opened.",
  ),
  openLab,
);
root.append(formatHost);
