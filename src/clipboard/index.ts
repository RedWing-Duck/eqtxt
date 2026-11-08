export async function copyText(text: string): Promise<string> {
  try {
    if (!navigator.clipboard) throw Error();
    await navigator.clipboard.writeText(text);
    return "Copied text for ChatGPT.";
  } catch {
    return "Clipboard unavailable. Select and copy the preview below.";
  }
}
