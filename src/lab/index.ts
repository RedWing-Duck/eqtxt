import {
  createPresentationRegistry,
  formatOptions,
} from "../formats/presentation";
import { field } from "../editor";
import { copyText } from "../clipboard";
import type { Message, MathRun, Session, ContentKind, Outcome } from "../sdk";
export function mountFormatLab(
  host: HTMLElement,
  callbacks: {
    selected: () => Message | MathRun | undefined;
    commit: (s: Session, to: "A" | "B") => void;
  },
) {
  const registry = createPresentationRegistry();
  const el = <K extends keyof HTMLElementTagNameMap>(tag: K, text?: string) => {
    const n = document.createElement(tag);
    if (text) n.textContent = text;
    return n;
  };
  const button = (label: string, action: () => void) => {
    const n = el("button", label);
    n.type = "button";
    n.onclick = action;
    return n;
  };
  const format = el("select");
  format.setAttribute("aria-label", "Format Lab format");
  for (const adapter of formatOptions) {
    const o = el("option", adapter.id);
    o.value = adapter.id;
    format.append(o);
  }
  const source = el("textarea");
  source.setAttribute("aria-label", "Format input");
  source.rows = 8;
  source.placeholder = "Paste external format text, or upload a file.";
  const output = el("textarea");
  output.setAttribute("aria-label", "Format output");
  output.readOnly = true;
  output.rows = 8;
  const recovered = el("textarea");
  recovered.readOnly = true;
  recovered.setAttribute("aria-label", "Recovered source");
  const summary = el("output");
  summary.setAttribute("aria-label", "Format conversion report");
  summary.className = "clipboard-report";
  const status = el(
    "p",
    "Choose a format. MathML/MathJSON exports need one selected equation; HTML/Markdown accept mixed messages.",
  );
  status.setAttribute("aria-live", "polite");
  const preview = el("div");
  preview.setAttribute("aria-label", "Format import preview");
  preview.className = "format-preview";
  const target = el("select");
  target.setAttribute("aria-label", "Format import chat");
  for (const chat of ["A", "B"]) {
    const o = el("option", `Chat ${chat}`);
    o.value = chat;
    target.append(o);
  }
  let candidate: Session | undefined;
  let revision = 0;
  let encoded = false;
  const invalidate = () => {
    revision++;
    candidate = undefined;
    commit.disabled = true;
    preview.replaceChildren();
    recovered.value = "";
  };
  const report = (direction: string, result: Outcome<unknown>) => {
    summary.textContent = JSON.stringify(
      {
        adapter: format.value,
        direction,
        ...(result.ok
          ? { ok: true, report: result.report }
          : { ok: false, errors: result.errors, report: result.report }),
      },
      null,
      2,
    );
    status.textContent = result.ok
      ? `${direction} successful. Review fidelity before using the result.`
      : result.errors.map((e) => `${e.code}: ${e.message}`).join("; ");
  };
  const ready = (action: () => void) => () => {
    if (format.value !== "mathjson" || registry.get("mathjson").ok) {
      action();
      return;
    }
    status.textContent = "Loading MathJSON semantic converter…";
    format.disabled =
      exportButton.disabled =
      importButton.disabled =
      upload.disabled =
        true;
    source.readOnly = true;
    void import("../formats/mathjson")
      .then(({ mathjsonAdapter }) => {
        const registered = registry.register(mathjsonAdapter);
        if (!registered.ok)
          throw Error(registered.errors.map((e) => e.message).join("; "));
        action();
      })
      .catch((error) => {
        status.textContent = `MathJSON could not load: ${String(error)}`;
        invalidate();
      })
      .finally(() => {
        format.disabled =
          exportButton.disabled =
          importButton.disabled =
          upload.disabled =
            false;
        source.readOnly = false;
      });
  };
  const exportButton = button(
    "Export selected",
    ready(() => {
      const content = callbacks.selected();
      if (!content) {
        status.textContent =
          "Select a message or Inspect equation in a chat first.";
        return;
      }
      const kind: ContentKind = "blocks" in content ? "message" : "math";
      const r = registry.export(format.value, kind, format.value, content);
      report("export", r);
      encoded = r.ok;
      output.value = r.ok ? r.value : "";
      copy.disabled = download.disabled = !encoded;
    }),
  );
  const importButton = button(
    "Preview import",
    ready(() => {
      invalidate();
      const r = registry.import(format.value, format.value, source.value);
      report("import", r);
      if (!r.ok) return;
      candidate = r.value;
      for (const m of [...candidate.chats.A, ...candidate.chats.B])
        for (const block of m.blocks) {
          const p = el("div");
          p.className = "runs";
          for (const run of block.runs) {
            if (run.kind === "text") p.append(el("span", run.text));
            else {
              const wrap = el("div");
              const mf = field(
                run,
                () => {},
                () => {},
              );
              mf.readOnly = true;
              wrap.append(
                mf,
                button("Inspect recovered equation", () => {
                  recovered.value = run.source;
                }),
              );
              p.append(wrap);
            }
          }
          preview.append(p);
        }
      if (!preview.childNodes.length)
        preview.append(el("p", "Valid empty document: no messages to insert."));
      commit.disabled = !candidate.chats.A.length && !candidate.chats.B.length;
    }),
  );
  const commit = button("Import into chat", () => {
    if (!candidate) return;
    callbacks.commit(candidate, target.value as "A" | "B");
    status.textContent = `Imported validated content into Chat ${target.value}. Existing messages and drafts are preserved.`;
    invalidate();
  });
  commit.disabled = true;
  const copy = button("Copy format output", () => {
    if (encoded)
      void copyText(output.value).then((s) => {
        status.textContent = s;
        output.focus();
        output.select();
      });
  });
  copy.disabled = true;
  const download = button("Download format output", () => {
    if (!encoded) return;
    const a = el("a");
    const descriptor = formatOptions.find((a) => a.id === format.value)!;
    const url = URL.createObjectURL(
      new Blob([output.value], { type: descriptor.mimeTypes[0] }),
    );
    a.href = url;
    a.download = `mathbridge${descriptor.fileExtensions[0]}`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  });
  download.disabled = true;
  const upload = el("input");
  upload.type = "file";
  upload.accept = ".mml,.xml,.mathjson,.json,.html,.htm,.md,.markdown";
  upload.setAttribute("aria-label", "Upload format input");
  upload.onchange = async () => {
    const f = upload.files?.[0];
    if (!f) return;
    invalidate();
    if (f.size > 1_000_000) {
      status.textContent = "Format input exceeds 1 MB.";
      return;
    }
    const expectedRevision = revision;
    const loaded = await f.text();
    if (revision !== expectedRevision) return;
    source.value = loaded;
    invalidate();
    status.textContent = "File loaded. Press Preview import to validate.";
    upload.value = "";
  };
  source.oninput = () => {
    invalidate();
    status.textContent =
      "Input changed. Preview import again before committing.";
  };
  format.onchange = () => {
    invalidate();
    encoded = false;
    output.value = "";
    copy.disabled = download.disabled = true;
    summary.textContent = "";
    status.textContent = "Format changed. Run an explicit import or export.";
  };
  host.replaceChildren(
    el("h2", "Format Lab"),
    format,
    status,
    exportButton,
    output,
    copy,
    download,
    el("h3", "Import external content"),
    source,
    upload,
    importButton,
    preview,
    recovered,
    target,
    commit,
    el("h3", "Conversion fidelity"),
    summary,
  );
}
