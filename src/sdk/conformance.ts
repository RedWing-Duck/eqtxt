import { AdapterRegistry } from "./registry";
import { isOutcome } from "./results";
import { validateSession, type Session, type Content } from "../model";
import type { Adapter, Capability, Outcome } from "./types";
export interface ConformanceCase {
  document: Session;
  importSamples?: Record<string, string>;
  invalidImports?: Record<string, unknown[]>;
  roundTrip?: "exact" | "validate-only";
}
export interface ConformanceCheck {
  name: string;
  status: "passed" | "failed" | "skipped";
  detail?: string;
}
export interface ConformanceResult {
  adapterId: string;
  passed: boolean;
  checks: ConformanceCheck[];
}
function equalData(a: unknown, b: unknown): boolean {
  const stable = (v: any): any =>
    Array.isArray(v)
      ? v.map(stable)
      : v && typeof v === "object"
        ? Object.fromEntries(
            Object.keys(v)
              .sort()
              .map((k) => [k, stable(v[k])]),
          )
        : v;
  return JSON.stringify(stable(a)) === JSON.stringify(stable(b));
}
/** Pure reusable runner. Format-specific samples/round-trip assertions are supplied by the caller. */
export function runConformance(
  adapter: Adapter,
  fixture: ConformanceCase,
): ConformanceResult {
  const checks: ConformanceCheck[] = [];
  const check = (name: string, fn: () => boolean) => {
    try {
      checks.push({ name, status: fn() ? "passed" : "failed" });
    } catch (e) {
      checks.push({
        name,
        status: "failed",
        detail: e instanceof Error ? e.message : String(e),
      });
    }
  };
  const registry = new AdapterRegistry();
  const registered = registry.register(adapter);
  check("registration", () => registered.ok);
  if (!registered.ok) {
    checks[0].detail = registered.errors.map((e) => e.message).join("; ");
    return { adapterId: adapter?.id ?? "<invalid>", passed: false, checks };
  }
  check("unique identity", () => !registry.register(adapter).ok);
  check(
    "version declaration",
    () =>
      !new AdapterRegistry().register({ ...adapter, version: "invalid" }).ok,
  );
  check(
    "contract version",
    () =>
      !new AdapterRegistry().register({
        ...adapter,
        contractVersion: 2,
      } as unknown as Adapter).ok,
  );
  check("capability discovery", () => {
    const found = registry.get(adapter.id);
    return (
      found.ok && equalData(found.value.capabilities, adapter.capabilities)
    );
  });
  const validFixture = validateSession(fixture.document);
  check("fixture validation", () => validFixture.ok);
  if (!validFixture.ok) return { adapterId: adapter.id, passed: false, checks };
  check(
    "unsupported conversion",
    () =>
      !registry.convert(
        {
          adapterId: adapter.id,
          direction: "import",
          input: "__unsupported__",
          output: "session",
        },
        "",
      ).ok,
  );
  for (const direction of ["import", "export"] as const)
    if (!adapter.capabilities.some((c) => c.direction === direction)) {
      check(
        `unsupported ${direction} direction`,
        () =>
          !registry.convert(
            {
              adapterId: adapter.id,
              direction,
              input: direction === "import" ? "__unsupported__" : "session",
              output: direction === "import" ? "session" : "__unsupported__",
            },
            direction === "import" ? "" : fixture.document,
          ).ok,
      );
      checks.push({
        name: `${direction} conversions`,
        status: "skipped",
        detail: "Direction not declared; no successful conversion is required.",
      });
    }
  const exported = new Map<string, string>();
  const sample = (cap: Capability): Content | undefined =>
    cap.input === "session"
      ? fixture.document
      : cap.input === "message"
        ? (fixture.document.chats.A[0] ?? fixture.document.chats.B[0])
        : fixture.document.chats.A.concat(fixture.document.chats.B)
            .flatMap((m) => m.blocks.flatMap((b) => b.runs))
            .find((r) => r.kind === "math");
  for (const cap of adapter.capabilities.filter(
    (c) => c.direction === "export",
  )) {
    const input = sample(cap);
    const name = `export ${cap.input} → ${cap.output}`;
    if (!input) {
      checks.push({
        name,
        status: "failed",
        detail: "Supply a fixture containing the declared fragment kind.",
      });
      continue;
    }
    check(name, () => {
      const r = registry.convert({ ...cap, adapterId: adapter.id }, input);
      if (r.ok && typeof r.value === "string") {
        if (cap.input === "session") exported.set(cap.output, r.value);
        return true;
      }
      return false;
    });
    check(`${name}: direct success outcome/report`, () => {
      const r = adapter.export!(structuredClone(input), cap);
      return isOutcome(r) && r.ok && typeof r.value === "string";
    });
    check(`${name}: invalid input errors`, () => {
      const r = adapter.export!({}, cap);
      return isOutcome(r) && !r.ok && r.errors.length > 0;
    });
  }
  for (const cap of adapter.capabilities.filter(
    (c) => c.direction === "import",
  )) {
    const input = fixture.importSamples?.[cap.input] ?? exported.get(cap.input);
    const name = `import ${cap.input} → ${cap.output}`;
    if (input === undefined) {
      checks.push({
        name,
        status: "failed",
        detail: "Supply an import sample or a matching session exporter.",
      });
      continue;
    }
    check(
      name,
      () => registry.convert({ ...cap, adapterId: adapter.id }, input).ok,
    );
    check(`${name}: direct success outcome/report`, () => {
      const r = adapter.import!(input, cap);
      return isOutcome(r) && r.ok && validateSession(r.value).ok;
    });
    for (const [i, invalid] of [
      null,
      ...(fixture.invalidImports?.[cap.input] ?? []),
    ].entries())
      check(`${name}: invalid input ${i}`, () => {
        const r = adapter.import!(invalid, cap);
        return isOutcome(r) && !r.ok && r.errors.length > 0;
      });
    const roundTrip = exported.get(cap.input);
    if (roundTrip !== undefined)
      check(
        `${name}: ${fixture.roundTrip === "exact" ? "exact data" : "validated"} round trip`,
        () => {
          const r = registry.import(adapter.id, cap.input, roundTrip);
          return (
            r.ok &&
            (fixture.roundTrip === "exact"
              ? equalData(r.value, fixture.document)
              : validateSession(r.value).ok)
          );
        },
      );
  }
  return {
    adapterId: adapter.id,
    passed: checks.every((c) => c.status !== "failed"),
    checks,
  };
}
