import { id, textRun, type Message, type Run } from "../sdk";
/** Native text-only selection stays native. Mixed selection requires each equation in full. */
export function selectedMessage(
  body: HTMLElement,
  source: Message,
  range: Range,
): Message | undefined {
  const selectedMath = Array.from(
    body.querySelectorAll<HTMLElement>("[data-math-id]"),
  ).filter((n) => range.intersectsNode(n));
  if (!selectedMath.length) return;
  if (!body.contains(range.commonAncestorContainer))
    throw Error("Copy one message at a time with its Copy button.");
  const math = new Map(
    source.blocks
      .flatMap((b) => b.runs)
      .filter((r) => r.kind === "math")
      .map((r) => [r.id, r]),
  );
  for (const n of selectedMath) {
    const whole = document.createRange();
    whole.selectNode(n);
    if (
      range.compareBoundaryPoints(Range.START_TO_START, whole) > 0 ||
      range.compareBoundaryPoints(Range.END_TO_END, whole) < 0
    )
      throw Error(
        "Select the entire equation, or use the message Copy button.",
      );
  }
  const blocks: Message["blocks"] = [];
  for (const p of body.children) {
    const runs: Run[] = [];
    for (const n of p.childNodes) {
      if (!range.intersectsNode(n)) continue;
      if (n instanceof HTMLElement && n.dataset.mathId) {
        const r = math.get(n.dataset.mathId);
        if (r) runs.push(structuredClone(r));
      } else if (n.nodeType === Node.TEXT_NODE) {
        const start = range.startContainer === n ? range.startOffset : 0;
        const end =
          range.endContainer === n ? range.endOffset : n.textContent!.length;
        const text = n.textContent!.slice(start, end);
        if (text) runs.push({ ...textRun(), text });
      }
    }
    if (runs.length) blocks.push({ id: id(), kind: "paragraph", runs });
  }
  return blocks.length ? { id: id(), blocks } : undefined;
}
