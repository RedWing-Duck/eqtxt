import {
  DEFAULT_OPENAI_MODEL,
  KEY_ENVIRONMENT_VARIABLE,
  LIMITS,
  MISSING_KEY_MESSAGE,
  OPENAI_CHAT_COMPLETIONS_URL,
  failure,
  messageFromWire,
  parseExchangeRequest,
  providerMessages,
  unwrapModelJson,
  type ExchangeBody,
} from "./transcript";

export type ChatEnv = {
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

export function selectedModel(
  env: ChatEnv,
): { ok: true; model: string } | { ok: false } {
  const requested = env.OPENAI_MODEL?.trim();
  if (!requested) return { ok: true, model: DEFAULT_OPENAI_MODEL };
  if (!MODEL_PATTERN.test(requested)) return { ok: false };
  return { ok: true, model: requested };
}

/** Reports configuration only. `live` stays false until a completed provider exchange. */
export function mathChatStatus(env: ChatEnv) {
  const key = env.OPENAI_API_KEY?.trim() ?? "";
  const model = selectedModel(env);
  return {
    provider: "openai" as const,
    configured: Boolean(key) && model.ok,
    live: false as const,
    model: model.ok ? model.model : DEFAULT_OPENAI_MODEL,
    endpoint: OPENAI_CHAT_COMPLETIONS_URL,
    keyEnvironmentVariable: KEY_ENVIRONMENT_VARIABLE,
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

export async function handleMathChat(
  request: unknown,
  deps: { env: ChatEnv; fetchImpl?: FetchLike; timeoutMs?: number },
): Promise<{ status: number; body: ExchangeBody }> {
  const parsed = parseExchangeRequest(request);
  if (!parsed.ok) return { status: 400, body: parsed };
  const key = deps.env.OPENAI_API_KEY?.trim() ?? "";
  if (!key)
    return {
      status: 503,
      body: failure("missing_api_key", MISSING_KEY_MESSAGE),
    };
  const model = selectedModel(deps.env);
  if (!model.ok)
    return {
      status: 500,
      body: failure(
        "invalid_model",
        "OPENAI_MODEL is not a supported model id. No provider request was sent.",
      ),
    };
  const fetchImpl = deps.fetchImpl ?? fetch;
  let response: Response;
  try {
    response = await fetchImpl(OPENAI_CHAT_COMPLETIONS_URL, {
      method: "POST",
      headers: {
        authorization: `Bearer ${key}`,
        "content-type": "application/json",
      },
      body: JSON.stringify({
        model: model.model,
        temperature: 0.2,
        max_tokens: 1200,
        messages: providerMessages(parsed.turns),
      }),
      signal: AbortSignal.timeout(deps.timeoutMs ?? 30_000),
    });
  } catch (error) {
    const name = error instanceof Error ? error.name : "";
    const timedOut = name === "AbortError" || name === "TimeoutError";
    return {
      status: timedOut ? 504 : 502,
      body: failure(
        timedOut ? "timeout" : "network",
        timedOut
          ? "The OpenAI request timed out. No assistant equation was shown."
          : "The OpenAI request failed before a reply. No assistant equation was shown.",
      ),
    };
  }
  const raw = await response.text();
  if (raw.includes(key))
    return {
      status: 502,
      body: failure(
        "upstream_error",
        "The provider response was discarded because it echoed the server credential. No equation was shown.",
      ),
    };
  if (response.status === 401 || response.status === 403)
    return {
      status: 502,
      body: failure(
        "upstream_auth",
        "OpenAI rejected the server credential. No assistant equation was shown.",
      ),
    };
  if (!response.ok)
    return {
      status: 502,
      body: failure(
        "upstream_error",
        `OpenAI returned HTTP ${response.status}. No assistant equation was shown.`,
      ),
    };
  let payload: unknown;
  try {
    payload = JSON.parse(raw);
  } catch {
    return {
      status: 502,
      body: failure(
        "upstream_error",
        "OpenAI returned an unreadable payload. No assistant equation was shown.",
      ),
    };
  }
  const content = choiceContent(payload);
  if (content === undefined || content.length > LIMITS.responseChars || content.includes(key))
    return {
      status: 502,
      body: failure(
        "invalid_model_output",
        "OpenAI returned no usable mathematical JSON. No equation was invented.",
      ),
    };
  try {
    const assistant = messageFromWire(
      unwrapModelJson(content),
      "openai:chat-completions",
    );
    return {
      status: 200,
      body: {
        ok: true,
        live: true,
        provider: "openai",
        model: model.model,
        message: assistant,
      },
    };
  } catch {
    return {
      status: 502,
      body: failure(
        "invalid_model_output",
        "OpenAI returned no usable mathematical JSON. No equation was invented.",
      ),
    };
  }
}
