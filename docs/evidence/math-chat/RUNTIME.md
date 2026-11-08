# Loopback runtime package

Execution package for a Linux box that will receive `XAI_API_KEY` in the process environment. This build did not have that key. The no-key path was tested with mocks and an extracted server. This is not a live xAI success.

The earlier OpenAI archive is superseded. A single OpenAI attempt on the box returned `upstream_auth` and is not repeated here.

## Docs used for the provider

Consulted on 2026-11-08, without calling the API:

- [Models](https://docs.x.ai/developers/models): chat recommendation and price-table id `grok-4.7`. That is the default. It is not a statement that key `eqtxtChatTest` is entitled to it.
- [Comparison with Chat Completions](https://docs.x.ai/developers/model-capabilities/text/comparison): new calls use `POST https://api.x.ai/v1/responses`. `store` defaults to true; this server sends `store: false`.
- [Structured Outputs](https://docs.x.ai/developers/model-capabilities/text/structured-outputs): Responses uses `text.format` `{type:"json_schema", name, schema, strict:true}`.
- Optional OpenAI remains `POST https://api.openai.com/v1/chat/completions` only when `MATHBRIDGE_PROVIDER=openai`.

## Artifact

| Item | Value |
| --- | --- |
| Filename | `mathbridge-live-runtime.tar.gz` |
| SHA256 | `88c1d7a86a9716ac331940d95c5ccec0f23a870f09652f967f2c66db79d29f85` |
| Bytes | 2550802 |
| Sidecar | `mathbridge-live-runtime.tar.gz.sha256` |
| Tested commit | `ca9292a2066490992512bfff768ff8c2d2fc1393` |
| Built with | Node v22.23.4 |
| Agent path | `/opt/cursor/artifacts/mathbridge-live-runtime.tar.gz` |

The archive contains `server.mjs`, production `dist/`, `payload.json`, `build.json`, and `RUN.txt`. It has no `.env`, source tree, `node_modules`, or credential. `server.mjs` contains no `sk-` token.

## No-key test of the extracted archive

Keys were unset. `GET /api/chat` returned HTTP 200:

`provider: xai`, `configured: false`, `live: false`, `model: grok-4.7`, `endpoint: https://api.x.ai/v1/responses`, `keyEnvironmentVariable: XAI_API_KEY`, `structuredOutput: text.format json_schema`.

`GET /chat` returned HTTP 200. `POST /api/chat` with `payload.json` returned HTTP 503 `missing_api_key` and said no provider request was sent.

The first live call at `c696fa2` returned local 502 / `upstream_error` and said xAI returned HTTP 400 for model `grok-4.7`. The response body was not kept. xAI documents HTTP 404 for a model that was not found and HTTP 400 for an invalid argument. An incorrect key can also be reported as HTTP 400, so that call is not proof of a model entitlement failure and not proof of a schema failure. This build still uses `grok-4.7`. The JSON schema now uses only object, array, string, enum, required, and additionalProperties, matching the documented strict example, and the xAI request omits temperature. A failed response now includes `code` plus `upstream.status`, `upstream.type`, `upstream.code`, `upstream.param`, and a redacted `upstream.message`.

Unit tests after that change: 71 tests, 59 passed, 12 skipped, 0 failed. The live xAI test stayed skipped. Mock responses covered invalid schema, incorrect-key text inside HTTP 400, model not found, and quota. No call was made to api.x.ai.

## One server check after the key arrives

```sh
sha256sum -c mathbridge-live-runtime.tar.gz.sha256
tar -xzf mathbridge-live-runtime.tar.gz
cd mathbridge-live-runtime
node server.mjs
```

Pass `XAI_API_KEY` only through the process environment. Leave `XAI_MODEL` unset unless a prior response has `code` `model_unavailable`.

Ready check, which does not call xAI:

```sh
curl -sS http://127.0.0.1:5173/api/chat
```

Continue only when `configured` is true and `provider` is `xai`. `live` stays false on this GET.

One POST, not a loop:

```sh
curl -sS -D - http://127.0.0.1:5173/api/chat \
  -H 'content-type: application/json' \
  --data-binary @payload.json \
  -o response.json
```

`payload.json` is one user turn: text `Simplify ` plus inline LaTeX `\frac{1}{2}+\frac{1}{3}`. A live success is HTTP 200 with `ok: true`, `live: true`, `provider: "xai"`, and a validated `message`. Read `code` and `upstream` in `response.json` before another POST. `invalid_parameter` names a rejected field or schema in `upstream.param` and `upstream.message`. `model_unavailable` means that model id was not found. `upstream_auth` is a rejected credential, including when that text arrives on HTTP 400. `quota` is rate limit or billing. Do not change the model unless `code` is `model_unavailable`. Confirm the file contains no API key before sharing it, then send the same payload at most once more.

The box browser cannot open `127.0.0.1` after the intentional platform change confirmed on the Cursor forum. Do not change the bind address, add a proxy, tunnel, browser flag, firewall rule, or CDP bridge. The shell curl above is the supported check on that computer.
