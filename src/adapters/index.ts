/** Compatibility facade for Phase 0/1 callers. Public typed contract: ../sdk. */
import {
  createDefaultRegistry,
  type Content,
  type ContentKind,
  type Session,
  type Outcome,
} from "../sdk";
export { asText } from "../sdk/builtins";
export type { Content } from "../model";
export interface Result<T> {
  value: T;
  warnings: string[];
  fidelity: "lossless" | "text-fallback";
}
export interface Adapter {
  id: string;
  version: string;
  directions: readonly string[];
  input: readonly string[];
  output: readonly string[];
  export(content: Content): Result<string>;
  import?(source: string): Result<Session>;
}
const sdk = createDefaultRegistry();
function unwrap<T>(r: Outcome<T>, native: boolean): Result<T> {
  if (!r.ok)
    throw Error(r.errors.map((e) => `${e.path}: ${e.message}`).join("; "));
  return {
    value: r.value,
    warnings: r.report.warnings.map((w) => w.message),
    fidelity: native ? "lossless" : "text-fallback",
  };
}
export const eqtxt: Adapter = {
  id: "eqtxt-json",
  version: "1.0.0",
  directions: ["import", "export"],
  input: ["session", "json"],
  output: ["json", "session"],
  export(c) {
    return unwrap(sdk.export("eqtxt-json", "session", "eqtxt-json", c), true);
  },
  import(source) {
    return unwrap(sdk.import("eqtxt-json", "eqtxt-json", source), true);
  },
};
export const chatgpt: Adapter = {
  id: "chatgpt-text",
  version: "1.0.0",
  directions: ["export"],
  input: ["session", "message", "math"],
  output: ["text/plain"],
  export(c) {
    const kind: ContentKind =
      "chats" in c ? "session" : "blocks" in c ? "message" : "math";
    return unwrap(sdk.export("chatgpt-text", kind, "chatgpt-text", c), false);
  },
};
export const registry: ReadonlyMap<string, Adapter> = new Map(
  [eqtxt, chatgpt].map((a) => [a.id, a]),
);
