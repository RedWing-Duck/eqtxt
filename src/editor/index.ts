import { MathfieldElement } from "mathlive";
import type { MathRun } from "../model";
MathfieldElement.fontsDirectory = "/fonts";
MathfieldElement.soundsDirectory = null;
MathfieldElement.computeEngine = null;

/**
 * WebKit lays out MathLive's inline-table vertical lists on a higher baseline
 * than Chromium. Nested radicals and fractions then pile on top of each other.
 * Middle alignment puts the two engines on the same edges.
 */
function alignMathVerticalLists(mf: MathfieldElement) {
  const root = mf.shadowRoot;
  if (!root || root.querySelector("[data-eqtxt-layout]")) return;
  const style = document.createElement("style");
  style.dataset.eqtxtLayout = "true";
  style.textContent = [
    ".ML__mfrac .ML__vlist-t,",
    ".ML__sqrt .ML__vlist-t,",
    ".ML__sqrt-sign .ML__vlist-t,",
    ".ML__delim-mult .ML__vlist-t,",
    ".ML__left-right .ML__vlist-t,",
    ".ML__op-symbol .ML__vlist-t,",
    ".ML__accent .ML__vlist-t{",
    "vertical-align:middle !important}",
    ".ML__mfrac .ML__vlist > span:first-child .ML__cmr,",
    ".ML__mfrac .ML__vlist > span:first-child .ML__placeholder{",
    "display:inline-block;",
    "line-height:1;",
    "position:relative;",
    "top:0.28em;",
    "}",
  ].join("");
  root.append(style);
}

export function field(run: MathRun, change: () => void, select: () => void) {
  const mf = new MathfieldElement();
  mf.setAttribute("aria-label", "Equation");
  mf.mathVirtualKeyboardPolicy = "manual";
  mf.value = run.source;
  alignMathVerticalLists(mf);
  mf.addEventListener("mount", () => alignMathVerticalLists(mf));
  mf.addEventListener("focus", select);
  mf.addEventListener("input", () => {
    run.source = mf.getValue();
    run.metadata.edited = true;
    change();
  });
  return mf;
}
