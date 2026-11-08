import { CUSTOM, EVENT_NATIVE, bounded } from "../clipboard/representations";
const known = [
  CUSTOM,
  EVENT_NATIVE,
  "text/html",
  "text/plain",
  "application/mathml+xml",
  "application/x-latex",
];
export async function readBrowserRepresentations() {
  if (!navigator.clipboard?.read)
    throw Error(
      "Clipboard reading unavailable. Focus Keyboard paste and press Ctrl+V.",
    );
  const items = await navigator.clipboard.read();
  if (items.length !== 1)
    throw Error("Exactly one clipboard item is supported.");
  const item = items[0],
    data: Record<string, string> = Object.create(null);
  for (const type of known)
    if (item.types.includes(type)) {
      const blob = await item.getType(type);
      if (blob.size > 1_000_000)
        throw Error("Clipboard representation exceeds 1 MB.");
      data[type] = bounded(await blob.text());
    }
  return { channel: "clipboard" as const, data, types: [...item.types] };
}
export function pasteRepresentations(clipboard: DataTransfer) {
  const data: Record<string, string> = Object.create(null);
  for (const type of known)
    if (clipboard.types.includes(type))
      data[type] = bounded(clipboard.getData(type));
  return {
    channel: "clipboard" as const,
    data,
    types: [
      ...new Set([
        ...clipboard.types,
        ...Array.from(clipboard.items)
          .map((item) => item.type)
          .filter(Boolean),
      ]),
    ],
  };
}
