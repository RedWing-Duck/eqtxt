import { exportMarkdownDocument, importMarkdownDocument } from "../formats/markdown";
import { exportTypst, importTypst } from "../formats/typst";
import { decodeDocx } from "../documents/docx";
import { message, type Message } from "../sdk";
import type { SourceFile } from "./store";

export async function openDocument(file: File): Promise<{ document: Message; source?: SourceFile }> {
  return openBytes(file.name, new Uint8Array(await file.arrayBuffer()));
}

export function docxToMessage(bytes: Uint8Array): Message {
  return decodeDocx(bytes).chats.A[0] ?? message();
}

export function openBytes(name: string, bytes: Uint8Array): { document: Message; source?: SourceFile } {
  const dot = name.lastIndexOf(".");
  const extension = dot === -1 ? "" : name.slice(dot + 1).toLowerCase();
  if (extension === "docx")
    return { document: docxToMessage(bytes) };
  if (extension !== "md" && extension !== "typ")
    throw Error("Choose a .docx, .md, or .typ file.");
  const raw = new TextDecoder().decode(bytes);
  const document = extension === "md" ? importMarkdownDocument(raw) : importTypst(raw);
  return {
    document,
    source: {
      format: extension,
      raw,
      baseline: sourceContent(document),
    },
  };
}

export function exportSource(document: Message, format: "md" | "typ") {
  return format === "md" ? exportMarkdownDocument(document) : exportTypst(document);
}

// Compare the parts that the source exporters represent. IDs, metadata and
// editor-only formatting can change without changing the source.
function sourceContent(document: Message) {
  return JSON.stringify(document.blocks.map(({ heading, runs }) => {
    const content: (string | { latex: string; mode: string })[] = [];
    for (const run of runs) {
      if (run.kind === "math") content.push({ latex: run.source, mode: run.mode });
      else if (run.text) {
        const previous = content.at(-1);
        if (typeof previous === "string") content[content.length - 1] = previous + run.text;
        else content.push(run.text);
      }
    }
    return { heading, content };
  }));
}

export function exportText(document: Message, source?: SourceFile): string {
  if (source)
    return sourceContent(document) === source.baseline
      ? source.raw : exportSource(document, source.format);
  return document.blocks.map((block) =>
    block.runs.map((run) => run.kind === "text" ? run.text : `$${run.source}$`).join(""),
  ).join("\n\n");
}

export function downloadFile(name: string, data: BlobPart, mime: string) {
  const url = URL.createObjectURL(new Blob([data], { type: mime }));
  const link = document.createElement("a");
  link.download = name;
  link.href = url;
  document.body.append(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 30_000);
}
