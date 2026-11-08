import {
  mathRun,
  message,
  textRun,
  validateContent,
  type Message,
} from "../sdk";

/**
 * Official xAI Responses API. Docs consulted 2026-11-08:
 * https://docs.x.ai/developers/model-capabilities/text/comparison
 * https://docs.x.ai/developers/models
 * Default model id `grok-4.7` is the documented chat recommendation and price-table id.
 * It is not a claim that a particular key is entitled to that model.
 */
export const XAI_RESPONSES_URL = "https://api.x.ai/v1/responses";
export const DEFAULT_XAI_MODEL = "grok-4.7";
/** Optional compatibility path. Used only when MATHBRIDGE_PROVIDER=openai. */
export const OPENAI_CHAT_COMPLETIONS_URL =
  "https://api.openai.com/v1/chat/completions";
export const DEFAULT_OPENAI_MODEL = "gpt-4o-mini";
export const KEY_ENVIRONMENT_VARIABLE = "XAI_API_KEY";

export type ProviderName = "xai" | "openai";

export function missingKeyMessage(provider: ProviderName = "xai") {
  const variable = provider === "xai" ? "XAI_API_KEY" : "OPENAI_API_KEY";
  return `No assistant reply was produced. Set ${variable} on the server process that serves this page. The browser does not accept an API key. No provider request was sent, and no equation was invented.`;
}
export const MISSING_KEY_MESSAGE = missingKeyMessage("xai");

/**
 * Object/enum schema matching the documented strict examples.
 * `anyOf` and `const` are documented as supported, but the first live HTTP 400
 * did not include a body, so the request now uses only the keywords in the
 * Collatz example: type, properties, required, additionalProperties, enum.
 */
export const MATHBRIDGE_JSON_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["blocks"],
  properties: {
    blocks: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        required: ["runs"],
        properties: {
          runs: {
            type: "array",
            items: {
              type: "object",
              additionalProperties: false,
              required: ["type", "text", "latex", "mode"],
              properties: {
                type: { type: "string", enum: ["text", "math"] },
                text: { type: "string" },
                latex: { type: "string" },
                mode: { type: "string", enum: ["inline", "display"] },
              },
            },
          },
        },
      },
    },
  },
} as const;

export const SYSTEM_PROMPT = [
  "You are the mathematics assistant inside MathBridge chat.",
  "Reply with one JSON object and no markdown fence.",
  'The object must be {"blocks":[{"runs":[...]}]}.',
  'Each run is {"type":"text","text":string} or {"type":"math","latex":string,"mode":"inline"|"display"}.',
  "Put every equation in a math run using LaTeX. Do not use dollar delimiters.",
  "Keep the reply short.",
].join(" ");

export const LIMITS = Object.freeze({
  turns: 16,
  blocks: 12,
  runsPerBlock: 40,
  text: 8000,
  latex: 4000,
  responseChars: 12000,
});

export type ExchangeRole = "user" | "assistant";
export type ExchangeTurn = { role: ExchangeRole; message: Message };
export type WireRun =
  | { type: "text"; text: string }
  | { type: "math"; latex: string; mode: "inline" | "display" };
export type WireMessage = { blocks: { runs: WireRun[] }[] };

export type UpstreamDiagnostic = {
  status: number;
  type?: string;
  code?: string;
  param?: string;
  message?: string;
  reason?: string;
  details?: string;
};
export type ExchangeFailure = {
  ok: false;
  live: false;
  code: string;
  message: string;
  upstream?: UpstreamDiagnostic;
};
export type ExchangeSuccess = {
  ok: true;
  live: true;
  provider: ProviderName;
  model: string;
  message: Message;
};
export type ExchangeBody = ExchangeSuccess | ExchangeFailure;

const plain = (value: unknown): value is Record<string, unknown> =>
  !!value &&
  typeof value === "object" &&
  !Array.isArray(value) &&
  Object.getPrototypeOf(value) === Object.prototype;

const exactKeys = (value: Record<string, unknown>, keys: string[]) => {
  const got = Object.keys(value);
  return got.length === keys.length && keys.every((key) => got.includes(key));
};

export function sanitizeUpstream(value: unknown): UpstreamDiagnostic | undefined {
  if (!plain(value) || typeof value.status !== "number" || !Number.isInteger(value.status))
    return;
  if (value.status < 100 || value.status > 599) return;
  const upstream: UpstreamDiagnostic = { status: value.status };
  for (const key of ["type", "code", "param", "message", "reason", "details"] as const) {
    const item = value[key];
    if (item === undefined) continue;
    if (typeof item !== "string") continue;
    const text = item.trim().slice(0, 480);
    if (text) upstream[key] = text;
  }
  return upstream;
}

export const failure = (
  code: string,
  message: string,
  upstream?: UpstreamDiagnostic,
): ExchangeFailure => ({
  ok: false,
  live: false,
  code,
  message,
  ...(upstream ? { upstream } : {}),
});

const visible = (input: Message) =>
  input.blocks.some((block) =>
    block.runs.some((run) =>
      run.kind === "math" ? !!run.source.trim() : !!run.text.trim(),
    ),
  );

/** Current LaTeX is the wire source, including after a composer edit. */
export function messageToWire(input: Message): WireMessage {
  return {
    blocks: input.blocks.map((block) => ({
      runs: block.runs.map((run) =>
        run.kind === "text"
          ? { type: "text", text: run.text }
          : { type: "math", latex: run.source, mode: run.mode },
      ),
    })),
  };
}

export function messageFromWire(value: unknown, origin: string): Message {
  if (!plain(value) || !exactKeys(value, ["blocks"]) || !Array.isArray(value.blocks))
    throw Error("Assistant JSON must contain only blocks.");
  if (!value.blocks.length || value.blocks.length > LIMITS.blocks)
    throw Error("Assistant JSON has an unsupported number of blocks.");
  const built = message();
  built.blocks = value.blocks.map((block) => {
    if (
      !plain(block) ||
      !exactKeys(block, ["runs"]) ||
      !Array.isArray(block.runs) ||
      !block.runs.length ||
      block.runs.length > LIMITS.runsPerBlock
    )
      throw Error("Assistant block must contain only a short run list.");
    return {
      id: crypto.randomUUID(),
      kind: "paragraph" as const,
      runs: block.runs.map((run) => {
        if (!plain(run)) throw Error("Assistant run must be an object.");
        const keys = Object.keys(run);
        if (keys.some((key) => !["type", "text", "latex", "mode"].includes(key)))
          throw Error("Assistant run has an unsupported field.");
        if (run.type === "text" && typeof run.text === "string" && run.text.length <= LIMITS.text) {
          const text = textRun();
          text.text = run.text;
          return text;
        }
        if (
          run.type === "math" &&
          typeof run.latex === "string" &&
          run.latex.length <= LIMITS.latex &&
          (run.mode === "inline" || run.mode === "display")
        ) {
          const math = mathRun(run.latex);
          math.mode = run.mode;
          math.metadata.origin = origin;
          math.metadata.originalSource = run.latex;
          math.metadata.edited = false;
          return math;
        }
        throw Error("Assistant run must be text or math.");
      }),
    };
  });
  const checked = validateContent(built, "message");
  if (!checked.ok || !visible(checked.value as Message))
    throw Error("Assistant JSON did not validate as a mathematical message.");
  return checked.value as Message;
}

export function parseExchangeRequest(
  body: unknown,
): { ok: true; turns: ExchangeTurn[] } | ExchangeFailure {
  if (!plain(body) || !exactKeys(body, ["turns"]) || !Array.isArray(body.turns))
    return failure("invalid_request", 'Expected a JSON object {"turns":[...]}.');
  if (!body.turns.length || body.turns.length > LIMITS.turns)
    return failure(
      "invalid_request",
      `Expected 1 to ${LIMITS.turns} conversation turns.`,
    );
  const turns: ExchangeTurn[] = [];
  for (const turn of body.turns) {
    if (
      !plain(turn) ||
      !exactKeys(turn, ["role", "message"]) ||
      (turn.role !== "user" && turn.role !== "assistant")
    )
      return failure(
        "invalid_request",
        'Each turn must be {"role":"user"|"assistant","message":...}.',
      );
    const checked = validateContent(turn.message, "message");
    if (!checked.ok)
      return failure("invalid_request", "A turn message failed validation.");
    const value = checked.value as Message;
    if (!visible(value))
      return failure("invalid_request", "A turn has no text or equation.");
    for (const block of value.blocks)
      for (const run of block.runs) {
        if (run.kind === "text" && run.text.length > LIMITS.text)
          return failure("invalid_request", "A text run is too long.");
        if (run.kind === "math" && run.source.length > LIMITS.latex)
          return failure("invalid_request", "An equation is too long.");
      }
    turns.push({ role: turn.role, message: value });
  }
  if (turns[turns.length - 1].role !== "user")
    return failure("invalid_request", "The last turn must be the user message.");
  return { ok: true, turns };
}

export function providerMessages(turns: ExchangeTurn[]) {
  return [
    { role: "system", content: SYSTEM_PROMPT },
    ...turns.map((turn) => ({
      role: turn.role,
      content: JSON.stringify(messageToWire(turn.message)),
    })),
  ];
}

export function unwrapModelJson(text: string): unknown {
  const trimmed = text.trim();
  if (trimmed.length > LIMITS.responseChars)
    throw Error("Assistant response is too long.");
  const fence = /^```(?:json)?\s*([\s\S]*?)\s*```$/i.exec(trimmed);
  const source = fence ? fence[1].trim() : trimmed;
  return JSON.parse(source);
}

/** Accept a live success only when the embedded message validates. Error bodies are never rendered. */
export function normalizeExchangeBody(body: unknown): ExchangeBody {
  if (!plain(body))
    return failure(
      "invalid_response",
      "The local mathematics service returned an unreadable response. No equation was invented.",
    );
  if (
    body.ok === false &&
    body.live === false &&
    typeof body.code === "string" &&
    typeof body.message === "string"
  ) {
    const upstream = sanitizeUpstream(body.upstream);
    return {
      ok: false,
      live: false,
      code: body.code,
      message: body.message,
      ...(upstream ? { upstream } : {}),
    };
  }
  if (
    body.ok === true &&
    body.live === true &&
    (body.provider === "xai" || body.provider === "openai") &&
    typeof body.model === "string" &&
    body.model.length > 0 &&
    body.model.length <= 64
  ) {
    const checked = validateContent(body.message, "message");
    if (checked.ok && visible(checked.value as Message))
      return {
        ok: true,
        live: true,
        provider: body.provider,
        model: body.model,
        message: checked.value as Message,
      };
    return failure(
      "invalid_response",
      "The mathematics service returned an unreadable equation. Nothing was shown.",
    );
  }
  return failure(
    "invalid_response",
    "The local mathematics service returned an unreadable response. No equation was invented.",
  );
}
