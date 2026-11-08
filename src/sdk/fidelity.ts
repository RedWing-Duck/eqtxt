export type Preservation =
  "preserved" | "partial" | "unsupported" | "not-applicable";
export interface FidelityReport {
  textualContent: Preservation;
  mathematicalStructure: Preservation;
  originalSource: Preservation;
  visualFidelity: Preservation;
  editability: Preservation;
}
export const fidelity = (status: Preservation): FidelityReport => ({
  textualContent: status,
  mathematicalStructure: status,
  originalSource: status,
  visualFidelity: status,
  editability: status,
});
export const FIDELITY_DIMENSIONS = [
  "textualContent",
  "mathematicalStructure",
  "originalSource",
  "visualFidelity",
  "editability",
] as const;
export function isFidelityReport(v: unknown): v is FidelityReport {
  return (
    !!v &&
    typeof v === "object" &&
    FIDELITY_DIMENSIONS.every((k) =>
      ["preserved", "partial", "unsupported", "not-applicable"].includes(
        (v as Record<string, string>)[k],
      ),
    )
  );
}
