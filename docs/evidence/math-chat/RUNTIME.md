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
| SHA256 | `a8a66063e762d42838ce109198b2d98b158345016544fcc90743888dfd3d1b1e` |
| Bytes | 2551764 |
| Sidecar | `mathbridge-live-runtime.tar.gz.sha256` |
| Tested commit | `c696fa2e0668899778177b9591497248f51ddc82` |
| Built with | Node v22.23.4 |
| Agent path | `/opt/cursor/artifacts/mathbridge-live-runtime.tar.gz` |

The archive contains `server.mjs`, production `dist/`, `payload.json`, `build.json`, and `RUN.txt`. It has no `.env`, source tree, `node_modules`, or credential. `server.mjs` contains no `sk-` token.

## No-key test of the extracted archive

Keys were unset. `GET /api/chat` returned HTTP 200:

`provider: xai`, `configured: false`, `live: false`, `model: grok-4.7`, `endpoint: https://api.x.ai/v1/responses`, `keyEnvironmentVariable: XAI_API_KEY`, `structuredOutput: text.format json_schema`.

`GET /chat` returned HTTP 200. `POST /api/chat` with `payload.json` returned HTTP 503 `missing_api_key` and said no provider request was sent.

Unit tests on this commit's parent tree, re-run before packaging: 71 tests, 59 passed, 12 skipped, 0 failed. The live xAI test stayed skipped. Playwright `tests/math-exchange.spec.ts` passed and showed the `XAI_API_KEY` notice. Those are not live provider calls.

## One server check after the key arrives

```sh
sha256sum -c mathbridge-live-runtime.tar.gz.sha256
tar -xzf mathbridge-live-runtime.tar.gz
cd mathbridge-live-runtime
node server.mjs
```

Pass `XAI_API_KEY` only through the process environment. Optional `XAI_MODEL` replaces `grok-4.7` with another documented id that key can call.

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

`payload.json` is one user turn: text `Simplify ` plus inline LaTeX `\frac{1}{2}+\frac{1}{3}`. A live success is HTTP 200 with `ok: true`, `live: true`, `provider: "xai"`, and a validated `message`. HTTP 401 or 403 means the credential was rejected. Another HTTP error for model `grok-4.7` means this key cannot use that id; set `XAI_MODEL` and send the payload once more. Do not put the key in the output file.

The box browser cannot open `127.0.0.1` after the intentional platform change confirmed on the Cursor forum. Do not change the bind address, add a proxy, tunnel, browser flag, firewall rule, or CDP bridge. The shell curl above is the supported check on that computer.
