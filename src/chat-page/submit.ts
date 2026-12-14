import { copyAsText } from "../clipboard/representations";
import { transfer, type Message } from "../model";
import { hasContent } from "../single-chat/document";

export function createSubmission(
  composer: { readonly document: Message; clear(): void },
  ask: (doc: Message) => Promise<string>,
  showUser: (doc: Message) => void,
  showReply: (text: string) => void,
  setBusy: (busy: boolean) => void,
) {
  let busy = false;
  return async function submit() {
    if (busy || !hasContent(composer.document)) return;
    const doc = transfer(composer.document);
    if (!copyAsText(doc, "dollars").trim()) return;
    busy = true;
    setBusy(true);
    showUser(doc);
    composer.clear();
    let text: string;
    try {
      text = await ask(doc);
    } catch {
      text = "Could not reach the model. Please try again.";
    } finally {
      busy = false;
      setBusy(false);
    }
    showReply(text);
  };
}
