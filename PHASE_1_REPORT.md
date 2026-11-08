# MathBridge Phase 1 report

**Final verdict: VERIFIED — Phase 1 acceptance gate passed.** Phase 2 was not started. The approved MathLive editor and canonical model were preserved.

## Baseline and Git

Inspected the repository, Phase 0 report, adapter contract and implementation before modification. Created approved Phase 0 checkpoint `65f2fb9` and local branch `phase1-clipboard`. No remote was added or pushed. No dependency or global configuration changes were required.

Baseline: six unit tests passed and production build passed. The first two browser tests failed because Vite was stopped (ERR_CONNECTION_REFUSED). Started the loopback server, reran the existing tests unchanged, and both passed (9.2 seconds). Baseline logs are in docs/evidence/phase1. Phase 0 screenshot/session artifacts were preserved from the checkpoint; new regression artifacts are stored separately in Phase 1 evidence.

## Implemented

- Copy structured for selected messages or equations; always prepares HTML and readable plain text, with feature-detected optional custom native MIME.
- Paste structured reads actual browser clipboard data, prioritizes validated native data, then supported HTML, then plain text. It appends an independently editable message to the chosen/last-focused chat and preserves existing history and drafts.
- A read-only keyboard fallback field implements trusted browser copy/paste events for Ctrl+C/Ctrl+V and standard browser menus. No app-memory/storage/channel transport exists.
- Clipboard inspector shows available MIME types, selected representation, native recovery, warnings, and separate text, math structure, source, visual and editability fidelity. Visual fidelity stays partial; no mathematical equivalence is inferred.
- Native payloads reuse the version 1 .eqtxt model and adapter validation, including exact ordered runs, source, display mode and metadata. Pasted IDs are regenerated with the existing detached transfer function, only after genuine clipboard recovery.
- HTML is DOM-built and carries a documented attribute-escaped native payload plus readable paragraphs/spans. Imported markup is parsed detached, checked, and never mounted. Safe foreign HTML is reduced to text with explicit loss warnings; unsafe/unsupported elements and event/resource attributes are rejected.
- Plain-text import reconstructs only explicit inline/display LaTeX delimiters; arbitrary unmarked prose is not mathematically reconstructed. Original metadata/IDs cannot be recovered from plain text.
- Bounds: 1 MB UTF-8 per representation, 100 blocks and 1000 runs per clipboard message; existing schema, version, IDs, modes and metadata validation remains authoritative. Malformed richer native data fails closed without silent downgrade.

Clipboard modules are separate from the model, MathLive, chat state and file adapters. Existing two-chat composition, local transfer, source inspection, .eqtxt files, ChatGPT text export and responsive layout remain operational.

## Actual commands and final results

Using existing Node 24.22.2 and project-local browser binaries:

| Command | Result |
|---|---|
| `npm run build` | VERIFIED: TypeScript/Vite pass; 13 modules; JS 822.82 kB / gzip 228.04 kB |
| `npm test` | VERIFIED: 10 passed, 0 failed (6 existing + 4 clipboard tests) |
| `PLAYWRIGHT_BROWSERS_PATH=.browsers npm run smoke` | VERIFIED: 9 passed, 0 failed (40.8 seconds; 2 existing + 7 Phase 1 tests) |
| `node tests/firefox-clipboard.mjs` | VERIFIED: separate real system Firefox ESR scenario; native mixed-message copy/paste, exact source and keyboard editing |
| `curl -s --max-time 3 -o /dev/null -w '%{http_code}\n' http://127.0.0.1:5173` | VERIFIED: 200 at handoff |
| `git diff --check` | VERIFIED: no whitespace errors in the final Phase 1 diff |

Logs, JSON evidence and screenshots: `docs/evidence/phase1/`. Build retains the existing nonfatal MathLive >500 kB chunk advisory. Phase 1 adds about 3 kB gzip to the application bundle, with no new runtime dependencies.

## Real clipboard evidence versus mocks

Six Phase 1 Playwright tests perform **actual headed X11 clipboard operations**, with real navigator.clipboard or trusted keyboard events:

1. Mixed-message native round trip: independent Chromium contexts, source context closed before receiving; xclip independently reads the actual OS HTML/plain-text selections. Destination recovers three ordered runs and exact `\frac{1}{2}`; real keyboard editing yields `\frac34`.
2. HTML-only clipboard: all four exact required corpus sources, display modes and original-source metadata recovered. Custom MIME is intentionally absent.
3. Plain-text clipboard: explicit inline/display delimiters reconstruct four ordered runs through a real Ctrl+V event into Chat B, with partial-fidelity reporting.
4. Unsafe/malformed HTML clipboard: Chromium sanitizer safely removes an event handler before import; recovery is reported as partial text, with no execution. Recognized malformed/future HTML carriers are rejected without changing history. An additional deterministic direct-parser assertion rejects raw unsafe markup (that assertion alone is not clipboard evidence).
5. Keyboard copy of a selected display equation: overwrite OS clipboard with a sentinel, Ctrl+C in fallback field, independently verify replacement HTML/plain text using xclip, then paste twice and confirm distinct IDs and retained display mode.
6. Actual custom MIME invalid inputs: malformed JSON, unsupported schema version, invalid mathematical metadata and >1 MB content are rejected; history remains intact.

One Phase 1 Playwright test deliberately **mocks** permission denial and API absence to test explanations, focus and history preservation. The original Phase 0 workflow also retains its existing mocked ChatGPT text-copy success/denial checks. These mocks are not counted as proof of clipboard transport. Unit tests are deterministic model/parser validation, not OS clipboard proof.

A separate system Firefox ESR 140.15.0 scenario uses standard WebDriver BiDi trusted pointer/key gestures in an isolated local profile. It writes the actual clipboard, checks text via xclip, closes the source tab, pastes native HTML in another tab, verifies three ordered runs and exact source, and edits the fraction with real keyboard events. No clipboard mock, clipboard preference override, invalid-certificate exception or permission bypass is used. The observed same-origin async read succeeded without a prompt.

## Browser compatibility observed

| Browser | Rich API | Custom MIME | Native recovery | Permission observation |
|---|---|---|---|---|
| Chromium 156.0.8078.4, headed | read/write HTML/plain text passed | supports true; actual write/read passed | Exact native recovery in separate contexts | Normal automation permission grants; focused pages |
| Firefox ESR 140.15.0, headed | read/write HTML/plain text passed | supports false; correctly omitted | Exact recovery from HTML in separate tabs | Trusted gesture; same-origin read succeeded |

Full corpus/negative/keyboard clipboard coverage is Chromium-only. Firefox keyboard MathLive editing is verified; its clipboard keyboard fallback was not needed in the successful native scenario. Actual OS-level permission denial, cross-browser transport, Android devices, and non-MathBridge receiving applications were not tested. No compatibility claim is made for them. Layout at 390×844 has no page horizontal overflow; fresh Chromium/Firefox screenshots were inspected.

## Acceptance gate

| Required condition | Verdict | Evidence |
|---|---|---|
| Actual system clipboard copy | VERIFIED | Headed browser writes plus independent xclip reads |
| Independent page paste and structure recovery | VERIFIED | Separate Chromium contexts, source closed; separate Firefox tabs, source closed |
| Recovered equation remains editable | VERIFIED | Trusted keyboard replacement and exact stored-source assertion in both browsers |
| Native source and order preserved | VERIFIED | Exact fraction/mixed runs; HTML corpus sources, modes and metadata; deterministic native validation |
| HTML/plain-text fallback behavior | VERIFIED | Actual HTML-only and plain-only clipboard tests; explicit partial reporting |
| Accurate inspector/fidelity report | VERIFIED | Assertions and captured reports show selected formats, native recovery, source preservation and limitations |
| Phase 0 regressions | VERIFIED | All six original unit tests and both original browser tests pass |
| Production build | VERIFIED | TypeScript and Vite succeed |

## Repairs and audit

- Baseline browser connection failure: started Vite and reran the unchanged suite successfully.
- An unsafe HTML fixture seeded through Chromium lost its event attribute in the browser sanitizer before MathBridge read it. Corrected the test to assert safe degradation and no execution, and separately tested direct parser rejection; did not label sanitized input as proof of rejection by MathBridge.
- Copy fidelity initially used the text-fallback status despite writing native data; corrected the report to reflect prepared native structure while reserving nativeStructureRecovered for paste.
- Retained known MIME types in validation/oversize error reports; failed imports clear previous success claims.
- Safe foreign HTML now explicitly reports textual fidelity as partial because block/whitespace extraction can differ.
- Added actual event-copy and invalid-custom-payload tests to cover the fallback and validation boundary beyond successful API calls.

## Limitations and handoff

No blocking issue remains. Browser permissions and user gestures remain necessary; other-origin/application reads can prompt. Clipboard browsers or receivers may strip native HTML attributes or support only plain text. Only explicit delimited math is reconstructed from plain text. Visual fidelity is partial and no semantic equivalence is claimed. Unchanged native source is exact, while actual MathLive edits can normalize it. Existing volatile-session/export behavior remains unchanged.

The development URL is **http://127.0.0.1:5173**, bound only to loopback. The named MathBridge development server terminal can be stopped with Ctrl+C; restart with `./scripts/dev.sh`. The isolated Firefox verification profile is development-only and ignored by Git. No Phase 2 formats or external services were added.
