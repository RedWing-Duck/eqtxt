import {
  failure,
  normalizeExchangeBody,
  type ExchangeBody,
  type ExchangeTurn,
} from "./transcript";

export async function requestExchange(
  turns: ExchangeTurn[],
): Promise<ExchangeBody> {
  let response: Response;
  try {
    response = await fetch("/api/chat", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ turns }),
    });
  } catch {
    return failure(
      "network",
      "The local mathematics service could not be reached. No equation was invented.",
    );
  }
  try {
    return normalizeExchangeBody(await response.json());
  } catch {
    return normalizeExchangeBody(null);
  }
}

export async function requestExchangeStatus(): Promise<{
  configured: boolean;
  provider?: "xai" | "openai";
  model?: string;
}> {
  try {
    const body = await (await fetch("/api/chat")).json();
    if (
      body &&
      (body.provider === "xai" || body.provider === "openai") &&
      body.live === false &&
      typeof body.configured === "boolean"
    )
      return {
        configured: body.configured,
        provider: body.provider,
        model: typeof body.model === "string" ? body.model : undefined,
      };
  } catch {
    /* The page still works as a local composer when the route is absent. */
  }
  return { configured: false };
}
