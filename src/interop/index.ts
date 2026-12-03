import "./style.css";
import {
  recognize,
  createRecognitionRegistry,
  type Source,
} from "../recognition";
import { docxAdapter, DOCX_MIME } from "../documents";
import {
  exportBinary,
  id,
  type Session,
  type MathRun,
  type Message,
} from "../sdk";
import { field } from "../editor";
import { writeStructured } from "../clipboard/interop";
import { copyText } from "../clipboard";
import { readBrowserRepresentations, pasteRepresentations } from "./clipboard";
document.title = "EQtxt — Interoperability Lab";
const host = document.querySelector<HTMLDivElement>("#app")!;
function el<K extends keyof HTMLElementTagNameMap>(tag: K, text?: string) {
  const e = document.createElement(tag);
  if (text) e.textContent = text;
  return e;
}
function button(label: string, action: () => void) {
  const b = el("button", label);
  b.type = "button";
  b.onclick = action;
  return b;
}
function area(label: string) {
  const t = el("textarea");
  t.setAttribute("aria-label", label);
  t.rows = 4;
  return t;
}
const header = el("header");
header.append(
  el("h1", "EQtxt — Interoperability Lab"),
  el(
    "p",
    "Inspect local content, recover editable mathematics, and compare what each format retains.",
  ),
);
for (const [url, label] of [
  ["/chat", "Chat demo"],
  ["/", "Development & Format Lab"],
]) {
  const a = el("a", label);
  a.href = url;
  header.append(a);
}
const privacy = el(
  "p",
  "Files stay in this browser. Native Office equations can be generated and checked structurally; Microsoft Word editability is NOT YET VERIFIED.",
);
privacy.className = "notice";
const status = el("p", "Choose a local document or inspect the clipboard.");
status.role = "status";
const inputs = el("section");
inputs.setAttribute("aria-label", "Input sources");
inputs.append(el("h2", "Bring in content"));
const file = el("input");
file.type = "file";
file.accept =
  ".docx,.mml,.xml,.html,.htm,.md,.markdown,.json,.mathjson,.txt,.tex,.eqtxt,.omml";
file.setAttribute("aria-label", "Open document");
const paste = button("Paste / Inspect", () => {
  void readBrowserRepresentations()
    .then(inspect)
    .catch((e) => say(`${String(e)} Use Keyboard paste with Ctrl+V.`));
});
const keyboard = area("Keyboard paste");
keyboard.placeholder =
  "Focus here and press Ctrl+V if browser clipboard access is restricted.";
keyboard.addEventListener("paste", (e) => {
  if (!e.clipboardData) return;
  e.preventDefault();
  try {
    void inspect(pasteRepresentations(e.clipboardData));
  } catch (err) {
    say(String(err));
  }
});
const source = area("External source");
source.placeholder = "Or enter explicit source locally.";
const hint = el("select");
hint.setAttribute("aria-label", "Source format");
for (const [value, label] of [
  ["", "Auto / literal text"],
  ["latex", "LaTeX equation (explicit)"],
  ["markdown", "Markdown with math"],
  ["mathml", "Presentation MathML"],
  ["mathjson", "MathJSON"],
  ["html", "Supported HTML"],
  ["omml", "OMML equation XML"],
]) {
  const o = el("option", label);
  o.value = value;
  hint.append(o);
}
const inspectText = button("Inspect source", () => {
  void inspect({
    channel: "clipboard",
    data: { "text/plain": source.value },
    types: ["text/plain"],
    ...(hint.value ? { hint: hint.value } : {}),
  });
});
inputs.append(file, paste, keyboard, source, hint, inspectText);
const results = el("section");
results.setAttribute("aria-label", "Recognition");
const report = el("pre", "No input inspected.");
report.setAttribute("aria-label", "Recognition report");
results.append(el("h2", "What was recognized"), report);
const preview = el("section");
preview.setAttribute("aria-label", "Recovered document");
preview.append(el("h2", "Editable preview"));
const content = el("div");
content.className = "document-preview";
const current = area("Current LaTeX source");
current.readOnly = true;
const original = area("Original representation");
original.readOnly = true;
const metadata = el("pre");
metadata.setAttribute("aria-label", "Source provenance");
const commit = button("Use recovered document", () => {
  if (!doc) return;
  doc = structuredClone(doc);
  active = true;
  render();
  say("Recovered document loaded locally. Edit it or export a representation.");
  refresh();
});
commit.disabled = true;
preview.append(
  content,
  commit,
  el("h3", "Selected equation source"),
  current,
  original,
  metadata,
);
const exportsPanel = el("section");
exportsPanel.setAttribute("aria-label", "Export");
exportsPanel.append(el("h2", "Take it elsewhere"));
const formats = el("select");
formats.setAttribute("aria-label", "Export format");
for (const [value, label] of [
  ["eqtxt-json", "EQtxt native (.eqtxt)"],
  ["docx", "Word DOCX — native Office equations (subset)"],
  ["latex", "LaTeX — selected equation"],
  ["mathml", "MathML — selected equation"],
  ["markdown", "Markdown — document"],
  ["html", "HTML — document"],
  ["mathjson", "MathJSON — selected equation"],
  ["omml", "OMML XML — selected equation"],
]) {
  const o = el("option", label);
  o.value = value;
  formats.append(o);
}
const convert = button("Prepare export", () => {
  void prepareExport();
});
const download = button("Download export", () => {
  if (!encoded) return;
  const a = el("a");
  const url = URL.createObjectURL(
    new Blob([encoded.bytes.slice().buffer as ArrayBuffer], {
      type: encoded.mime,
    }),
  );
  a.href = url;
  a.download = encoded.name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
});
const copy = button("Copy export text", () => {
  if (encoded?.text) void copyText(encoded.text).then(say);
});
const copyNative = button("Copy recovered document", () => {
  if (!doc || !active) return;
  const m: Message = {
    id: id(),
    blocks: [...doc.chats.A, ...doc.chats.B].flatMap((m) =>
      structuredClone(m.blocks),
    ),
  };
  if (!m.blocks.length) {
    say("Document has no messages to copy.");
    return;
  }
  void writeStructured(m)
    .then(() =>
      say(
        "Copied native document through the system clipboard. Paste in the Chat demo.",
      ),
    )
    .catch((e) => say(String(e)));
});
const output = area("Export preview");
output.readOnly = true;
output.rows = 7;
const exportReport = el("pre");
exportReport.setAttribute("aria-label", "Export fidelity");
exportsPanel.append(
  formats,
  convert,
  download,
  copy,
  copyNative,
  output,
  exportReport,
);
host.append(header, privacy, status, inputs, results, preview, exportsPanel);
let doc: Session | undefined,
  selected: MathRun | undefined,
  active = false,
  revision = 0;
let encoded:
  { bytes: Uint8Array; mime: string; name: string; text?: string } | undefined;
const registry = createRecognitionRegistry();
Object.defineProperty(content, "document", {
  get: () => doc && structuredClone(doc),
});
function say(text: string) {
  status.textContent = text;
}
function invalidate() {
  encoded = undefined;
  download.disabled = copy.disabled = true;
  output.value = "";
  exportReport.textContent = "";
}
function refresh() {
  convert.disabled = copyNative.disabled = !doc || !active;
  commit.disabled = !doc || active;
}
function select(run: MathRun) {
  selected = run;
  current.value = run.source;
  original.value =
    run.alternates?.find((a) => a.format === "omml")?.source ??
    run.alternates?.[0]?.source ??
    run.metadata.originalSource;
  metadata.textContent = JSON.stringify(
    {
      id: run.id,
      mode: run.mode,
      metadata: run.metadata,
      originalSourceExplanation: run.metadata.origin.includes("generated-latex")
        ? "Original notation was unavailable. originalSource is generated LaTeX; external source is retained separately."
        : "Original source retained where supplied.",
    },
    null,
    2,
  );
}
function render() {
  selected = undefined;
  content.replaceChildren();
  current.value = original.value = "";
  metadata.textContent = "";
  if (!doc) return;
  let shown = 0;
  for (const m of [...doc.chats.A, ...doc.chats.B])
    for (const b of m.blocks) {
      const p = el("div");
      p.className = "document-paragraph";
      for (const r of b.runs) {
        if (r.kind === "text") p.append(document.createTextNode(r.text));
        else {
          if (++shown > 64) continue;
          const wrap = el("span");
          wrap.className =
            r.mode === "display" ? "equation own-line" : "equation";
          const mf = field(
            r,
            () => {
              invalidate();
              select(r);
              say(
                "Equation edited. Imported provenance remains available. Prepare export again.",
              );
            },
            () => select(r),
          );
          const mode = el("select");
          mode.setAttribute("aria-label", "Equation layout");
          for (const [v, l] of [
            ["inline", "Inline"],
            ["display", "Own line"],
          ]) {
            const o = el("option", l);
            o.value = v;
            mode.append(o);
          }
          mode.value = r.mode;
          mode.onchange = () => {
            r.mode = mode.value as "inline" | "display";
            wrap.classList.toggle("own-line", r.mode === "display");
            select(r);
            invalidate();
            say("Layout changed; mathematical source is unchanged.");
          };
          const choose = button("Select equation", () => select(r));
          wrap.append(mf, mode, choose);
          p.append(wrap);
          if (!selected) select(r);
        }
      }
      content.append(p);
    }
  if (shown > 64)
    content.append(
      el(
        "p",
        `Preview shows the first 64 of ${shown} equations to bound memory. Complete recovered content remains available for export.`,
      ),
    );
}
async function inspect(input: Source) {
  const ticket = ++revision;
  say("Inspecting locally…");
  const outcome = await recognize(input);
  if (ticket !== revision) return;
  const { document: recovered, ...description } = outcome;
  report.textContent = JSON.stringify(
    {
      ...description,
      detected: description.detected === "mathbridge-native"
        ? "EQtxt native"
        : description.detected,
    },
    null,
    2,
  );
  if (outcome.errors.length) {
    say(outcome.errors.map((e) => `${e.code}: ${e.message}`).join("; "));
    return;
  }
  if (!recovered) {
    say(
      "Representation recognized, but no editable document was recovered. Existing preview retained.",
    );
    return;
  }
  doc = structuredClone(recovered);
  active = false;
  invalidate();
  render();
  refresh();
  say(
    `${outcome.equations} mathematical object(s) recovered. Review the preview, then use the document before exporting.`,
  );
}
file.onchange = async () => {
  const f = file.files?.[0];
  if (!f) return;
  if (f.size > 4_000_000) {
    say("File exceeds 4 MB. Existing preview retained.");
    return;
  }
  const ticket = ++revision;
  try {
    const data = new Uint8Array(await f.arrayBuffer());
    if (ticket !== revision) return;
    await inspect({ channel: "file", name: f.name, data });
  } catch (e) {
    say(`File read failed: ${String(e)}`);
  } finally {
    file.value = "";
  }
};
formats.onchange = invalidate;
async function prepareExport() {
  if (!doc || !active) return;
  const ticket = revision;
  const format = formats.value;
  invalidate();
  try {
    if (format === "docx") {
      const out = exportBinary(docxAdapter, doc, "session");
      exportReport.textContent = JSON.stringify(out.report, null, 2);
      if (!out.ok)
        throw Error(
          out.errors.map((e) => `${e.code}: ${e.message}`).join("; "),
        );
      encoded = { bytes: out.value, mime: DOCX_MIME, name: "eqtxt.docx" };
      output.value = `DOCX ZIP: ${out.value.length} bytes. Contains native OMML, not equation images. Structure checked locally. Microsoft Word editability NOT YET VERIFIED.`;
    } else {
      const equationOnly = ["latex", "mathml", "mathjson", "omml"].includes(
        format,
      );
      if (equationOnly && !selected)
        throw Error("Select an equation for this export format.");
      if (format === "mathjson" && !registry.get("mathjson").ok) {
        say("Loading optional semantic converter…");
        const { mathjsonAdapter } = await import("../formats/mathjson");
        registry.register(mathjsonAdapter);
        if (ticket !== revision || format !== formats.value) return;
      }
      const out = registry.export(
        format,
        equationOnly ? "math" : "session",
        format,
        equationOnly ? selected! : doc,
      );
      exportReport.textContent = JSON.stringify(out.report, null, 2);
      if (!out.ok)
        throw Error(
          out.errors.map((e) => `${e.code}: ${e.message}`).join("; "),
        );
      const spec = registry.get(format);
      if (!spec.ok) throw Error("Missing adapter.");
      encoded = {
        bytes: new TextEncoder().encode(out.value),
        mime: spec.value.mimeTypes[0] ?? "text/plain",
        name: `eqtxt${spec.value.fileExtensions[0] ?? ".txt"}`,
        text: out.value,
      };
      output.value = out.value;
    }
    download.disabled = false;
    copy.disabled = !encoded.text;
    say("Export prepared. Review its fidelity report.");
  } catch (e) {
    say(`Export failed: ${String(e)}`);
  }
}
invalidate();
refresh();
