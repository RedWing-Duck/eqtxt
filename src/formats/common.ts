import {
  emptySession,
  message,
  mathRun,
  id,
  validateContent,
  validateSession,
  fromErrors,
  success,
  failure,
  type Adapter,
  type Capability,
  type Content,
  type ContentKind,
  type MathRun,
  type Session,
  type Outcome,
  type ConversionReport,
  type Preservation,
} from "../sdk";
export const LIMIT = 1_000_000;
export class FormatError extends Error {
  constructor(
    readonly code: string,
    message: string,
  ) {
    super(message);
  }
}
export const reject = (code: string, message: string): never => {
  throw new FormatError(code, message);
};
export function inputText(value: unknown): string {
  if (typeof value !== "string")
    reject("INVALID_INPUT", "Expected format text.");
  const s = value as string;
  if (s.length > LIMIT || new TextEncoder().encode(s).length > LIMIT)
    reject("LIMIT", "Format input exceeds 1 MB.");
  return s;
}
export const escapeText = (s: string) =>
  s
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
export function report(
  source: Preservation,
  structure: Preservation,
  editability: Preservation,
  warnings: string[] = [],
  text: Preservation = "preserved",
): ConversionReport {
  return {
    fidelity: {
      textualContent: text,
      mathematicalStructure: structure,
      originalSource: source,
      visualFidelity: "partial",
      editability,
    },
    warnings: warnings.map((message, i) => ({
      code: i ? "FORMAT_LIMITATION" : "CONVERSION_FIDELITY",
      path: "$",
      message,
    })),
  };
}
export function generatedMath(
  latex: string,
  original: string,
  format: string,
  mode: "inline" | "display" = "inline",
): MathRun {
  const r = mathRun(latex);
  r.mode = mode;
  r.metadata.origin = `import:${format}:generated-latex`;
  r.alternates = [
    { format, source: original, metadata: { origin: `import:${format}` } },
  ];
  return r;
}
export function oneMath(r: MathRun): Session {
  const s = emptySession();
  const m = message();
  m.blocks[0].runs = [r];
  s.chats.A = [m];
  return s;
}
export function asSession(c: Content): Session {
  if ("chats" in c) return structuredClone(c);
  const s = emptySession();
  s.chats.A = [
    "blocks" in c
      ? structuredClone(c)
      : {
          id: id(),
          blocks: [{ id: id(), kind: "paragraph", runs: [structuredClone(c)] }],
        },
  ];
  return s;
}
export function adapter(spec: {
  id: string;
  mime: string;
  extension: string;
  constructs: string[];
  mathOnly?: boolean;
  limitations: string[];
  encode: (c: Content) => { value: string; report: ConversionReport };
  decode: (s: string) => { value: Session; report: ConversionReport };
}): Adapter {
  const kinds = spec.mathOnly ? ["math"] : ["session", "message", "math"];
  const safe = <T>(fn: () => Outcome<T>): Outcome<T> => {
    try {
      return fn();
    } catch (e) {
      return failure(
        e instanceof FormatError ? e.code : "FORMAT_ERROR",
        e instanceof Error ? e.message : "Conversion failed.",
      );
    }
  };
  return {
    contractVersion: 1,
    id: spec.id,
    version: "1.0.0",
    status: "stable",
    capabilities: [
      { direction: "import", input: spec.id, output: "session" },
      ...kinds.map((input) => ({
        direction: "export" as const,
        input,
        output: spec.id,
      })),
    ],
    mimeTypes: [spec.mime],
    fileExtensions: [spec.extension],
    limitations: spec.limitations,
    supportedConstructs: spec.constructs,
    import(source) {
      return safe(() => {
        const result = spec.decode(inputText(source));
        const checked = validateSession(result.value);
        return checked.ok
          ? success(checked.value, result.report)
          : fromErrors(checked.errors);
      });
    },
    export(value, capability) {
      return safe(() => {
        if (!kinds.includes(capability.input))
          return failure(
            "UNSUPPORTED_CONVERSION",
            "Select one equation for this mathematical format.",
          );
        const checked = validateContent(value, capability.input as ContentKind);
        if (!checked.ok) return fromErrors(checked.errors);
        const result = spec.encode(checked.value);
        inputText(result.value);
        return success(result.value, result.report);
      });
    },
  };
}
