import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { diagnoseUpstream } from "../src/exchange/handler";

const dir = dirname(fileURLToPath(import.meta.url));
const request = JSON.parse(
  readFileSync(join(dir, "xai-diagnose-request.json"), "utf8"),
) as { model?: unknown; input?: unknown };
const fields = Object.keys(request).sort();

function emit(body: unknown, exitCode: number) {
  const text = `${JSON.stringify(body, null, 2)}\n`;
  writeFileSync(join(dir, "xai-diagnose-result.json"), text);
  process.stdout.write(text);
  process.exitCode = exitCode;
}

async function main() {
  if (fields.join() !== "input,model" || request.model !== "grok-4.7" || typeof request.input !== "string") {
    emit(
      {
        ok: false,
        live: false,
        code: "invalid_request",
        message: "xai-diagnose-request.json must contain only model grok-4.7 and a string input. No request was sent.",
      },
      1,
    );
    return;
  }
  const key = process.env.XAI_API_KEY?.trim() ?? "";
  if (!key) {
    emit(
      {
        ok: false,
        live: false,
        code: "missing_api_key",
        message: "XAI_API_KEY is not set. No request was sent.",
      },
      2,
    );
    return;
  }
  let response: Response;
  try {
    response = await fetch("https://api.x.ai/v1/responses", {
      method: "POST",
      headers: {
        authorization: `Bearer ${key}`,
        "content-type": "application/json",
      },
      body: JSON.stringify({ model: request.model, input: request.input }),
      signal: AbortSignal.timeout(30_000),
    });
  } catch {
    emit(
      diagnoseUpstream(0, "The xAI request failed before a response.", key, "xai", "grok-4.7"),
      1,
    );
    return;
  }
  const raw = await response.text();
  let payload: unknown = raw;
  try {
    payload = raw ? JSON.parse(raw) : undefined;
  } catch {
    payload = raw;
  }
  if (!response.ok) {
    emit(
      {
        ...diagnoseUpstream(response.status, payload, key, "xai", "grok-4.7"),
        http_status: response.status,
        request_fields: ["model", "input"],
      },
      1,
    );
    return;
  }
  emit(
    {
      ok: true,
      live: true,
      http_status: 200,
      provider: "xai",
      model: "grok-4.7",
      request_fields: ["model", "input"],
      message:
        "The documented two-field request was accepted. The earlier HTTP 400 used additional fields and was not retried.",
    },
    0,
  );
}

void main();
