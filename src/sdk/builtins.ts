import {
  parseSession,
  validateContent,
  type Content,
  type ContentKind,
} from "../model";
import type { Adapter, ConversionReport } from "./types";
import { fromErrors, success, failure } from "./results";
import { fidelity } from "./fidelity";
export function asText(content: Content): string {
  if ("chats" in content)
    return (["A", "B"] as const)
      .map((k) => `Chat ${k}\n` + content.chats[k].map(asText).join("\n\n"))
      .join("\n\n");
  if ("blocks" in content)
    return content.blocks
      .map((b) =>
        b.runs.map((r) => (r.kind === "text" ? r.text : asText(r))).join(""),
      )
      .join("\n");
  return content.mode === "display"
    ? `\\[${content.source}\\]`
    : `\\(${content.source}\\)`;
}
function hasMath(content: Content): boolean {
  if ("chats" in content)
    return [...content.chats.A, ...content.chats.B].some(hasMath);
  if ("blocks" in content)
    return content.blocks.some((b) => b.runs.some((r) => r.kind === "math"));
  return true;
}
function report(native: boolean, hasMath = true): ConversionReport {
  return {
    fidelity: {
      textualContent: "preserved",
      mathematicalStructure: hasMath
        ? native
          ? "preserved"
          : "partial"
        : "not-applicable",
      originalSource: hasMath
        ? native
          ? "preserved"
          : "partial"
        : "not-applicable",
      visualFidelity: native ? "not-applicable" : "unsupported",
      editability: hasMath
        ? native
          ? "preserved"
          : "unsupported"
        : "not-applicable",
    },
    warnings: native
      ? []
      : [
          {
            code: "TEXT_FALLBACK",
            path: "$",
            message:
              "Text fallback with LaTeX delimiters; rich mathematical editing is not guaranteed. IDs, metadata and alternate representations are not carried; mathematical equivalence is not inferred.",
          },
        ],
  };
}
export const eqtxtAdapter: Adapter = {
  contractVersion: 1,
  id: "eqtxt-json",
  version: "1.0.0",
  status: "stable",
  capabilities: [
    { direction: "import", input: "eqtxt-json", output: "session" },
    { direction: "export", input: "session", output: "eqtxt-json" },
  ],
  mimeTypes: ["application/json", "application/vnd.mathbridge.eqtxt+json"],
  fileExtensions: [".eqtxt"],
  limitations: [
    "Native data only; no rendering or mathematical equivalence guarantee.",
  ],
  import(source) {
    const result = parseSession(source);
    return result.ok
      ? success(result.value, report(true, hasMath(result.value)))
      : fromErrors(result.errors);
  },
  export(content, capability) {
    if (capability.input !== "session")
      return failure(
        "UNSUPPORTED_CONVERSION",
        "Native export requires a session.",
      );
    const result = validateContent(content, "session");
    return result.ok
      ? success(
          JSON.stringify(result.value, null, 2),
          report(true, hasMath(result.value)),
        )
      : fromErrors(result.errors);
  },
};
export const chatgptTextAdapter: Adapter = {
  contractVersion: 1,
  id: "chatgpt-text",
  version: "1.0.0",
  status: "stable",
  capabilities: (["session", "message", "math"] as const).map((input) => ({
    direction: "export" as const,
    input,
    output: "chatgpt-text",
  })),
  mimeTypes: ["text/plain"],
  fileExtensions: [],
  limitations: [
    "Export only. Plain text cannot preserve native run identities, metadata, alternate representations or guaranteed mathematical editability in external applications.",
  ],
  export(content, capability) {
    if (!["session", "message", "math"].includes(capability.input))
      return failure(
        "UNSUPPORTED_CONVERSION",
        "Expected a session, message or math run.",
      );
    const result = validateContent(content, capability.input as ContentKind);
    if (!result.ok) return fromErrors(result.errors);
    const text = asText(result.value);
    return success(text, report(false, hasMath(result.value)));
  },
};
export const registrationReport = (): ConversionReport => ({
  fidelity: fidelity("not-applicable"),
  warnings: [],
});
