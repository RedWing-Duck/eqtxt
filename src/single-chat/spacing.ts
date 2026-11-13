const WORD = /[\p{L}\p{N}]/u;

/** A space is needed only when a word character would otherwise touch the equation. */
export function spacesBesideMath(before: string, after: string) {
  return {
    before: WORD.test(before),
    after: WORD.test(after),
  };
}

/** A multi-word line or several blocks is a paragraph. A single word stays inline. */
export function isParagraphPaste(
  blocks: { runs: { kind: string; text?: string }[] }[],
) {
  if (blocks.length > 1) return true;
  const text =
    blocks[0]?.runs
      .filter((run) => run.kind === "text")
      .map((run) => run.text ?? "")
      .join("") ?? "";
  return /\s/.test(text);
}
