# MathBridge Phase 0 report

Final verdict: **VERIFIED — Phase 0 acceptance gate passed.** No Phase 1 work was started.

## Implemented

Vite/TypeScript vanilla DOM application, two independent local chats, ordered text/math run editing, MathLive visual notation and templates, editable sent messages, bidirectional detached structured transfer, raw source and metadata inspection, inline/display modes, ChatGPT text preview/copy with feedback and selectable fallback, validated version 1 .eqtxt import/export, static adapter registry. Runtime fonts are local. No database, API key, Compute Engine or external inference service is required.

Modules: model, editor, chat, adapters and clipboard under src; fixtures and deterministic/browser tests under tests. README and ADAPTER_CONTRACT document operation and extension. Dependencies are pinned in package.json and lockfile. A local Git repository was initialized; no remote or push.

## Commands and direct results

Existing Node v24.22.2 / npm v11.19.1, loaded from nvm bin. Dependencies installed with project-local cache and --legacy-peer-deps; 0 reported vulnerabilities.

| Check | Actual command | Result |
|---|---|---|
| Production | `npm run build` | VERIFIED: TypeScript and Vite pass; 11 modules; JS 813.08 kB / gzip 224.91 kB |
| Unit | `npm test` | VERIFIED: 6 tests passed, 0 failed |
| Browser | `PLAYWRIGHT_BROWSERS_PATH=.browsers npm run smoke` | VERIFIED: 2 tests passed, 0 failed (7.5s final run) |
| Local HTTP | `curl -s --max-time 3 -o /dev/null -w '%{http_code}\n' http://127.0.0.1:5173` | VERIFIED: 200 |
| Source whitespace | `git diff --cached --check` | No errors across staged project files |

Browser binaries installed using `PLAYWRIGHT_BROWSERS_PATH=.browsers npx playwright install chromium`. Tests use one worker and project-local XDG config/cache; they run against the running loopback Vite server. Full final logs are preserved in docs/evidence. No cloud verifier was needed for deterministic assertions or clear screenshots.

## Acceptance checklist

| Test | Status | Evidence |
|---|---|---|
| 1 Composition | VERIFIED | Browser types prose, inserts fraction, types following prose, sends; 3 ordered runs and exact preview asserted |
| 2 Structured transfer | VERIFIED | Browser A→B retains 3 runs; keyboard Ctrl+A and 3/4 changes B to `\frac34`; A stays `\frac{1}{2}`. Unit test checks fresh IDs and both directions |
| 3 Inspector | VERIFIED | Raw source equals edited fraction, metadata/source/mode shown; display mode asserted. Corpus raw sources equal exact fixtures |
| 4 Native round trip | VERIFIED | Real downloaded .eqtxt reimported, downloaded again and deep-equal compared. Unit corpus includes mixed runs and both display modes; exact unchanged strings preserved |
| 5 Text fallback | VERIFIED | Exact mixed inline delimiters and display delimiters asserted; preview retained on denied clipboard; successful feedback tested with clipboard stub |
| 6 Error handling | VERIFIED | Browser imports malformed JSON and unsupported version, receives useful messages, retains both messages; unit tests reject invalid structures/modes/metadata/duplicate IDs |
| 7 Technical quality | VERIFIED | Production build, 6 unit tests, 2 full browser tests, fresh screenshot review; no page errors in workflow; corpus runtime has zero external requests |

The clipboard browser stubs test application behavior under success and denial. They do **not** claim a real OS clipboard round trip or external ChatGPT rich editing. Structured transfer is explicitly local data transfer.

## Browser observations

Firefox ESR was opened locally at the application URL; fresh desktop screenshot and accessibility evidence confirmed the titled application and side-by-side chats. Desktop-control mutation calls were blocked by never-approval policy; browser interaction verification used Playwright Chromium instead.

Fresh screenshots `docs/browser-desktop.png`, `docs/browser-mobile.png`, and `docs/browser-corpus.png` were visually inspected. Desktop shows separate original and edited fractions in the intended prose sequence. At 390×844, panels stack and the document has no horizontal overflow (automated assertion). Matrix, integral, nested fraction and error expression visibly render using local fonts. Long equations were widened after inspection. History scrolls independently when long; normal page scrolling reaches inspector/export tools.

`docs/verified-session.eqtxt` is the actual session retained from the browser download/reimport comparison. The error banner visible in final workflow screenshots is the intentional unsupported-version negative test; the intact messages below demonstrate no destructive acceptance of bad data.

## Failures and corrections

See docs/AUDIT.md for the concise audit. Setup repairs included nvm PATH, writable npm cache and Chromium config/cache. Added Vite CSS declarations for a TypeScript build error. Corrected browser status scoping and asynchronous MathLive focus timing. Stopped editing source during browser tests to avoid Vite reload disturbance. Accepted MathLive's supported post-edit serialization only after proving original sources stayed unchanged. Restarted an ended temporary dev process in a named XFCE terminal.

## Limitations and outstanding issues

No blocking outstanding issue. Session memory is volatile: users export sent history to save it; unsent drafts are excluded. Imports replace the current session and clear drafts after successful validation. Run insertion appends and history stays editable; this is intentionally a run editor rather than a full rich-text engine. Unchanged source is exact; actual MathLive edits may normalize LaTeX. Copy exports ordinary text, not universal editable math. Large-session performance was not benchmarked; validation imposes bounds. Vite emits a nonfatal >500 kB chunk advisory for MathLive; this is a single locally served library (~225 kB gzip) with ~300 kB local fonts. No dynamic plugin loading or future conversion formats.

## Handoff

Open **http://127.0.0.1:5173**. Server is in the **MathBridge development server** XFCE terminal, bound only to 127.0.0.1 with strict port 5173. Ctrl+C there stops it; `./scripts/dev.sh` restarts it. Firefox already has a local application tab. All work and the isolated Git repository are within /home/john/agent-workspace/mathbridge.
