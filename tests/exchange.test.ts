import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { mathRun, message, textRun } from "../src/sdk";
import { handleMathChat, mathChatStatus } from "../src/exchange/handler";
import {
  MISSING_KEY_MESSAGE,
  OPENAI_CHAT_COMPLETIONS_URL,
  XAI_RESPONSES_URL,
  messageFromWire,
  messageToWire,
  normalizeExchangeBody,
  type ExchangeTurn,
} from "../src/exchange/transcript";

const KEY = "unit-test-credential";

function userTurn(source = String.raw`\frac{1}{2}`): ExchangeTurn {
  const draft = message();
  const math = mathRun(source);
  draft.blocks[0].runs = [{ ...textRun(), text: "Consider " }, math];
  return { role: "user", message: draft };
}

function jsonResponse(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });
}

test("serialization keeps an edited equation coherent", () => {
  const draft = message();
  const math = mathRun(String.raw`\frac{1}{2}`);
  draft.blocks[0].runs = [{ ...textRun(), text: "Consider " }, math];
  math.source = String.raw`\frac{3}{4}`;
  math.metadata.edited = true;
  const wire = messageToWire(draft);
  assert.deepEqual(wire, {
    blocks: [
      {
        runs: [
          { type: "text", text: "Consider " },
          { type: "math", latex: String.raw`\frac{3}{4}`, mode: "inline" },
        ],
      },
    ],
  });
  assert.equal(math.metadata.originalSource, String.raw`\frac{1}{2}`);
  assert.equal(math.metadata.edited, true);
  const restored = messageFromWire(wire, "roundtrip");
  const restoredMath = restored.blocks[0].runs[1];
  assert.equal(restoredMath.kind, "math");
  if (restoredMath.kind !== "math") return;
  assert.equal(restoredMath.source, String.raw`\frac{3}{4}`);
  assert.equal(restoredMath.mode, "inline");
  assert.equal(restoredMath.metadata.originalSource, String.raw`\frac{3}{4}`);
  assert.equal(restoredMath.metadata.edited, false);
  assert.deepEqual(messageToWire(restored), wire);
});

test("readable markup still describes an edited fraction", async () => {
  const { convertLatexToMarkup } = await import("mathlive");
  const source = String.raw`\frac{3}{4}`;
  const markup = convertLatexToMarkup(source, { defaultMode: "inline-math" });
  assert.equal(typeof markup, "string");
  assert.match(markup, />3</);
  assert.match(markup, />4</);
  assert.doesNotMatch(markup, /<script|javascript:|onerror=/i);
});

const wire = {
  blocks: [
    {
      runs: [
        { type: "text", text: "Edited value " },
        { type: "math", latex: String.raw`\frac{3}{4}`, mode: "display" },
      ],
    },
  ],
};

test("missing xAI key never calls the provider, even if an OpenAI key is present", async () => {
  let called = false;
  const fetchImpl = async () => {
    called = true;
    return jsonResponse(200, {});
  };
  const result = await handleMathChat({ turns: [userTurn()] }, { env: {}, fetchImpl });
  assert.equal(called, false);
  assert.equal(result.status, 503);
  assert.equal(result.body.ok, false);
  if (result.body.ok) return;
  assert.equal(result.body.code, "missing_api_key");
  assert.equal(result.body.message, MISSING_KEY_MESSAGE);
  assert.match(result.body.message, /XAI_API_KEY/);
  const leftover = await handleMathChat(
    { turns: [userTurn()] },
    { env: { OPENAI_API_KEY: KEY }, fetchImpl },
  );
  assert.equal(called, false);
  assert.equal(leftover.status, 503);
  assert.equal(mathChatStatus({}).provider, "xai");
  assert.equal(mathChatStatus({}).configured, false);
  assert.equal(mathChatStatus({}).model, "grok-4.7");
  assert.equal(mathChatStatus({ XAI_API_KEY: KEY }).configured, true);
  assert.equal(mathChatStatus({ XAI_API_KEY: KEY }).live, false);
  const normalized = normalizeExchangeBody({ ...result.body, equation: String.raw`\frac{9}{9}` });
  assert.equal(normalized.ok, false);
  assert.equal("equation" in normalized, false);
});

test("mock xAI responses: invalid, prose, structured math, auth, and timeout", async () => {
  let calls = 0;
  const prose = await handleMathChat(
    { turns: [userTurn()] },
    {
      env: { XAI_API_KEY: KEY },
      fetchImpl: async () => {
        calls += 1;
        return jsonResponse(200, {
          output: [
            {
              type: "message",
              content: [{ type: "output_text", text: "The answer is one half." }],
            },
          ],
        });
      },
    },
  );
  assert.equal(calls, 1);
  assert.equal(prose.status, 502);
  assert.equal(prose.body.ok, false);
  if (!prose.body.ok) assert.equal(prose.body.code, "invalid_model_output");
  const seen: { url?: string; body?: Record<string, unknown> } = {};
  const ok = await handleMathChat(
    { turns: [userTurn(String.raw`\frac{3}{4}`)] },
    {
      env: { XAI_API_KEY: KEY, XAI_MODEL: "grok-4.6" },
      fetchImpl: async (url, init) => {
        seen.url = url;
        seen.body = JSON.parse(init.body);
        assert.equal(init.headers.authorization, `Bearer ${KEY}`);
        return jsonResponse(200, {
          output: [
            { type: "reasoning", content: [{ type: "reasoning_text", text: "hidden" }] },
            { type: "message", content: [{ type: "output_text", text: JSON.stringify(wire) }] },
          ],
        });
      },
    },
  );
  assert.equal(seen.url, XAI_RESPONSES_URL);
  assert.equal(seen.body?.model, "grok-4.6");
  assert.equal(seen.body?.store, false);
  assert.equal("temperature" in (seen.body ?? {}), false);
  assert.equal(
    (seen.body?.text as { format?: { type?: string; name?: string; strict?: boolean } })?.format
      ?.type,
    "json_schema",
  );
  assert.equal(ok.status, 200);
  assert.equal(ok.body.ok, true);
  if (!ok.body.ok) return;
  assert.equal(ok.body.provider, "xai");
  assert.equal(ok.body.live, true);
  const math = ok.body.message.blocks[0].runs[1];
  assert.equal(math.kind, "math");
  if (math.kind === "math") {
    assert.equal(math.source, String.raw`\frac{3}{4}`);
    assert.equal(math.mode, "display");
    assert.equal(math.metadata.origin, "xai:responses");
  }
  assert.equal(JSON.stringify(ok.body).includes(KEY), false);
  assert.equal(normalizeExchangeBody(ok.body).ok, true);
  const auth = await handleMathChat(
    { turns: [userTurn()] },
    {
      env: { XAI_API_KEY: KEY },
      fetchImpl: async () =>
        jsonResponse(400, {
          error: {
            type: "invalid_request_error",
            code: "invalid_json_schema",
            param: "text.format",
            message: `Invalid schema near ${KEY}`,
          },
        }),
    },
  );
  assert.equal(auth.body.ok, false);
  if (!auth.body.ok) {
    assert.equal(auth.body.code, "invalid_parameter");
    assert.equal(auth.body.upstream?.status, 400);
    assert.equal(auth.body.upstream?.code, "invalid_json_schema");
    assert.equal(auth.body.upstream?.param, "text.format");
    assert.match(auth.body.message, /invalid_json_schema/);
  }
  assert.equal(JSON.stringify(auth).includes(KEY), false);
  const keyOn400 = await handleMathChat(
    { turns: [userTurn()] },
    {
      env: { XAI_API_KEY: KEY },
      fetchImpl: async () =>
        jsonResponse(400, { error: { message: `Incorrect API key provided: ${KEY}` } }),
    },
  );
  assert.equal(keyOn400.body.ok, false);
  if (!keyOn400.body.ok) assert.equal(keyOn400.body.code, "upstream_auth");
  assert.equal(JSON.stringify(keyOn400).includes(KEY), false);
  const modelMissing = await handleMathChat(
    { turns: [userTurn()] },
    {
      env: { XAI_API_KEY: KEY },
      fetchImpl: async () =>
        jsonResponse(404, {
          error: { code: "model_not_found", message: "The model grok-4.7 does not exist" },
        }),
    },
  );
  assert.equal(modelMissing.body.ok, false);
  if (!modelMissing.body.ok) assert.equal(modelMissing.body.code, "model_unavailable");
  const quota = await handleMathChat(
    { turns: [userTurn()] },
    {
      env: { XAI_API_KEY: KEY },
      fetchImpl: async () =>
        jsonResponse(429, {
          error: { code: "insufficient_quota", message: "Quota exceeded" },
        }),
    },
  );
  assert.equal(quota.body.ok, false);
  if (!quota.body.ok) assert.equal(quota.body.code, "quota");
  const rejected = await handleMathChat(
    { turns: [userTurn()] },
    {
      env: { XAI_API_KEY: KEY },
      fetchImpl: async () => jsonResponse(401, { error: { message: "invalid credential" } }),
    },
  );
  assert.equal(rejected.body.ok, false);
  if (!rejected.body.ok) assert.equal(rejected.body.code, "upstream_auth");
  const timeout = await handleMathChat(
    { turns: [userTurn()] },
    {
      env: { XAI_API_KEY: KEY },
      timeoutMs: 20,
      fetchImpl: (_url, init) => {
        assert.ok(init.signal instanceof AbortSignal);
        throw Object.assign(new Error("aborted"), { name: "AbortError" });
      },
    },
  );
  assert.equal(timeout.status, 504);
  if (!timeout.body.ok) assert.equal(timeout.body.code, "timeout");
});

test("optional OpenAI chat completions stays behind MATHBRIDGE_PROVIDER=openai", async () => {
  let called = false;
  const blocked = await handleMathChat(
    { turns: [userTurn()] },
    {
      env: { XAI_API_KEY: KEY, MATHBRIDGE_PROVIDER: "other" },
      fetchImpl: async () => {
        called = true;
        return jsonResponse(200, {});
      },
    },
  );
  assert.equal(called, false);
  assert.equal(blocked.status, 500);
  const result = await handleMathChat(
    { turns: [userTurn(String.raw`\frac{3}{4}`)] },
    {
      env: { MATHBRIDGE_PROVIDER: "openai", OPENAI_API_KEY: KEY, OPENAI_MODEL: "gpt-4o-mini" },
      fetchImpl: async (url, init) => {
        assert.equal(url, OPENAI_CHAT_COMPLETIONS_URL);
        const body = JSON.parse(init.body) as {
          model: string;
          messages: { content: string }[];
          response_format: { type: string };
        };
        assert.equal(body.model, "gpt-4o-mini");
        assert.equal(body.response_format.type, "json_schema");
        assert.match(body.messages.at(-1)?.content ?? "", /\\frac\{3\}\{4\}/);
        return jsonResponse(200, { choices: [{ message: { content: JSON.stringify(wire) } }] });
      },
    },
  );
  assert.equal(result.body.ok, true);
  if (!result.body.ok) return;
  assert.equal(result.body.provider, "openai");
  const math = result.body.message.blocks[0].runs[1];
  if (math.kind === "math") assert.equal(math.metadata.origin, "openai:chat-completions");
});

test("diagnostic request contract is only the documented model and input fields", () => {
  const request = JSON.parse(
    readFileSync(new URL("../runtime/xai-diagnose-request.json", import.meta.url), "utf8"),
  );
  assert.deepEqual(Object.keys(request).sort(), ["input", "model"]);
  assert.equal(request.model, "grok-4.7");
  assert.equal(typeof request.input, "string");
  assert.match(request.input, /half/);
});

test("xAI responses error string is the reason, not only invalid-argument", async () => {
  const documented = await handleMathChat(
    { turns: [userTurn()] },
    {
      env: { XAI_API_KEY: KEY },
      fetchImpl: async () =>
        jsonResponse(400, {
          code: "invalid-argument",
          error: "Model grok-4.3 does not support parameter presencePenalty.",
        }),
    },
  );
  assert.equal(documented.body.ok, false);
  if (!documented.body.ok) {
    assert.equal(documented.body.upstream?.code, "invalid-argument");
    assert.match(
      documented.body.upstream?.reason ?? "",
      /does not support parameter presencePenalty/,
    );
    assert.match(documented.body.message, /does not support parameter presencePenalty/);
  }
  assert.equal(JSON.stringify(documented).includes(KEY), false);
  const content = await handleMathChat(
    { turns: [userTurn()] },
    {
      env: { XAI_API_KEY: KEY },
      fetchImpl: async () =>
        jsonResponse(400, {
          code: "Client specified an invalid argument",
          error:
            "Invalid request content: Each message must have at least one content element.",
        }),
    },
  );
  assert.equal(content.body.ok, false);
  if (!content.body.ok)
    assert.match(
      content.body.message,
      /Each message must have at least one content element/,
    );
});

test(
  "live xAI mathematical exchange",
  {
    skip:
      process.env.EQTXT_LIVE_XAI === "1" && process.env.XAI_API_KEY?.trim()
        ? false
        : "not a live success: no XAI_API_KEY is available to this process, and EQTXT_LIVE_XAI is not 1. This mock suite did not call api.x.ai.",
  },
  async () => {
    const result = await handleMathChat(
      { turns: [userTurn()] },
      { env: process.env, timeoutMs: 30_000 },
    );
    assert.equal(result.status, 200);
    assert.equal(result.body.ok, true);
    if (!result.body.ok) return;
    assert.equal(result.body.provider, "xai");
    assert.equal(JSON.stringify(result.body).includes(process.env.XAI_API_KEY ?? "missing-key"), false);
  },
);
