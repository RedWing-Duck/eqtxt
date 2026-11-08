# Loopback runtime package

Execution package for a Linux box that already has `OPENAI_API_KEY` in the process environment. This build did not have that key. The no-key path was tested. This is not a live OpenAI success.

## Artifact

| Item | Value |
| --- | --- |
| Filename | `mathbridge-live-runtime.tar.gz` |
| SHA256 | `f909d5fd95a4f6bbc2a5cf210bda1bc0e2edab4446122b06c86a71140195611d` |
| Bytes | 2551391 |
| Sidecar | `mathbridge-live-runtime.tar.gz.sha256` |
| Tested commit | `e86af68b8d1d97c2ae9f261f68daeeee19ff2d80` |
| Built with | Node v22.23.4 |
| Agent path | `/opt/cursor/artifacts/mathbridge-live-runtime.tar.gz` |

The archive contains `server.mjs` (28,137 bytes, dependencies bundled), `dist/` production assets, `payload.json`, `build.json`, and `RUN.txt`. It has no `.env`, source tree, `node_modules`, or credential file. `server.mjs` does not contain `mathlive` or an `sk-` token.

## No-key test of the extracted archive

`env -u OPENAI_API_KEY -u OPENAI_MODEL node server.mjs` listened on `127.0.0.1:5173` and printed `openai configured: false`.

- `GET /api/chat` returned HTTP 200, `configured: false`, `live: false`, provider `openai`, model `gpt-4o-mini`.
- `GET /chat` returned HTTP 200.
- `GET /assets/index-DDmaH6aG.js` returned HTTP 200.
- `POST /api/chat` with `payload.json` returned HTTP 503 `missing_api_key`. The message says no provider request was sent and no equation was invented.

Unit tests at this commit: `npm test` — 72 tests, 60 passed, 12 skipped, 0 failed. The same 12 skips remain. `npm run build` ran as part of packaging and passed.

## One live check on the coordinator box

Node 22.12 or newer. Do not write the key into a file.

```sh
sha256sum -c mathbridge-live-runtime.tar.gz.sha256
tar -xzf mathbridge-live-runtime.tar.gz
cd mathbridge-live-runtime
node server.mjs
```

Pass `OPENAI_API_KEY` only through the process environment. Optional `OPENAI_MODEL` overrides `gpt-4o-mini`.

Ready check, which does not call OpenAI:

```sh
curl -sS http://127.0.0.1:5173/api/chat
```

Continue only when `configured` is true. `live` stays false on this GET.

Page: `http://127.0.0.1:5173/chat`

Make one browser send of a single equation and record that screen. A live success shows an Assistant message with readable mathematics. Record only after that reply is visible, and keep the key off the recording.

If a display is not available, replace that browser send with one curl. Do not do both.

```sh
curl -sS -D - http://127.0.0.1:5173/api/chat \
  -H 'content-type: application/json' \
  --data-binary @payload.json \
  -o response.json
```

`payload.json` is one user turn: text `Simplify ` plus inline LaTeX `\frac{1}{2}+\frac{1}{3}`. A live success is HTTP 200 with `ok: true`, `live: true`, `provider: "openai"`, and a validated `message`. HTTP 401/403 means the credential was rejected. That is not a live success.
