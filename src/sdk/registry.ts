import {
  validateContent,
  validateSession,
  DOCUMENT_LIMITS,
  type Session,
  type ContentKind,
} from "../model";
import type {
  Adapter,
  AdapterDescriptor,
  Capability,
  ConversionRequest,
  Outcome,
} from "./types";
import { success, failure, fromErrors, isOutcome } from "./results";
import { fidelity } from "./fidelity";
const info = () => ({ fidelity: fidelity("not-applicable"), warnings: [] });
const same = (a: Capability, b: Capability) =>
  a.direction === b.direction && a.input === b.input && a.output === b.output;
function semver(version: string): boolean {
  const match =
    /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-([0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*))?(?:\+[0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*)?$/.exec(
      version,
    );
  return !!match && !match[4]?.split(".").some((part) => /^0\d+$/.test(part));
}
const descriptor = (a: Adapter): AdapterDescriptor =>
  structuredClone({
    contractVersion: a.contractVersion,
    id: a.id,
    version: a.version,
    status: a.status,
    capabilities: a.capabilities,
    mimeTypes: a.mimeTypes,
    fileExtensions: a.fileExtensions,
    limitations: a.limitations,
    ...(a.supportedConstructs
      ? { supportedConstructs: a.supportedConstructs }
      : {}),
  });
export class AdapterRegistry {
  private readonly adapters = new Map<string, Adapter>();
  get size() {
    return this.adapters.size;
  }
  register(adapter: Adapter): Outcome<AdapterDescriptor> {
    try {
      if (!adapter || adapter.contractVersion !== 1)
        return failure(
          "INCOMPATIBLE_CONTRACT",
          "Adapter contractVersion must be 1.",
        );
      if (
        typeof adapter.id !== "string" ||
        !/^[a-z][a-z0-9-]*$/.test(adapter.id) ||
        typeof adapter.version !== "string" ||
        !semver(adapter.version)
      )
        return failure(
          "INVALID_ADAPTER",
          "Adapter needs a lowercase ID and semantic version.",
        );
      if (this.adapters.has(adapter.id))
        return failure(
          "DUPLICATE_ADAPTER",
          `Adapter ${adapter.id} is already registered.`,
        );
      if (
        !["stable", "experimental", "example"].includes(adapter.status) ||
        !Array.isArray(adapter.capabilities) ||
        !adapter.capabilities.length
      )
        return failure(
          "INVALID_ADAPTER",
          "Declare status and at least one conversion capability.",
        );
      for (const key of ["mimeTypes", "fileExtensions", "limitations"] as const)
        if (
          !Array.isArray(adapter[key]) ||
          !adapter[key].every((v) => typeof v === "string" && !!v)
        )
          return failure(
            "INVALID_ADAPTER",
            `Declare ${key} as an array of nonempty strings.`,
          );
      const seen = new Set<string>();
      for (const c of adapter.capabilities) {
        if (
          !c ||
          !["import", "export"].includes(c.direction) ||
          typeof c.input !== "string" ||
          !c.input ||
          typeof c.output !== "string" ||
          !c.output
        )
          return failure("INVALID_ADAPTER", "Invalid capability declaration.");
        if (
          (c.direction === "import" &&
            (c.output !== "session" || typeof adapter.import !== "function")) ||
          (c.direction === "export" &&
            (!["session", "message", "math"].includes(c.input) ||
              typeof adapter.export !== "function"))
        )
          return failure(
            "INVALID_ADAPTER",
            "Capabilities must match implementations and canonical input/output kinds.",
          );
        const key = [c.direction, c.input, c.output].join("\0");
        if (seen.has(key))
          return failure(
            "INVALID_ADAPTER",
            "Duplicate capability declaration.",
          );
        seen.add(key);
      }
      if (
        (typeof adapter.import === "function" &&
          !adapter.capabilities.some((c) => c.direction === "import")) ||
        (typeof adapter.export === "function" &&
          !adapter.capabilities.some((c) => c.direction === "export"))
      )
        return failure(
          "INVALID_ADAPTER",
          "Do not implement undeclared conversion directions.",
        );
      if (
        adapter.supportedConstructs !== undefined &&
        (!Array.isArray(adapter.supportedConstructs) ||
          !adapter.supportedConstructs.every(
            (v) => typeof v === "string" && !!v,
          ))
      )
        return failure(
          "INVALID_ADAPTER",
          "supportedConstructs must be nonempty strings.",
        );
      const meta = descriptor(adapter);
      const registered: Adapter = {
        ...meta,
        import: adapter.import?.bind(adapter),
        export: adapter.export?.bind(adapter),
      };
      // Descriptors are copied on discovery; caller mutations cannot alter the registry.
      this.adapters.set(meta.id, registered);
      return success(descriptor(registered), info());
    } catch {
      return failure(
        "INVALID_ADAPTER",
        "Unable to register adapter metadata. Use plain data and explicit functions.",
      );
    }
  }
  get(id: string): Outcome<AdapterDescriptor> {
    const adapter = this.adapters.get(id);
    return adapter
      ? success(descriptor(adapter), info())
      : failure("UNKNOWN_ADAPTER", `No registered adapter named ${id}.`);
  }
  list(): AdapterDescriptor[] {
    return [...this.adapters.values()].map(descriptor);
  }
  select(request: ConversionRequest): Outcome<AdapterDescriptor> {
    if (
      !request ||
      !["import", "export"].includes(request.direction) ||
      typeof request.input !== "string" ||
      typeof request.output !== "string"
    )
      return failure(
        "INVALID_REQUEST",
        "Declare a conversion direction, input and output representation.",
      );
    const matches = [...this.adapters.values()].filter(
      (a) =>
        (!request.adapterId || request.adapterId === a.id) &&
        a.capabilities.some((c) => same(c, request)),
    );
    if (!matches.length)
      return failure(
        "UNSUPPORTED_CONVERSION",
        `No adapter supports ${request.direction} ${request.input} → ${request.output}${request.adapterId ? ` for ${request.adapterId}` : ""}.`,
      );
    if (matches.length > 1)
      return failure(
        "AMBIGUOUS_ADAPTER",
        "Multiple adapters match. Specify adapterId explicitly.",
      );
    return success(descriptor(matches[0]), info());
  }
  convert(
    request: ConversionRequest,
    value: unknown,
  ): Outcome<string | Session> {
    const selection = this.select(request);
    if (!selection.ok) return selection;
    const adapter = this.adapters.get(selection.value.id)!;
    try {
      let input: unknown;
      if (request.direction === "export") {
        const checked = validateContent(value, request.input as ContentKind);
        if (!checked.ok) return fromErrors(checked.errors);
        input = checked.value;
      } else {
        if (typeof value !== "string")
          return failure(
            "INVALID_INPUT",
            "Import requires representation text.",
          );
        if (
          value.length > DOCUMENT_LIMITS.bytes ||
          new TextEncoder().encode(value).length > DOCUMENT_LIMITS.bytes
        )
          return failure("LIMIT", "Representation exceeds 5 MB.");
        input = value;
      }
      const capability = {
        direction: request.direction,
        input: request.input,
        output: request.output,
      };
      const result =
        request.direction === "import"
          ? adapter.import!(input, capability)
          : adapter.export!(input, capability);
      if (!isOutcome(result))
        return failure(
          "ADAPTER_CONTRACT",
          "Adapter returned an invalid conversion outcome or fidelity report.",
        );
      if (!result.ok) return structuredClone(result);
      if (request.direction === "import") {
        const checked = validateSession(result.value);
        return checked.ok
          ? success(checked.value, structuredClone(result.report))
          : failure(
              "ADAPTER_CONTRACT",
              "Adapter returned an invalid session: " +
                checked.errors.map((e) => `${e.path}: ${e.message}`).join("; "),
            );
      }
      if (typeof result.value !== "string")
        return failure(
          "ADAPTER_CONTRACT",
          "Exporter must return representation text.",
        );
      if (new TextEncoder().encode(result.value).length > DOCUMENT_LIMITS.bytes)
        return failure("LIMIT", "Exported representation exceeds 5 MB.");
      return structuredClone(result) as Outcome<string>;
    } catch (e) {
      return failure(
        "ADAPTER_EXCEPTION",
        `Adapter ${adapter.id} failed: ${e instanceof Error ? e.message : "unknown exception"}.`,
      );
    }
  }
  import(
    id: string,
    representation: string,
    source: unknown,
  ): Outcome<Session> {
    return this.convert(
      {
        adapterId: id,
        direction: "import",
        input: representation,
        output: "session",
      },
      source,
    ) as Outcome<Session>;
  }
  export(
    id: string,
    kind: ContentKind,
    representation: string,
    content: unknown,
  ): Outcome<string> {
    return this.convert(
      {
        adapterId: id,
        direction: "export",
        input: kind,
        output: representation,
      },
      content,
    ) as Outcome<string>;
  }
}
