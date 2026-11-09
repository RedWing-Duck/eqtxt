const WORD = /[\p{L}\p{N}]/u;

/** A space is needed only when a word character would otherwise touch the equation. */
export function spacesBesideMath(before: string, after: string) {
  return {
    before: WORD.test(before),
    after: WORD.test(after),
  };
}
