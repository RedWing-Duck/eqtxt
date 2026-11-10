import { encodeDocx, decodeDocx } from "../documents/docx";
import { emptySession, message, type Message } from "../sdk";

export function messageToDocx(document: Message): Uint8Array {
  const session = emptySession();
  session.chats.A = [structuredClone(document)];
  return encodeDocx(session);
}

export function docxToMessage(bytes: Uint8Array): Message {
  const session = decodeDocx(bytes);
  return session.chats.A[0] ?? message();
}

function bytesToBase64(bytes: Uint8Array) {
  let text = "";
  const chunk = 0x8000;
  for (let index = 0; index < bytes.length; index += chunk)
    text += String.fromCharCode(...bytes.subarray(index, index + chunk));
  return btoa(text);
}

function base64ToBytes(value: string) {
  const binary = atob(value);
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index += 1)
    bytes[index] = binary.charCodeAt(index);
  return bytes;
}

type OfficeResult = { ok: boolean; op: "open" | "save"; data?: string; error?: string };

export function officeBridge() {
  const handler = (
    window as unknown as {
      webkit?: { messageHandlers?: { eqtxt?: { postMessage: (value: string) => void } } };
    }
  ).webkit?.messageHandlers?.eqtxt;
  return handler ?? null;
}

export function requestOfficeFile(
  op: "open" | "save",
  document?: Message,
): Promise<OfficeResult> {
  const bridge = officeBridge();
  if (!bridge)
    return Promise.reject(Error("Open and Save are available in the EQtxt window."));
  const payload = op === "save" ? `save:${bytesToBase64(messageToDocx(document!))}` : "open";
  return new Promise((resolve, reject) => {
    const previous = (
      window as unknown as { eqtxtOfficeResult?: (result: OfficeResult) => void }
    ).eqtxtOfficeResult;
    (window as unknown as { eqtxtOfficeResult?: (result: OfficeResult) => void }).eqtxtOfficeResult =
      (result) => {
        (window as unknown as { eqtxtOfficeResult?: (result: OfficeResult) => void }).eqtxtOfficeResult =
          previous;
        if (!result.ok) reject(Error(result.error || "cancelled"));
        else resolve(result);
      };
    bridge.postMessage(payload);
  });
}

export function messageFromOfficeResult(result: OfficeResult): Message {
  if (!result.data) throw Error("The Word file was empty.");
  return docxToMessage(base64ToBytes(result.data));
}
