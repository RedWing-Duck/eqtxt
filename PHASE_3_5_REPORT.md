# MathBridge Phase 3.5 — Single-chat demonstration

## Verdict and URLs

**VERIFIED for the requested demonstration on Firefox ESR with genuine X11 clipboard transport.** Available deterministic, SDK, format and headless browser regressions pass. The previously documented headed Chromium startup limitation remains **INCONCLUSIVE**; this report does not claim that suite passed or close the historical Phase 3 browser blocker.

- Product demonstration: **http://127.0.0.1:5173/chat**
- Original two-chat laboratory and Format Lab: **http://127.0.0.1:5173/**
- Report location: `/home/john/agent-workspace/mathbridge/PHASE_3_5_REPORT.md`

Both endpoints returned HTTP 200. The server was restarted after the final user interruption; the isolated Firefox OS clipboard acceptance was then rerun successfully against the restarted server. Vite remains running on loopback in the **MathBridge development server** terminal. Stop there with Ctrl+C; restart with `./scripts/dev.sh`. No backend, account, cloud model, credentials or remote application is required. No Phase 4 work was started.

## Baseline and preservation

Inspected the clean Phase 3 branch at `2568c39`, reports, schema, SDK/adapter contract, MathLive editor and clipboard implementations. Baseline type checks, **48 unit tests** and production build passed; logs are in `docs/evidence/phase3-5/baseline-*.txt`. Created `checkpoint-phase3-before-chat` and branch `phase3-5-single-chat` before application changes.

The canonical schema v1, SDK, adapters, MathLive integration factory and clipboard transport/validation modules have **no changes**. Existing lab and Format Lab remain available, with a link to the new demo. Historical evidence and user files are preserved. No runtime dependency was added. Git changes remain project-local; nothing was pushed or published.

## User-facing implementation

One scrollable conversation, a bottom composer and one Send control. Neutral MathBridge styling, comfortable spacing, visible focus, accessible labels/status feedback and a mobile layout. The empty state explains the local demonstration. There are no source inspectors or adapter diagnostics in the chat UI.

The composer is one mixed-content editing surface. Prose uses native contenteditable text; mathematical objects use the existing MathLive field factory. Insert Equation offers fractions, powers, subscripts, nested fractions, integrals and matrices without requiring markup entry. Inline/display placement is explicit. Escape, Text → and forward arrow navigation leave math for prose. Shift+Enter creates a paragraph; Enter sends only from prose, with IME and MathLive Enter excluded. Prose/structural undo-redo retains 50 snapshots; MathLive handles its own mathematical undo.

Send validates canonical structured content, stores a detached recursively frozen snapshot, renders static MathLive mathematical markup, then clears/refocuses the composer. Empty submissions are prevented. Sent messages contain **zero math-field inputs** and are immutable. Copies and exposed component observations return detached canonical data. The sent appearance is never used as mathematical source.

Each Copy button calls the unchanged real clipboard writer. Ctrl+V in the composer consumes the actual paste event through the unchanged priority/validation decoder, regenerates identifiers and inserts editable mathematical objects. Existing prose/paragraphs can surround a paste; failed imports preserve the draft/history. Native data is never replaced by raw LaTeX when supported rich data is present. Ordinary prose selection uses browser copy; complete rendered equations use a structured copy event. Whole editable-equation selection preserves stored source/metadata; partial editable selections establish a new selection-source baseline. Partial rendered equations and mathematical selections crossing message boundaries are rejected explicitly.

Modules: `src/entry.ts` routes `/chat`; `src/single-chat/document.ts` owns immutable submission; `composer.ts` owns canonical draft/editing; `render.ts` produces sanitized inert static math; `selection.ts` handles supported selection copying; `index.ts` and `style.css` provide the product shell. Input HTML is never mounted as sent content; prose is inserted as text, and only inert MathLive-generated layout spans/SVG paths survive the static-render boundary.

## Actual tests and evidence

Node 24.22.2, MathLive 0.111.4, TypeScript 7.0.2, Vite 8.3.5. Full logs, canonical snapshots and screenshots: `docs/evidence/phase3-5/`.

| Check | Actual result |
|---|---|
| `npm run typecheck` | Passed |
| `MATHBRIDGE_EVIDENCE_DIR=docs/evidence/phase3-5 npm test` | **50 passed, 0 failed** |
| `npm run test:conformance` | **10 passed**, included in those 50 |
| `npm run build` | Passed; existing optional large-chunk warning remains |
| `npm run build:sdk` | Passed; isolated SDK dependency guard intact |
| `npm run example:sdk`, `npm run test:sdk-bundle`, `npm run example:formats` | All executed successfully |
| Chromium headless: core lab + Format Lab + new chat specs | **10 passed**: two core, three Format Lab, five chat scenarios |
| Targeted final chat browser rerun | **5 passed**; repeat coverage, not five additional unique scenarios |
| `npm run test:firefox-chat` | **VERIFIED actual headed X11 acceptance**, trusted BiDi actions and independent xclip assertions |
| Existing `node tests/firefox-clipboard.mjs` | **VERIFIED actual OS clipboard** regression through the original two-chat lab |
| Existing headed Chromium native test | Startup failed at first `newPage()` before app navigation; environment limitation retained |
| Final diff and endpoints | `git diff --check` passed; `/` and `/chat` HTTP 200 |

Chromium **153.0.8010.12** headless was controlled by the existing Playwright 1.64.1 library, using project-local executable `.browsers/chromium-1243/chrome-linux64/chrome`. The regression command was:

```
MATHBRIDGE_CHROMIUM=$PWD/.browsers/chromium-1243/chrome-linux64/chrome \
MATHBRIDGE_EVIDENCE_DIR=docs/evidence/phase3-5 PLAYWRIGHT_BROWSERS_PATH=.browsers \
npm run smoke -- tests/browser.spec.ts tests/format-lab.spec.ts tests/single-chat.spec.ts
```

These headless clipboard checks use browser APIs/events and are **not claimed as proof of X11 transport**. The denied-write test is explicitly mocked; unsafe paste and IME event tests use synthetic events. Neither substitutes for the Firefox acceptance evidence.

## Genuine clipboard acceptance evidence

Firefox ESR **140.15.0**, headed under X11. `scripts/test-firefox-chat.sh` creates a temporary project-local profile, starts Firefox on loopback BiDi port 9226, runs the test, then stops only that browser and removes the profile. It requires the local Vite server, DISPLAY, Firefox and xclip; it overwrites the real clipboard. The application itself requires none of these development tools.

The actual trusted-interaction sequence in `tests/firefox-chat.mjs`:

1. Typed “Consider the function ”, inserted visual 1/2, returned to prose, typed “ and compare it with ” and inserted visual `x^2+y^2`.
2. Sent and asserted exactly four ordered canonical runs and two statically rendered equations, with no editable fields in history.
3. Clicked message Copy. Independent **xclip** read `text/plain` as `Consider the function \(\frac{1}{2}\) and compare it with \(x^2+y^2\)`, and confirmed a native carrier in `text/html`.
4. Focused the same composer and used trusted Ctrl+V. Asserted exactly two editable MathLive objects, original four-run order, exact current source and original metadata, fresh identifiers and native recovery from HTML.
5. Selected the editable fraction and copied it through the actual copy event. xclip confirmed its exact original source delimiter text. Used real keyboard input `3/4`, sent, and compared canonical snapshots: original stayed `\frac{1}{2}`, new source was MathLive's valid normalized `\frac34`, historical originalSource stayed `\frac{1}{2}`, edited=true, and the second equation stayed unchanged.
6. Copied native prose selection “Consider”, pasted and asserted no mathematical objects were invented. Selected a complete static equation, copied through the actual event and recovered an editable fraction.
7. Checked 390px width without horizontal overflow, visible header/composer and dismissed math keyboard. Desktop layout recorded scrollY=0, headerTop=0 and composer bottom=viewport height.

Firefox used **text/html + text/plain**; optional custom MIME is not required. The validated native schema-v1 document in HTML carries ordered runs, source and metadata. Exact sources are read from canonical component state, not inferred from screenshots. No memory/sessionStorage/localStorage/BroadcastChannel/message-ID transport or mocked clipboard appears in this acceptance path.

Primary artifacts: `firefox-chat.json` (original/modified canonical snapshots, OS text, recovery/fidelity report and layout measurements), `firefox-chat-run.txt`, `firefox-chat-{empty,composed,recovered,desktop,mobile}.png`. The existing lab regression is `firefox.json/png` and `firefox-lab-regression.txt`. Screenshot review confirms visual fractions, powers, readable mixed prose, two independent sent messages, recovered editable fields and responsive layout. Appearance is not a mathematical-equivalence proof.

## Repairs and audit trail

- Initial Escape handling raced MathLive's deferred focus and subsequent prose entered the equation. Used native host focus on insertion, explicit MathLive blur and a prose caret target; Firefox and Chromium navigation tests pass.
- A stale saved selection could shift a trailing space during paste. Prefer the live selection and retain saved ranges only for toolbar focus transitions. Multi-paragraph paste tests pass.
- Ctrl+A could remove the outer paragraph before insertion. Recreate a valid insertion paragraph when needed and roll back the draft view on insertion errors. Firefox whole-equation replacement now passes.
- Source reads initially reconciled the view unnecessarily. They now return detached canonical draft data; unchanged rich imports retain their run/source metadata until an actual edit.
- An open MathLive keyboard could leave the page viewport scrolled. Dismiss on send/prose return, resize the shell for keyboard geometry, constrain scrolling to conversation/composer and reset the document viewport. Both screenshot and numerical layout checks pass.
- First static-render typecheck used an unsupported option name; switched to installed MathLive's public `defaultMode` option. Final typecheck/build pass.

`first-chat-failure.txt` preserves the initial composition failure. Other repair observations are described above; final successful deterministic and real-browser evidence is retained. No test assertion was weakened to hide a rich clipboard failure.

## Browser limits and known UX limits

The already documented headed Chromium first-page stall reproduces on the project-local compatible browser: DBus reports a systemd scope/namespace PID error, but root cause is not proven. One bounded native regression retry failed before application navigation; the seven existing clipboard test definitions remain unchanged. No global OS/agent settings or sandbox protections were modified. Headless success is not reported as OS clipboard success. Firefox provides the required functioning headed verification route for this phase.

This is an in-memory product demonstration: reload/navigation loses the conversation and draft. The laboratory's session file tools remain separate. Sent content cannot be edited or unsent. Prose formatting is plain text/paragraphs, not a general word processor. Only supported whole-equation selection has verified structural fidelity; arbitrary partial or multi-message mathematical selection is not promised. Browser/MathLive undo histories are separate; structural/prose undo can return the caret to the end. Adjacent prose can coalesce during an actual edit. Plain-text fallback reconstructs only the existing explicit backslash delimiter forms; dollar amounts/backslashes remain ordinary text. External application native editability and mathematical equivalence are not claimed.

No new runtime dependencies. The shared MathLive/clipboard chunk remains about 827 kB (229 kB gzip); the chat module adds about 15 kB (5.4 kB gzip), plus static-math CSS/fonts hosted locally. Existing large Format Lab/Compute Engine chunks remain lazy and are not required by `/chat`. No new performance benchmark or peak-memory claim is made.

## Completion checklist

| Requirement | Verdict |
|---|---|
| One usable prose/math composer; paragraphs and visual insertion | VERIFIED |
| Validated send; immutable correctly rendered history | VERIFIED |
| Actual OS Copy → Ctrl+V restores editable structured objects | VERIFIED in Firefox ESR/X11 |
| Fraction edit/resend leaves original unchanged | VERIFIED by source snapshots and trusted keyboard actions |
| Native source/metadata/order retained; fresh imported IDs | VERIFIED |
| Ordinary text, explicit fallback and supported selections | VERIFIED within documented bounds |
| Responsive layout, focus restoration and feedback | VERIFIED at desktop/390px |
| Existing available unit/SDK/format/lab regressions | VERIFIED |
| Existing headed Chromium clipboard suite | INCONCLUSIVE environment limitation; unchanged |

**Phase 3.5 acceptance: VERIFIED on the functioning Firefox ESR/X11 route, with the explicit Chromium limitation above.** Stop after this demonstration; no Word/PDF or Phase 4 implementation is included.
