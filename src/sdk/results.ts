import type { Issue } from "../model";
import type { Outcome, ConversionReport } from "./types";
import { fidelity, isFidelityReport } from "./fidelity";
export const failure = <T = never>(
  code: string,
  message: string,
  path = "$",
): Outcome<T> => ({
  ok: false,
  errors: [{ code, message, path }],
  report: { fidelity: fidelity("unsupported"), warnings: [] },
});
export const success = <T>(value: T, report: ConversionReport): Outcome<T> => ({
  ok: true,
  value,
  report,
});
export const fromErrors = <T = never>(errors: Issue[]): Outcome<T> => ({
  ok: false,
  errors,
  report: { fidelity: fidelity("unsupported"), warnings: [] },
});
export function isIssue(v: unknown): v is Issue {
  return (
    !!v &&
    typeof v === "object" &&
    ["code", "message", "path"].every(
      (k) =>
        typeof (v as Record<string, unknown>)[k] === "string" &&
        !!(v as Record<string, unknown>)[k],
    )
  );
}
export function isOutcome(v: unknown): v is Outcome<unknown> {
  if (!v || typeof v !== "object") return false;
  const r = v as any;
  return (
    typeof r.ok === "boolean" &&
    !!r.report &&
    isFidelityReport(r.report.fidelity) &&
    Array.isArray(r.report.warnings) &&
    r.report.warnings.every(isIssue) &&
    (r.ok
      ? "value" in r
      : Array.isArray(r.errors) &&
        r.errors.length > 0 &&
        r.errors.every(isIssue))
  );
}
