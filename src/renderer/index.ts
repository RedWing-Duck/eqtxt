import { MathfieldElement } from "mathlive";
import { Composer } from "../single-chat/composer";
import "../single-chat/style.css";
import "../notepad/style.css";

export type EqtxtVariant = "document" | "chat";

export type EqtxtOptions = {
  /** Document has no calculator button. Chat draws it at the left of the field. */
  variant?: EqtxtVariant;
  placeholder?: string;
  /** Directory of MathLive/KaTeX woff2 files. Defaults to ./fonts/ next to the page. */
  fontsDirectory?: string;
  onChange?: () => void;
  /** Enter in the field, when set. The document build leaves this empty. */
  onSend?: () => void;
};

export type EqtxtDraft = {
  text: string;
  latex: string[];
};

export type EqtxtHandle = {
  getDraft(): EqtxtDraft;
  focus(): void;
  /** Removes the field and its chat button. The page stylesheet stays. */
  destroy(): void;
};

/**
 * Attach the shared EQtxt math editor to an empty div.
 * The behavior lives in src/single-chat/composer.ts. This is the drop-in entry.
 */
export function attachEqtxt(element: HTMLElement, options: EqtxtOptions = {}): EqtxtHandle {
  if (!(element instanceof HTMLDivElement)) {
    throw new Error("attachEqtxt expects a div.");
  }
  const fonts = new URL(options.fontsDirectory ?? "./fonts/", document.baseURI);
  if (!fonts.pathname.endsWith("/")) fonts.pathname += "/";
  MathfieldElement.fontsDirectory = fonts.href;
  MathfieldElement.soundsDirectory = null;
  element.classList.add("composer");
  element.dataset.notepad = "true";
  element.dataset.placeholder = options.placeholder ?? "Write…";
  element.dataset.empty = "true";
  if (options.variant === "chat") element.dataset.eqtxtGutter = "true";
  const composer = new Composer(
    element,
    () => {
      element.dataset.empty = String(!composer.document.blocks.some((block) =>
        block.runs.some((run) => run.kind === "math" || (run.kind === "text" && run.text.trim())),
      ));
      options.onChange?.();
    },
    () => {},
    () => {},
    () => options.onSend?.(),
  );
  return {
    getDraft: () => draftOf(composer),
    focus: () => element.focus(),
    destroy() {
      element.replaceChildren();
      const button = element.previousElementSibling;
      if (button instanceof HTMLButtonElement && button.classList.contains("math-gutter-toggle")) {
        button.remove();
      }
      document.querySelectorAll(".math-caret").forEach((node) => node.remove());
    },
  };
}

function draftOf(composer: Composer): EqtxtDraft {
  const latex: string[] = [];
  const lines: string[] = [];
  for (const block of composer.document.blocks) {
    const parts: string[] = [];
    for (const run of block.runs) {
      if (run.kind === "math") {
        latex.push(run.source);
        parts.push(`$${run.source}$`);
      } else parts.push(run.text);
    }
    lines.push(parts.join(""));
  }
  return { text: lines.join("\n"), latex };
}
