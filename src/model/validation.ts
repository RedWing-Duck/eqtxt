import { highlights, safeHref } from "./styles";
import type { Session, Content, ContentKind } from "./types";
export interface Issue {
  code: string;
  path: string;
  message: string;
}
export type ValidationResult<T> =
  { ok: true; value: T } | { ok: false; errors: Issue[] };
export const DOCUMENT_LIMITS = Object.freeze({
  bytes: 5_000_000,
  stringLength: 100_000,
  messages: 1000,
  runs: 10000,
  depth: 32,
  nodes: 250000,
});
class Invalid extends Error {
  constructor(readonly issue: Issue) {
    super(`${issue.path}: ${issue.message}`);
  }
}
function fail(code: string, path: string, message: string): never {
  throw new Invalid({ code, path, message });
}
/** Reject executable/non-JSON values before field access or serialization. Strings remain inert data. */
function jsonData(
  value: unknown,
  path = "$",
  active = new WeakSet<object>(),
  depth = 0,
  budget = { nodes: 0, bytes: 0 },
): void {
  if (depth > DOCUMENT_LIMITS.depth || ++budget.nodes > DOCUMENT_LIMITS.nodes)
    fail("LIMIT", path, "Document exceeds nesting or node limits.");
  if (typeof value === "string") {
    if (value.length > DOCUMENT_LIMITS.stringLength)
      fail("LIMIT", path, "String exceeds 100000 characters.");
    budget.bytes += new TextEncoder().encode(JSON.stringify(value)).length;
  } else if (
    value === null ||
    typeof value === "boolean" ||
    (typeof value === "number" && Number.isFinite(value))
  )
    budget.bytes += String(value).length;
  else if (typeof value === "object") {
    const object = value as object;
    if (active.has(object))
      fail("UNSAFE_DATA", path, "Cyclic document data is unsupported.");
    if (
      !Array.isArray(object) &&
      ![Object.prototype, null].includes(Object.getPrototypeOf(object))
    )
      fail("UNSAFE_DATA", path, "Only plain JSON data objects are supported.");
    active.add(object);
    budget.bytes += 2;
    for (const key of Reflect.ownKeys(object)) {
      if (Array.isArray(object) && key === "length") continue;
      if (
        typeof key !== "string" ||
        ["__proto__", "constructor", "prototype"].includes(key)
      )
        fail("UNSAFE_DATA", path, "Unsafe property name in document data.");
      const descriptor = Object.getOwnPropertyDescriptor(object, key)!;
      if (!("value" in descriptor) || !descriptor.enumerable)
        fail(
          "UNSAFE_DATA",
          `${path}.${key}`,
          "Accessors and hidden properties are unsupported.",
        );
      if (Array.isArray(object) && !/^(0|[1-9]\d*)$/.test(key))
        fail("UNSAFE_DATA", path, "Arrays may contain only indexed data.");
      budget.bytes += Array.isArray(object)
        ? 0
        : new TextEncoder().encode(JSON.stringify(key)).length + 1;
      jsonData(descriptor.value, `${path}.${key}`, active, depth + 1, budget);
    }
    if (Array.isArray(object) && Object.keys(object).length !== object.length)
      fail("UNSAFE_DATA", path, "Sparse arrays are unsupported.");
    active.delete(object);
  } else
    fail(
      "UNSAFE_DATA",
      path,
      "Expected inert JSON data; executable or undefined values are unsupported.",
    );
  if (budget.bytes > DOCUMENT_LIMITS.bytes)
    fail("LIMIT", path, "Document exceeds 5 MB.");
}
const object = (v: unknown): v is Record<string, any> =>
  !!v && typeof v === "object" && !Array.isArray(v);
function sessionFields(value: unknown): Session {
  if (!object(value) || value.format !== "mathbridge")
    fail("INVALID_DOCUMENT", "$", "Expected a EQtxt session.");
  if (value.version !== 1)
    fail(
      "UNSUPPORTED_VERSION",
      "$.version",
      "Unsupported schema version. Expected version 1.",
    );
  if (
    !object(value.chats) ||
    !Array.isArray(value.chats.A) ||
    !Array.isArray(value.chats.B)
  )
    fail(
      "INVALID_CHATS",
      "$.chats",
      "Session must contain Chat A and Chat B arrays.",
    );
  const seen = new Set<string>();
  let messages = 0,
    runs = 0;
  const checkId = (v: unknown, p: string) => {
    if (typeof v !== "string" || !v || seen.has(v))
      fail("INVALID_ID", p, "Identifiers must be nonempty and unique.");
    seen.add(v);
  };
  for (const chat of ["A", "B"])
    for (const [mi, m] of value.chats[chat].entries()) {
      const p = `$.chats.${chat}[${mi}]`;
      if (++messages > DOCUMENT_LIMITS.messages)
        fail("LIMIT", p, "Session exceeds 1000 messages.");
      if (!object(m) || !Array.isArray(m.blocks) || !m.blocks.length)
        fail("INVALID_MESSAGE", p, "Message requires ordered blocks.");
      checkId(m.id, p + ".id");
      for (const [bi, b] of m.blocks.entries()) {
        const bp = `${p}.blocks[${bi}]`;
        if (
          !object(b) ||
          b.kind !== "paragraph" ||
          !Array.isArray(b.runs) ||
          !b.runs.length
        )
          fail(
            "INVALID_BLOCK",
            bp,
            "Invalid paragraph: expected ordered nonempty runs.",
          );
        checkId(b.id, bp + ".id");
        if (b.codeBlock !== undefined && typeof b.codeBlock !== "boolean")
          fail("INVALID_BLOCK", bp + ".codeBlock", "Expected a boolean code block flag.");
        if (b.list !== undefined) {
          if (!object(b.list) || !["bullet", "number"].includes(b.list.kind) ||
              !Number.isInteger(b.list.level) || b.list.level < 0)
            fail("INVALID_BLOCK", bp + ".list", "Invalid list kind or level.");
          else b.list.level = Math.min(2, b.list.level);
        }
        if (b.heading !== undefined && (!Number.isInteger(b.heading) || b.heading < 1 || b.heading > 6))
          fail("INVALID_BLOCK", bp + ".heading", "Heading level must be an integer from 1 to 6.");
        for (const [ri, r] of b.runs.entries()) {
          const rp = `${bp}.runs[${ri}]`;
          if (++runs > DOCUMENT_LIMITS.runs)
            fail("LIMIT", rp, "Session exceeds 10000 runs.");
          if (!object(r)) fail("INVALID_RUN", rp, "Invalid run.");
          checkId(r.id, rp + ".id");
          if (r.kind === "text") {
            if (r.style !== undefined) {
              if (!object(r.style) || (r.style.href !== undefined && typeof r.style.href !== "string"))
                fail("INVALID_TEXT", rp + ".style", "Expected a text style with an optional string href.");
              if (r.style.code !== undefined && typeof r.style.code !== "boolean")
                fail("INVALID_TEXT", rp + ".style.code", "Expected a boolean code mark.");
              const { fontFamily, fontSizePt, color, highlight } = r.style;
              if ((fontFamily !== undefined && (typeof fontFamily !== "string" || !fontFamily.trim() || /[\x00-\x1f]/.test(fontFamily))) ||
                  (fontSizePt !== undefined && (!Number.isFinite(fontSizePt) || fontSizePt <= 0)) ||
                  (color !== undefined && (typeof color !== "string" || !/^[a-f0-9]{6}$/i.test(color))) ||
                  (highlight !== undefined && (typeof highlight !== "string" || !Object.hasOwn(highlights, highlight))))
                fail("INVALID_TEXT", rp + ".style", "Invalid font, point size, color or highlight.");
              if (r.style.href !== undefined && !safeHref(r.style.href)) {
                delete r.style.href;
                if (!Object.keys(r.style).length) delete r.style;
              }
            }
            if (typeof r.text !== "string")
              fail(
                "INVALID_TEXT",
                rp + ".text",
                "Invalid text run: text must be a string.",
              );
          } else if (r.kind === "math") {
            if (b.codeBlock) fail("INVALID_BLOCK", bp, "Code blocks contain literal text only.");
            if (
              typeof r.source !== "string" ||
              r.format !== "latex" ||
              !["inline", "display"].includes(r.mode) ||
              !object(r.metadata) ||
              typeof r.metadata.origin !== "string" ||
              typeof r.metadata.originalSource !== "string" ||
              typeof r.metadata.edited !== "boolean"
            )
              fail(
                "INVALID_MATH",
                rp,
                "Invalid math source, mode or metadata.",
              );
            if (r.alternates !== undefined) {
              if (!Array.isArray(r.alternates) || r.alternates.length > 16)
                fail(
                  "INVALID_ALTERNATE",
                  rp + ".alternates",
                  "Expected at most 16 alternate representations.",
                );
              for (const [ai, a] of r.alternates.entries())
                if (
                  !object(a) ||
                  typeof a.format !== "string" ||
                  !a.format ||
                  typeof a.source !== "string" ||
                  (a.metadata !== undefined &&
                    (!object(a.metadata) ||
                      typeof a.metadata.origin !== "string"))
                )
                  fail(
                    "INVALID_ALTERNATE",
                    `${rp}.alternates[${ai}]`,
                    "Alternate format/source and optional origin metadata must be strings.",
                  );
            }
          } else fail("INVALID_RUN", rp + ".kind", "Unknown run type.");
        }
      }
    }
  return value as Session;
}
export function validateSession(value: unknown): ValidationResult<Session> {
  try {
    jsonData(value);
    if (
      new TextEncoder().encode(JSON.stringify(value)).length >
      DOCUMENT_LIMITS.bytes
    )
      fail("LIMIT", "$", "Document exceeds 5 MB.");
    return { ok: true, value: sessionFields(structuredClone(value)) };
  } catch (e) {
    return {
      ok: false,
      errors: [
        e instanceof Invalid
          ? e.issue
          : {
              code: "INVALID_DATA",
              path: "$",
              message: "Unable to read document as safe JSON data.",
            },
      ],
    };
  }
}
export function parseSession(source: unknown): ValidationResult<Session> {
  if (typeof source !== "string")
    return {
      ok: false,
      errors: [
        {
          code: "INVALID_INPUT",
          path: "$",
          message: "Expected .eqtxt JSON text.",
        },
      ],
    };
  if (
    source.length > DOCUMENT_LIMITS.bytes ||
    new TextEncoder().encode(source).length > DOCUMENT_LIMITS.bytes
  )
    return {
      ok: false,
      errors: [{ code: "LIMIT", path: "$", message: "File exceeds 5 MB." }],
    };
  let value: unknown;
  try {
    value = JSON.parse(source);
  } catch {
    return {
      ok: false,
      errors: [
        {
          code: "MALFORMED_JSON",
          path: "$",
          message: "Malformed JSON. Choose a valid .eqtxt file.",
        },
      ],
    };
  }
  return validateSession(value);
}
function hasMathKind(value: object): boolean {
  try {
    return Object.getOwnPropertyDescriptor(value, "kind")?.value === "math";
  } catch {
    return false;
  }
}
export function validateContent(
  value: unknown,
  kind: ContentKind,
): ValidationResult<Content> {
  if (!["session", "message", "math"].includes(kind))
    return {
      ok: false,
      errors: [
        {
          code: "INVALID_KIND",
          path: "$",
          message: "Expected session, message or math content kind.",
        },
      ],
    };
  if (kind === "session") return validateSession(value);
  if (kind === "math" && (!object(value) || !hasMathKind(value)))
    return {
      ok: false,
      errors: [
        {
          code: "INVALID_MATH",
          path: "$",
          message: "Expected a mathematical run.",
        },
      ],
    };
  // Use one validator for all fragments; wrapper IDs cannot collide with caller IDs.
  let seq = 0;
  const fresh = () => `__validation_wrapper_${++seq}_${crypto.randomUUID()}`;
  const wrapped =
    kind === "message"
      ? value
      : {
          id: fresh(),
          blocks: [{ id: fresh(), kind: "paragraph", runs: [value] }],
        };
  const result = validateSession({
    format: "mathbridge",
    version: 1,
    chats: { A: [wrapped], B: [] },
  });
  if (!result.ok) return result;
  return {
    ok: true,
    value:
      kind === "message"
        ? result.value.chats.A[0]
        : (result.value.chats.A[0].blocks[0].runs[0] as Content),
  };
}
/** Legacy throwing helper for the existing UI; SDK consumers use validateSession(). */
export function validate(value: unknown): Session {
  const r = validateSession(value);
  if (!r.ok)
    throw Error(r.errors.map((e) => `${e.path}: ${e.message}`).join("; "));
  return r.value;
}
