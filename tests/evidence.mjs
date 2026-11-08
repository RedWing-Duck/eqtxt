import { mkdirSync } from "node:fs";
import { join } from "node:path";
/** Historical evidence is immutable. Opt into a phase-specific output directory. */
export function evidencePath(name) {
  const root = process.env.MATHBRIDGE_EVIDENCE_DIR ?? "test-results/evidence";
  mkdirSync(root, { recursive: true });
  return join(root, name);
}
