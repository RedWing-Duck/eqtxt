import { test } from "node:test";
import assert from "node:assert/strict";
import { mathRun, message, textRun } from "../src/sdk";
import { handleMathChat, mathChatStatus } from "../src/exchange/handler";
import {
  MISSING_KEY_MESSAGE,
  OPENAI_CHAT_COMPLETIONS_URL,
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

test("missing API key never calls the provider and invents no equation", async () => {
  let called = false;
  const result = await handleMathChat(
    { turns: [userTurn()] },
    {
      env: {},
      fetchImpl: async () => {
        called = true;
        return jsonResponse(200, {});
      },
    },
  );
  assert.equal(called, false);
  assert.equal(result.status, 503);
  assert.equal(result.body.ok, false);
  if (result.body.ok) return;
  assert.equal(result.body.live, false);
  assert.equal(result.body.code, "missing_api_key");
  assert.equal(result.body.message, MISSING_KEY_MESSAGE);
  assert.equal(JSON.stringify(result.body).includes(KEY), false);
  assert.equal(mathChatStatus({}).configured, false);
  assert.equal(mathChatStatus({}).live, false);
  assert.equal(mathChatStatus({ OPENAI_API_KEY: KEY }).configured, true);
  assert.equal(mathChatStatus({ OPENAI_API_KEY: KEY }).live, false);
  const normalized = normalizeExchangeBody({
    ...result.body,
    equation: String.raw`\frac{9}{9}`,
  });
  assert.equal(normalized.ok, false);
  assert.equal("equation" in normalized, false);
});

test("invalid requests and malformed model output produce errors, not equations", async () => {
  let calls = 0;
  const fetchImpl: typeof fetch = async () => {
    calls += 1;
    return jsonResponse(200, {
      choices: [{ message: { content: "The answer is one half." } }],
    });
  };
  const invalid = await handleMathChat(
    { turns: [] },
    { env: { OPENAI_API_KEY: KEY }, fetchImpl },
  );
  assert.equal(calls, 0);
  assert.equal(invalid.status, 400);
  assert.equal(invalid.body.ok, false);
  const prose = await handleMathChat(
    { turns: [userTurn()] },
    { env: { OPENAI_API_KEY: KEY }, fetchImpl },
  );
  assert.equal(calls, 1);
  assert.equal(prose.status, 502);
  assert.equal(prose.body.ok, false);
  if (!prose.body.ok) assert.equal(prose.body.code, "invalid_model_output");
  assert.equal(JSON.stringify(prose).includes("\\frac"), false);
});

test("a fenced mathematical JSON reply is accepted only as a validated message", async () => {
  const seen: { url?: string; authorization?: string; latex?: string } = {};
  const result = await handleMathChat(
    { turns: [userTurn(String.raw`\frac{3}{4}`)] },
    {
      env: { OPENAI_API_KEY: KEY, OPENAI_MODEL: "gpt-4o-mini" },
      fetchImpl: async (url, init) => {
        seen.url = url;
        seen.authorization = init.headers.authorization;
        const body = JSON.parse(init.body) as {
          model: string;
          messages: { content: string }[];
        };
        assert.equal(body.model, "gpt-4o-mini");
        seen.latex = body.messages.at(-1)?.content;
        const content =
          "```json\n" +
          JSON.stringify({
            blocks: [
              {
                runs: [
                  { type: "text", text: "Edited value " },
                  {
                    type: "math",
                    latex: String.raw`\frac{3}{4}`,
                    mode: "display",
                  },
                ],
              },
            ],
          }) +
          "\n```";
        return jsonResponse(200, {
          choices: [{ message: { content } }],
        });
      },
    },
  );
  assert.equal(seen.url, OPENAI_CHAT_COMPLETIONS_URL);
  assert.equal(seen.authorization, `Bearer ${KEY}`);
  assert.match(seen.latex ?? "", /\\frac\{3\}\{4\}/);
  assert.equal(result.status, 200);
  assert.equal(result.body.ok, true);
  if (!result.body.ok) return;
  assert.equal(result.body.live, true);
  assert.equal(result.body.provider, "openai");
  const math = result.body.message.blocks[0].runs[1];
  assert.equal(math.kind, "math");
  if (math.kind !== "math") return;
  assert.equal(math.source, String.raw`\frac{3}{4}`);
  assert.equal(math.mode, "display");
  assert.equal(math.metadata.origin, "openai:chat-completions");
  assert.equal(JSON.stringify(result.body).includes(KEY), false);
  const shown = normalizeExchangeBody(result.body);
  assert.equal(shown.ok, true);
});

test("provider auth, secret echo, and timeout do not invent an equation", async () => {
  const auth = await handleMathChat(
    { turns: [userTurn()] },
    {
      env: { OPENAI_API_KEY: KEY },
      fetchImpl: async () =>
        jsonResponse(401, { error: { message: "invalid credential" } }),
    },
  );
  assert.equal(auth.status, 502);
  assert.equal(auth.body.ok, false);
  if (!auth.body.ok) assert.equal(auth.body.code, "upstream_auth");
  assert.equal(JSON.stringify(auth).includes(KEY), false);

  const echoed = await handleMathChat(
    { turns: [userTurn()] },
    {
      env: { OPENAI_API_KEY: KEY },
      fetchImpl: async () =>
        jsonResponse(401, { error: { message: `leaked ${KEY}` } }),
    },
  );
  assert.equal(echoed.body.ok, false);
  assert.equal(JSON.stringify(echoed).includes(KEY), false);
  if (!echoed.body.ok) assert.equal(echoed.body.code, "upstream_error");

  const timeout = await handleMathChat(
    { turns: [userTurn()] },
    {
      env: { OPENAI_API_KEY: KEY },
      timeoutMs: 20,
      fetchImpl: (_url, init) => {
        assert.ok(init.signal instanceof AbortSignal);
        throw Object.assign(new Error("aborted"), { name: "AbortError" });
      },
    },
  );
  assert.equal(timeout.status, 504);
  assert.equal(timeout.body.ok, false);
  if (!timeout.body.ok) assert.equal(timeout.body.code, "timeout");
});

test(
  "live OpenAI mathematical exchange",
  {
    skip: process.env.EQTXT_LIVE_OPENAI === "1" && process.env.OPENAI_API_KEY?.trim()
      ? false
      : "not a live success: no OPENAI_API_KEY is available to this process, and EQTXT_LIVE_OPENAI is not 1",
  },
  async () => {
    const result = await handleMathChat(
      { turns: [userTurn()] },
      { env: process.env, timeoutMs: 30_000 },
    );
    assert.equal(result.status, 200);
    assert.equal(result.body.ok, true);
    if (!result.body.ok) return;
    assert.equal(result.body.live, true);
    assert.equal(JSON.stringify(result.body).includes(process.env.OPENAI_API_KEY ?? "missing-key"), false);
  },
);
