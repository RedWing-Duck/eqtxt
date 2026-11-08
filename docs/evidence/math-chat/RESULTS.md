# Math chat evidence

Non-live. No `OPENAI_API_KEY` was available in this environment, so no provider request was sent and the live exchange milestone is not complete. These files are outputs from this import, not restored historical `docs/evidence` from the source snapshot.

## Commands

Node v22.23.4, npm 10.9.9. Dependencies from the pinned lockfile:

```
npm ci --cache .npm-cache --legacy-peer-deps
```

Unit tests (`docs/evidence/math-chat/unit-test.txt`):

```
npm test
```

Result: 70 tests, 58 passed, 12 skipped, 0 failed, exit 0.

Skipped on purpose:

- 10 DOCX tests because `synthetic-fraction.docx`, `synthetic-corpus.docx`, and `libreoffice-edited.docx` were excluded from the snapshot and were not regenerated.
- Phase 0/1 file test because `docs/verified-session.eqtxt` and `docs/evidence/phase1/*` were not in the snapshot and were not fabricated.
- `live OpenAI mathematical exchange` because `OPENAI_API_KEY` is absent and `EQTXT_LIVE_OPENAI` is not `1`. This skip is not a live success.

Typecheck and production build:

```
npm run typecheck
npm run build
```

Both exited 0. Vite still prints the existing large-chunk advisory for MathJSON.

Headless Chromium (`docs/evidence/math-chat/browser-test.txt`):

```
PLAYWRIGHT_BROWSERS_PATH=.browsers MATHBRIDGE_EVIDENCE_DIR=docs/evidence/math-chat \
  npx playwright test tests/math-exchange.spec.ts tests/single-chat.spec.ts tests/context-menu.spec.ts
```

Result: 11 passed, exit 0. This is browser UI and clipboard behavior, not a live model call. Right-click math tools, the formatting ribbon, edited-equation round trip, and the missing-key notice were covered. `math-exchange-non-live.png` is the exchange screenshot.

Loopback API, with the dev server on 127.0.0.1:5173 and no key in the environment:

- `GET /api/chat` returned `configured: false`, `live: false`, provider `openai`, model `gpt-4o-mini`, endpoint `https://api.openai.com/v1/chat/completions`, key variable `OPENAI_API_KEY`.
- `POST /api/chat` with an empty turn list returned HTTP 400 `invalid_request`.
- `POST /api/chat` with one user equation returned HTTP 503 `missing_api_key` and the same notice shown in the page. The response had no assistant message.

## What was not verified

A real OpenAI mathematical reply. Set `OPENAI_API_KEY` on the server process and, for the unit test only, also `EQTXT_LIVE_OPENAI=1`. Do not put the key in the browser, the repository, or logs.

Firefox, X11 clipboard, and LibreOffice paths were not re-run. Binary DOCX fixtures remain absent. The `/interop` page is still the experimental DOCX/OMML lab, not a word processor.
