import {
  DEFAULT_OPENAI_MODEL,
  DEFAULT_XAI_MODEL,
  LIMITS,
  MATHBRIDGE_JSON_SCHEMA,
  OPENAI_CHAT_COMPLETIONS_URL,
  XAI_RESPONSES_URL,
  failure,
  messageFromWire,
  missingKeyMessage,
  parseExchangeRequest,
  providerMessages,
  unwrapModelJson,
  type ExchangeBody,
  type ExchangeFailure,
  type ExchangeTurn,
  type ProviderName,
} from "./transcript";

export type ChatEnv = {
  MATHBRIDGE_PROVIDER?: string;
  XAI_API_KEY?: string;
  XAI_MODEL?: string;
  OPENAI_API_KEY?: string;
  OPENAI_MODEL?: string;
};

const MODEL_PATTERN = /^[A-Za-z0-9._:-]{1,64}$/;

export type FetchLike = (
  url: string,
  init: {
    method: "POST";
    headers: Record<string, string>;
    body: string;
    signal: AbortSignal;
  },
) => Promise<Response>;

export function selectedProvider(
  env: ChatEnv,
): { ok: true; provider: ProviderName } | { ok: false } {
  const requested = env.MATHBRIDGE_PROVIDER?.trim().toLowerCase() || "xai";
  if (requested === "xai" || requested === "openai")
    return { ok: true, provider: requested };
  return { ok: false };
}

export function selectedModel(
  provider: ProviderName,
  env: ChatEnv,
): { ok: true; model: string } | { ok: false } {
  const requested = (provider === "xai" ? env.XAI_MODEL : env.OPENAI_MODEL)?.trim();
  const fallback = provider === "xai" ? DEFAULT_XAI_MODEL : DEFAULT_OPENAI_MODEL;
  if (!requested) return { ok: true, model: fallback };
  if (!MODEL_PATTERN.test(requested)) return { ok: false };
  return { ok: true, model: requested };
}

function endpoint(provider: ProviderName) {
  return provider === "xai" ? XAI_RESPONSES_URL : OPENAI_CHAT_COMPLETIONS_URL;
}

function keyFor(provider: ProviderName, env: ChatEnv) {
  return (provider === "xai" ? env.XAI_API_KEY : env.OPENAI_API_KEY)?.trim() ?? "";
}

function label(provider: ProviderName) {
  return provider === "xai" ? "xAI" : "OpenAI";
}

const DIAGNOSTIC_LIMIT = 480;

export function redactDiagnostic(text: string, secret: string) {
  let out = secret ? text.split(secret).join("[redacted]") : text;
  out = out.replace(/\b(?:xai|sk)-[A-Za-z0-9_-]{8,}\b/g, "[redacted]");
  out = out.replace(/Bearer\s+\S+/gi, "Bearer [redacted]");
  out = out.replace(/[\u0000-\u001f]/g, " ");
  return out.trim().slice(0, DIAGNOSTIC_LIMIT);
}

function shortField(value: unknown, secret: string) {
  if (typeof value !== "string") return;
  const redacted = redactDiagnostic(value, secret);
  return redacted || undefined;
}

function detailText(value: unknown, secret: string) {
  const parts: string[] = [];
  const push = (item: unknown) => {
    const text = shortField(item, secret);
    if (text) parts.push(text);
  };
  if (typeof value === "string") push(value);
  else if (Array.isArray(value)) {
    for (const item of value.slice(0, 4)) {
      if (typeof item === "string") push(item);
      else if (item && typeof item === "object" && !Array.isArray(item)) {
        const record = item as Record<string, unknown>;
        for (const key of ["field", "param", "reason", "description", "message", "detail"])
          push(record[key]);
      }
    }
  }
  return parts.join("; ").slice(0, DIAGNOSTIC_LIMIT) || undefined;
}

export function diagnoseUpstream(
  status: number,
  payload: unknown,
  secret: string,
  provider: ProviderName,
  model: string,
): ExchangeFailure {
  const record =
    payload && typeof payload === "object" && !Array.isArray(payload)
      ? (payload as Record<string, unknown>)
      : undefined;
  const nested =
    record?.error && typeof record.error === "object" && !Array.isArray(record.error)
      ? (record.error as Record<string, unknown>)
      : undefined;
  const source = nested ?? record;
  const type = shortField(source?.type, secret);
  const code =
    shortField(source?.code, secret) ??
    (typeof source?.code === "number" ? String(source.code) : undefined);
  const param = shortField(source?.param ?? nested?.param, secret);
  const message = shortField(source?.message, secret);
  const reason =
    (typeof record?.error === "string" ? shortField(record.error, secret) : undefined) ??
    (typeof nested?.error === "string" ? shortField(nested.error, secret) : undefined) ??
    shortField(source?.reason, secret);
  const details = detailText(source?.details ?? source?.detail ?? record?.details, secret);
  const upstream = {
    status,
    ...(type ? { type } : {}),
    ...(code ? { code } : {}),
    ...(param ? { param } : {}),
    ...(message ? { message } : {}),
    ...(reason ? { reason } : {}),
    ...(details ? { details } : {}),
  };
  if (typeof payload === "string") {
    const text = shortField(payload, secret);
    if (text) upstream.reason = text;
  }
  const reasonText = [message, reason, upstream.reason, details].filter(Boolean).join(" ");
  const haystack = `${code ?? ""} ${reasonText}`.toLowerCase();
  let kind: ExchangeFailure["code"] = "upstream_error";
  if (
    status === 401 ||
    status === 403 ||
    /invalid_api_key|incorrect api key|authentication|unauthorized|permission|forbidden/.test(
      haystack,
    )
  )
    kind = "upstream_auth";
  else if (
    status === 404 ||
    /model_not_found|model_not_available|no such model|model .* not found|does not exist/.test(
      haystack,
    )
  )
    kind = "model_unavailable";
  else if (
    status === 429 ||
    /rate_limit|insufficient_quota|quota|billing|credit/.test(haystack)
  )
    kind = "quota";
  else if (
    status === 400 ||
    status === 422 ||
    type === "invalid_request_error" ||
    /schema|invalid_request|invalid_json|unknown parameter|unexpected/.test(haystack)
  )
    kind = "invalid_parameter";
  const summary =
    kind === "upstream_auth"
      ? `${label(provider)} rejected the server credential.`
      : kind === "model_unavailable"
        ? `${label(provider)} does not provide model ${model}. No other model was selected.`
        : kind === "quota"
          ? `${label(provider)} refused the request because of quota or rate limit.`
          : kind === "invalid_parameter"
            ? `${label(provider)} rejected the request parameters for model ${model}. No other model was selected.`
            : `${label(provider)} returned HTTP ${status} for model ${model}. No other model was selected.`;
  const extra = [code, param, reasonText].filter(Boolean).join("; ");
  return failure(
    kind,
    `${summary}${extra ? ` ${extra}.` : ""} No assistant equation was shown.`,
    upstream,
  );
}

/** Reports configuration only. `live` stays false until a completed provider exchange. */
export function mathChatStatus(env: ChatEnv) {
  const provider = selectedProvider(env);
  const name: ProviderName = provider.ok ? provider.provider : "xai";
  const model = selectedModel(name, env);
  const key = provider.ok ? keyFor(name, env) : "";
  return {
    provider: name,
    configured: provider.ok && Boolean(key) && model.ok,
    live: false as const,
    model: model.ok ? model.model : name === "xai" ? DEFAULT_XAI_MODEL : DEFAULT_OPENAI_MODEL,
    endpoint: endpoint(name),
    keyEnvironmentVariable: name === "xai" ? "XAI_API_KEY" : "OPENAI_API_KEY",
    modelEnvironmentVariable: name === "xai" ? "XAI_MODEL" : "OPENAI_MODEL",
    structuredOutput:
      name === "xai" ? "text.format json_schema" : "response_format json_schema",
  };
}

function choiceContent(payload: unknown): string | undefined {
  if (!payload || typeof payload !== "object") return;
  const choices = (payload as { choices?: unknown }).choices;
  if (!Array.isArray(choices) || !choices[0] || typeof choices[0] !== "object")
    return;
  const message = (choices[0] as { message?: unknown }).message;
  if (!message || typeof message !== "object") return;
  const content = (message as { content?: unknown }).content;
  return typeof content === "string" ? content : undefined;
}

function xaiOutputText(payload: unknown): string | undefined {
  if (!payload || typeof payload !== "object") return;
  const output = (payload as { output?: unknown }).output;
  if (!Array.isArray(output)) return;
  const parts: string[] = [];
  for (const item of output) {
    if (!item || typeof item !== "object" || (item as { type?: unknown }).type !== "message")
      continue;
    const content = (item as { content?: unknown }).content;
    if (!Array.isArray(content)) continue;
    for (const part of content) {
      if (
        part &&
        typeof part === "object" &&
        (part as { type?: unknown }).type === "output_text" &&
        typeof (part as { text?: unknown }).text === "string"
      )
        parts.push((part as { text: string }).text);
    }
  }
  return parts.length ? parts.join("") : undefined;
}

function requestBody(provider: ProviderName, model: string, turns: ExchangeTurn[]) {
  const messages = providerMessages(turns);
  if (provider === "xai")
    return {
      model,
      store: false,
      max_output_tokens: 1200,
      input: messages,
      text: {
        format: {
          type: "json_schema",
          name: "mathbridge_message",
          strict: true,
          schema: MATHBRIDGE_JSON_SCHEMA,
        },
      },
    };
  return {
    model,
    temperature: 0.2,
    max_tokens: 1200,
    messages,
    response_format: {
      type: "json_schema",
      json_schema: {
        name: "mathbridge_message",
        strict: true,
        schema: MATHBRIDGE_JSON_SCHEMA,
      },
    },
  };
}

export async function handleMathChat(
  request: unknown,
  deps: { env: ChatEnv; fetchImpl?: FetchLike; timeoutMs?: number },
): Promise<{ status: number; body: ExchangeBody }> {
  const parsed = parseExchangeRequest(request);
  if (!parsed.ok) return { status: 400, body: parsed };
  const provider = selectedProvider(deps.env);
  if (!provider.ok)
    return {
      status: 500,
      body: failure(
        "invalid_provider",
        "MATHBRIDGE_PROVIDER must be xai or openai. No provider request was sent.",
      ),
    };
  const name = provider.provider;
  const key = keyFor(name, deps.env);
  if (!key)
    return { status: 503, body: failure("missing_api_key", missingKeyMessage(name)) };
  const model = selectedModel(name, deps.env);
  if (!model.ok)
    return {
      status: 500,
      body: failure(
        "invalid_model",
        `${name === "xai" ? "XAI_MODEL" : "OPENAI_MODEL"} is not a supported model id. No provider request was sent.`,
      ),
    };
  const fetchImpl = deps.fetchImpl ?? fetch;
  let response: Response;
  try {
    response = await fetchImpl(endpoint(name), {
      method: "POST",
      headers: {
        authorization: `Bearer ${key}`,
        "content-type": "application/json",
      },
      body: JSON.stringify(requestBody(name, model.model, parsed.turns)),
      signal: AbortSignal.timeout(deps.timeoutMs ?? 30_000),
    });
  } catch (error) {
    const timedOut =
      error instanceof Error && (error.name === "AbortError" || error.name === "TimeoutError");
    return {
      status: timedOut ? 504 : 502,
      body: failure(
        timedOut ? "timeout" : "network",
        timedOut
          ? `The ${label(name)} request timed out. No assistant equation was shown.`
          : `The ${label(name)} request failed before a reply. No assistant equation was shown.`,
      ),
    };
  }
  const raw = await response.text();
  let payload: unknown;
  try {
    payload = raw ? JSON.parse(raw) : undefined;
  } catch {
    payload = undefined;
  }
  if (!response.ok)
    return {
      status: 502,
      body: diagnoseUpstream(
        response.status,
        payload,
        key,
        name,
        model.model,
      ),
    };
  const content = name === "xai" ? xaiOutputText(payload) : choiceContent(payload);
  if (content === undefined || content.length > LIMITS.responseChars || content.includes(key))
    return {
      status: 502,
      body: failure(
        "invalid_model_output",
        `${label(name)} returned no usable mathematical JSON. No equation was invented.`,
      ),
    };
  try {
    const assistant = messageFromWire(
      unwrapModelJson(content),
      name === "xai" ? "xai:responses" : "openai:chat-completions",
    );
    return {
      status: 200,
      body: {
        ok: true,
        live: true,
        provider: name,
        model: model.model,
        message: assistant,
      },
    };
  } catch {
    return {
      status: 502,
      body: failure(
        "invalid_model_output",
        `${label(name)} returned no usable mathematical JSON. No equation was invented.`,
      ),
    };
  }
}
