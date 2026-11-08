import {
  CUSTOM,
  EVENT_NATIVE,
  MAX_BYTES,
  bounded,
  prepare,
  recover,
  reportFor,
  type Recovery,
  type Report,
  type Representations,
} from "./representations";
import type { Message, MathRun } from "../model";
export { prepare, recover };
export type { Report, Recovery };
export function supportedCustom(): boolean {
  return (
    typeof ClipboardItem !== "undefined" &&
    typeof ClipboardItem.supports === "function" &&
    ClipboardItem.supports(CUSTOM)
  );
}
export async function writeStructured(
  content: Message | MathRun,
): Promise<Report> {
  const data = prepare(content);
  const math =
    "blocks" in content
      ? content.blocks.some((b) => b.runs.some((r) => r.kind === "math"))
      : true;
  if (!navigator.clipboard?.write || typeof ClipboardItem === "undefined")
    throw Error(
      "Structured clipboard API unavailable. Focus the clipboard fallback field and press Ctrl+C to copy prepared HTML and text.",
    );
  let types = ["text/html", "text/plain"];
  if (supportedCustom()) types.push(CUSTOM);
  const write = (keys: string[]) =>
    navigator.clipboard.write([
      new ClipboardItem(
        Object.fromEntries(
          keys.map((t) => [
            t,
            new Blob([data[t]], {
              type: t.startsWith("web ") ? t.slice(4) : t,
            }),
          ]),
        ),
      ),
    ]);
  const warnings: string[] = [];
  try {
    await write(types);
  } catch (e) {
    if (
      (e as DOMException).name !== "NotSupportedError" ||
      !types.includes(CUSTOM)
    )
      throw e;
    types = ["text/html", "text/plain"];
    warnings.push("Custom MIME rejected; copied HTML and plain text instead.");
    await write(types);
  }
  warnings.push(
    "Other applications may accept only plain text; native editability is not universal.",
  );
  return reportFor(
    "copy",
    types,
    "written representations",
    true,
    math,
    warnings,
  );
}
export async function readStructured(): Promise<Recovery> {
  if (!navigator.clipboard?.read)
    throw Error(
      "Clipboard read API unavailable. Focus the clipboard fallback field and press Ctrl+V.",
    );
  const items = await navigator.clipboard.read();
  if (items.length !== 1)
    throw Error(
      items.length
        ? "Multiple clipboard items are unsupported."
        : "Clipboard is empty.",
    );
  const item = items[0];
  try {
    const data: Representations = {};
    for (const t of [CUSTOM, EVENT_NATIVE, "text/html", "text/plain"])
      if (item.types.includes(t)) {
        const blob = await item.getType(t);
        if (blob.size > MAX_BYTES)
          throw Error("Clipboard representation exceeds 1 MB.");
        data[t] = bounded(await blob.text());
      }
    return recover(data, [...item.types]);
  } catch (error) {
    throw Object.assign(
      error instanceof Error ? error : new Error(String(error)),
      { availableTypes: [...item.types] },
    );
  }
}
export function readPaste(data: DataTransfer): Recovery {
  try {
    const content: Representations = {};
    for (const type of [CUSTOM, EVENT_NATIVE, "text/html", "text/plain"])
      if (data.types.includes(type))
        content[type] = bounded(data.getData(type));
    return recover(content, [...data.types]);
  } catch (error) {
    throw Object.assign(
      error instanceof Error ? error : new Error(String(error)),
      { availableTypes: [...data.types] },
    );
  }
}

export function writeCopy(
  event: ClipboardEvent,
  content: Message | MathRun,
): Report {
  if (!event.clipboardData) throw Error("Browser supplied no clipboard data.");
  const data = prepare(content);
  event.clipboardData.setData("text/html", data["text/html"]);
  event.clipboardData.setData("text/plain", data["text/plain"]);
  // Event custom formats vary; HTML remains the portable native carrier.
  event.preventDefault();
  return reportFor(
    "copy",
    ["text/html", "text/plain"],
    "copy event",
    true,
    "blocks" in content
      ? content.blocks.some((b) => b.runs.some((r) => r.kind === "math"))
      : true,
    [
      "HTML carries validated native data. Other applications may retain only plain text.",
    ],
  );
}
export function errorReport(
  operation: Report["operation"],
  e: unknown,
): Report {
  const message = e instanceof Error ? e.message : String(e);
  const denied =
    e instanceof DOMException &&
    ["NotAllowedError", "SecurityError"].includes(e.name);
  return {
    operation,
    availableTypes: (e as { availableTypes?: string[] })?.availableTypes ?? [],
    selectedRepresentation: "none",
    nativeStructureRecovered: false,
    fidelity: {
      textualContent: "unsupported",
      mathematicalStructure: "unsupported",
      originalSource: "unsupported",
      visualFidelity: "unsupported",
      editability: "unsupported",
    },
    warnings: [
      denied
        ? "Clipboard permission denied or user gesture required. Use the fallback field with Ctrl+C / Ctrl+V."
        : message,
    ],
  };
}
