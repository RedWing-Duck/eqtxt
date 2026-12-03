# Loopback runtime package

This record uses the filenames from the original run. Current builds use `eqtxt-live-runtime.tar.gz`.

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
| SHA256 | `8501898d02b1827fc45f65b86a66506ca3d631d8fee7a372ddcbb4f6544d0582` |
| Bytes | 2560050 |
| Sidecar | `mathbridge-live-runtime.tar.gz.sha256` |
| Tested commit | `0387226571dd4abc310bb4f4bb96b7b2ce30fbf6` |
| Built with | Node v22.23.4 |
| Agent path | `/opt/cursor/artifacts/mathbridge-live-runtime.tar.gz` |

The archive contains `server.mjs`, production `dist/`, `payload.json`, `build.json`, and `RUN.txt`. It has no `.env`, source tree, `node_modules`, or credential. `server.mjs` contains no `sk-` token.

## No-key test of the extracted archive

Keys were unset. `GET /api/chat` returned HTTP 200:

`provider: xai`, `configured: false`, `live: false`, `model: grok-4.7`, `endpoint: https://api.x.ai/v1/responses`, `keyEnvironmentVariable: XAI_API_KEY`, `structuredOutput: text.format json_schema`.

`GET /chat` returned HTTP 200. `POST /api/chat` with `payload.json` returned HTTP 503 `missing_api_key` and said no provider request was sent.

The call at `ca9292a` returned `invalid_parameter`, HTTP 400, and `upstream.code` `invalid-argument`, with no reason text. xAI Responses errors put that text in a top-level string field named `error`, next to `code`. The parser only read `error.message` when `error` was an object, so the parameter sentence was dropped. The model id is still `grok-4.7`. No further provider call was made here.

The archive adds `xai-diagnose.mjs` and `xai-diagnose-request.json`. That request has only the documented fields `model` and `input`. Run it once. The result file keeps `upstream.reason` from the string `error` field. It does not store the API key or request headers. Do not resend `payload.json` until that reason is known.

Unit tests: 73 tests, 61 passed, 12 skipped, 0 failed. Mocks use the observed `{code, error: string}` body, including `Model grok-4.3 does not support parameter presencePenalty.` and `Each message must have at least one content element.` The assertions require that sentence, not only the code. The live test stayed skipped.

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

One diagnostic POST, not a retry of `payload.json`:

```sh
node xai-diagnose.mjs
```

Read `xai-diagnose-result.json`. The field that names the rejected argument is `upstream.reason`. `upstream.code` `invalid-argument` alone is not the reason. Do not change `grok-4.7` from this result. Confirm the file contains no API key before sharing it.

The box browser cannot open `127.0.0.1` after the intentional platform change confirmed on the Cursor forum. Do not change the bind address, add a proxy, tunnel, browser flag, firewall rule, or CDP bridge. The shell curl above is the supported check on that computer.
