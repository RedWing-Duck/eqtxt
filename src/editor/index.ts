import { MathfieldElement } from "mathlive";
import type { MathRun } from "../model";
MathfieldElement.fontsDirectory = "/fonts";
MathfieldElement.soundsDirectory = null;
MathfieldElement.computeEngine = null;
export function field(run: MathRun, change: () => void, select: () => void) {
  const mf = new MathfieldElement();
  mf.setAttribute("aria-label", "Equation");
  mf.mathVirtualKeyboardPolicy = "manual";
  mf.value = run.source;
  mf.addEventListener("focus", select);
  mf.addEventListener("input", () => {
    run.source = mf.getValue();
    run.metadata.edited = true;
    change();
  });
  return mf;
}
