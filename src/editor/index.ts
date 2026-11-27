import { MathfieldElement } from "mathlive";
import type { MathRun } from "../model";
MathfieldElement.fontsDirectory = "/fonts";
MathfieldElement.soundsDirectory = null;
MathfieldElement.computeEngine = null;

/**
 * WebKit lays out MathLive's inline-table vertical lists on a higher baseline
 * than Chromium. Nested radicals and fractions then pile on top of each other.
 * Middle alignment puts the two engines on the same edges.
 *
 * The empty-denominator box overlaps the bar unless it is nudged down. That
 * nudge must not apply to a finished digit: relative positioning paints
 * outside the math field, and a reading bubble then clips the glyph.
 */
export function syncMathLayout(mf: MathfieldElement) {
  const openSlot = !mf.readOnly && mf.value.includes("\\placeholder");
  mf.toggleAttribute("data-eqtxt-denom-slot", openSlot);
  const root = mf.shadowRoot;
  if (!root || root.querySelector("[data-eqtxt-layout]")) return;
  const style = document.createElement("style");
  style.dataset.eqtxtLayout = "true";
  // WebKit's inline-table baseline sits on the under-limit, so lim is raised
  // and t→∞ lands on the text line. Shifting a two-row operator list by 0.64em
  // puts the operator back on the surrounding baseline. Chromium already does.
  const webKit =
    /\bAppleWebKit\b/.test(navigator.userAgent) && !/\b(?:Chrome|Chromium|Edg)\b/.test(navigator.userAgent);
  style.textContent = [
    ".ML__mfrac .ML__vlist-t,",
    ".ML__sqrt .ML__vlist-t,",
    ".ML__sqrt-sign .ML__vlist-t,",
    ".ML__delim-mult .ML__vlist-t,",
    ".ML__left-right .ML__vlist-t,",
    ".ML__op-symbol .ML__vlist-t,",
    ".ML__accent .ML__vlist-t{",
    "vertical-align:middle !important}",
    webKit ? ".ML__op-group .ML__vlist-t2{vertical-align:-0.64em !important}" : "",
    // \boxed is an absolutely positioned frame at left:0 with width 100%.
    // Its left rule sits on the content clip and disappears at device scale 2.
    ".ML__content{overflow:visible !important}",
    ".ML__box{left:0.08em !important;width:calc(100% - 0.16em) !important}",
    ":host([data-eqtxt-denom-slot]) .ML__mfrac .ML__vlist > span:first-child .ML__cmr,",
    ":host([data-eqtxt-denom-slot]) .ML__mfrac .ML__vlist > span:first-child .ML__placeholder{",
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
  syncMathLayout(mf);
  mf.addEventListener("mount", () => syncMathLayout(mf));
  mf.addEventListener("focus", select);
  mf.addEventListener("input", () => {
    run.source = mf.getValue();
    run.metadata.edited = true;
    syncMathLayout(mf);
    change();
  });
  return mf;
}
