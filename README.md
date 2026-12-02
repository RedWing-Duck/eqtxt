# MathBridge — Local Lab

## Four versions

| | Folder | Status |
|---|---|---|
| 1. Renderer | [versions/1-renderer](versions/1-renderer) | Working drop-in bundle for the shared math editor. |
| 2. Browser extension | [versions/2-browser-extension](versions/2-browser-extension) | **TO BE BUILT.** Skeleton only. It does not run. |
| 3. Chat webpage | [versions/3-chat](versions/3-chat) | Working webpage. Same editor as the desktop document. The model adapter is blank on purpose. |
| 4. Document | [versions/4-document](versions/4-document) | The Linux notepad. Sources stay in `desktop/`, `notepad.html`, and `src/notepad`. |

`./eqtxt` is the document window. `./eqtxt --chat` and `./eqtxt-chat` open the chat webpage in the browser. The old Codex desktop window is archived in [archive/desktop-chat](archive/desktop-chat).

Local structured chat at `/chat`, plus the original laboratory and a separate experimental DOCX/OMML interoperability page. The interoperability page is not a word processor. MathLive fonts are bundled in `public/fonts`. Source provenance for this repository import is `import/IMPORT_RECORD.json`.

## EQtxt window

`npm run package:eqtxt` builds a Linux window named EQtxt. It is a single document, not the chat. The archive `dist-eqtxt/eqtxt-linux-x86_64.tar.gz` contains the executable and its page. Launch notes are in `RUN.txt`. It needs the WebKitGTK 4.1 and GTK 3 shared libraries named in that file. It does not use an API key. Chat and the interoperability lab stay in this repository and are not started by the window.

## Math chat exchange

`/chat` is the math-first page. The composer still inserts and edits equations, and right-click (or Math tools) still opens MathLive's mathematical menu. The single formatting ribbon is the existing structure, placement, insert, text, and math-tools row.

Sending a message asks the same-origin route `POST /api/chat`. The default provider is xAI. The server reads `XAI_API_KEY` and calls `https://api.x.ai/v1/responses` with `store: false` and strict `text.format` JSON Schema. The documented default model id is `grok-4.7`. `XAI_MODEL` overrides it. The server does not guess whether a key is entitled to that model. `MATHBRIDGE_PROVIDER=openai` keeps the optional OpenAI chat-completions path and then requires `OPENAI_API_KEY`. The browser never receives a key.

Without the selected provider's key, the route returns `missing_api_key` and the page shows that no provider request was sent. It does not invent an assistant equation. `EQTXT_LIVE_XAI=1` together with `XAI_API_KEY` runs the optional live unit test; otherwise that test is skipped and is not a live success.

```
npm ci --cache .npm-cache --legacy-peer-deps
npm run dev -- --port 5173
```

This xAI demo is separate from any local Codex chat on the original machine. It does not read Codex sessions or account stores.

`npm run package:live` builds the client and a compiled loopback server into `dist-runtime/mathbridge-live-runtime.tar.gz`. That archive is the execution package: `server.mjs`, `dist/`, and `payload.json`. It does not include the source tree, an API key, or a `.env` file. Run it with Node 22.12+ on 127.0.0.1 as described in the archive's `RUN.txt`. `GET /api/chat` is the ready check and does not call xAI. `live: true` is only a successful `POST`.

Binary DOCX fixtures and historical `docs/evidence` files were not in the authorized snapshot and are not regenerated here. Tests that require them skip with that reason. Node 22.12+ is required.

Local structured chat sandbox with system clipboard interoperability and a standalone adapter SDK plus optional format adapters. Math rendering itself needs no account after installation. The assistant exchange above is the only networked AI path.

## Single-chat demonstration

Open **http://127.0.0.1:5173/chat** for the product demo. The original laboratory and Format Lab remain at `/`.

Type prose in the bottom composer, choose a structure and **Insert equation** to edit visually. Use **Escape**, the right arrow at an equation boundary, or **Text →** to continue in prose. Enter sends from prose; Shift+Enter starts a paragraph. Enter inside MathLive and IME composition stays with the editor. Sent messages are static, read-only mathematical content.

Use a sent message's **Copy** button, focus the composer and press **Ctrl+V** to recover editable structured mathematics through the real clipboard. Ordinary prose selection stays native text; complete rendered equations can be selected and copied as structured math. Partial rendered-equation or multi-message selection is rejected; use Copy for a whole message. Native HTML/custom data takes priority over the documented explicit-delimiter text fallback. Permission failures provide feedback and a keyboard-copy fallback. No arbitrary-prose mathematical inference is attempted.

Conversation and drafts live only in this tab and are lost on reload/navigation. Composer undo/redo supports the last 50 content snapshots; MathLive retains its own mathematical undo. Sent messages have no edit or undo action. This is a bounded structured composer, not a general rich-text/word-processing editor. The demo does not import a laboratory session automatically.

Mathematical fields hide the persistent MathLive menu and keyboard buttons. **Right-click**, **Shift+F10**, or the **Context Menu key** opens MathLive's native tools. On touch, select an equation and tap the toolbar's **Math tools** fallback; native long-press is unreliable in the tested environment. The menu offers fraction/root insertion, exponents/subscripts, MathLive's matrix chooser, virtual-keyboard show/hide, and structured **Copy equation**. Unfocused equations have no visible widget border. Prose keeps its normal browser context menu. See [context-menu refinement report](PHASE_3_5_CONTEXT_MENU_REPORT.md).

Run `npm run test:firefox-chat` with the Vite server running, Firefox ESR, X11 DISPLAY and xclip. The script starts an isolated project-local Firefox profile on loopback BiDi port 9226, executes trusted keyboard/mouse and actual OS clipboard checks, then stops only its browser and removes its temporary profile. It **overwrites the real clipboard**. Set `MATHBRIDGE_EVIDENCE_DIR=docs/evidence/phase3-5` to retain screenshots/results. The existing Chromium tests remain intact; headed startup remains an environment limitation. See [Phase 3.5 report](PHASE_3_5_REPORT.md).

## Run

Use Node 22.12+ (tested with existing Node 24). If nvm is not loaded: `export PATH=/home/john/.config/nvm/versions/node/v24.22.2/bin:$PATH`.

```
npm ci --cache .npm-cache --legacy-peer-deps
npm run dev -- --port 5173
npm run build
npm test
npm run smoke
```

The server binds to 127.0.0.1 only. Stop with Ctrl+C. Restart using the development command. Browser tests require Playwright Chromium: `PLAYWRIGHT_BROWSERS_PATH=.browsers npx playwright install chromium`, then use the same environment variable for smoke tests. Use a current Firefox or Chromium browser with custom elements, shadow DOM and ES2022 support.

## Use

Write prose in Chat A or B. Choose a template and Insert equation: this appends a MathLive field and a following prose run. Click a formula to edit visually; MathLive's context menu and virtual keyboard support further notation. Add prose and remove runs as needed. Send moves the draft into that chat's editable history. Transfer creates an independent copy with fresh IDs in the other chat. Select message exports the whole mixed message; Inspect equation selects just that expression. The inspector shows exact stored source and original-source metadata. Display mode controls the exported delimiter and run layout.

Copy for ChatGPT produces plain text with LaTeX delimiters, with a persistent selectable preview and clipboard feedback. It does not guarantee rich editing in another application. Export .eqtxt saves sent history in both chats; Import replaces sent history and clears drafts only after validation succeeds.

## Limits

No persistence across reloads: export sessions to retain them. Unsent drafts are excluded from export. This is a run editor, not a general rich text editor; insertions append runs. Equations in history remain directly editable. MathLive may normalize source after an actual edit; untouched source strings are preserved exactly. Import limits: 5 MB, 100,000 characters per string, and a combined message/run budget of 10,000 (with message guard). No dynamic plugins or external chat connection. The Transfer action is local structured data; the separate structured clipboard controls use the system clipboard.

The handoff server runs in the **MathBridge development server** XFCE terminal. Stop it with Ctrl+C in that terminal. Restart with `./scripts/dev.sh` (this workstation shortcut selects the existing nvm Node installation), or the portable npm command above. Browser test config uses project-local writable XDG directories to avoid Chromium crash-reporter writes outside the project. The first browser download is about 320 MB compressed; installed browsers are development-only and ignored by Git. See `PHASE_0_REPORT.md` for verification details and `docs/verified-session.eqtxt` for the actual browser-tested session.

## Phase 1: real structured clipboard

Select a message or Inspect equation, then **Copy structured**. In another independent MathBridge tab/window, choose **Paste into chat** and press **Paste structured**. The last focused chat becomes the default destination; the dropdown can override it. Paste appends a new editable history message and keeps drafts. The clipboard inspector lists actual available representations, the selected import format, recovered native structure, and separate text/structure/source/visual/editability fidelity.

The richest supported native custom MIME is optional; HTML carries validated native data in both tested browsers, with readable plain text always included. If access is denied, focus **Clipboard keyboard fallback** and use Ctrl+C/Ctrl+V or the browser's standard menu. Browser permissions and user gestures still apply. Native source and metadata are exact until edited; MathLive may normalize LaTeX on actual edits, as in Phase 0. A text-only receiver gets delimited LaTeX, not guaranteed native equations.

`npm test` covers the Phase 0 model and clipboard validation. `PLAYWRIGHT_BROWSERS_PATH=.browsers npm run smoke` also runs real headed X11 clipboard tests, requiring the existing DISPLAY and xclip; these tests overwrite the actual clipboard. Normal Phase 0 regressions retain their existing tests. System Firefox ESR is additionally tested using `node tests/firefox-clipboard.mjs` against an isolated loopback BiDi browser described in [clipboard compatibility](docs/CLIPBOARD_COMPATIBILITY.md). Permission/error mocks are explicitly separated from real clipboard evidence.

No additional runtime dependencies, accounts, cloud services or Phase 2 formats were added. Clipboard import is bounded to 1 MB per representation, 100 blocks and 1000 runs; invalid content never replaces the session. See [Phase 1 report](PHASE_1_REPORT.md).


## Phase 2: schema v1 and public adapter SDK

The native format remains version **1**. Existing `.eqtxt` and native clipboard payloads remain compatible; the approved editor and composition behavior are unchanged. New code can import document types, typed validation, the registry and adapter operations from `src/sdk/index.ts`, without loading the webpage or clipboard subsystem.

```
npm run typecheck
npm test
npm run test:conformance
npm run example:sdk
npm run build:sdk
npm run test:sdk-bundle
```

The SDK build emits `dist-sdk/mathbridge-sdk.js` and verifies its dependency graph excludes the editor, chat, clipboard and MathLive. The private package exposes this bundle as `mathbridge-local-lab/sdk` after building. Node 24 examples run independently of the browser. No runtime dependency was added; Node type definitions are development-only.

Developer references: [schema v1](docs/SCHEMA_V1.md), [SDK API](docs/ADAPTER_SDK.md), [adapter contract](docs/ADAPTER_CONTRACT.md), [conformance runner](docs/CONFORMANCE.md), [working example adapter](examples/test-envelope-adapter.ts), and [independent consumer](examples/consumer.ts). The example format is test-only and is not in the production registry. The lightweight core registry retains its two original adapters; the optional formats registry adds four production adapters.

To preserve previous evidence, browser tests now write to ignored `test-results/evidence` by default. Use `MATHBRIDGE_EVIDENCE_DIR=docs/evidence/phase2 PLAYWRIGHT_BROWSERS_PATH=.browsers npm run smoke` to retain a phase-specific run; the Firefox scenario accepts the same evidence-directory variable. Browser tests still use the actual X11 clipboard and overwrite its contents.

See [Phase 2 report](PHASE_2_REPORT.md) for the exact verification results and limitations. Binary document transports remain outside the current SDK.


## Phase 3: Format Lab

Select a message or inspect an equation, then **Open Format Lab**. Choose MathML, MathJSON, HTML or Markdown and **Export selected**. MathML and MathJSON export one selected equation; HTML and Markdown also export mixed messages. Copy or download the result. Paste/upload external content, choose its format and **Preview import**. Inspect a recovered equation, then explicitly **Import into chat** to append independent editable content. Preview never replaces your session. All adapters report text, structure, source, appearance and editability separately.

Presentation MathML supports a conservative notation subset and carries exact current LaTeX in an annotation. MathJSON uses CortexJS raw parsing/serialization with a bounded allowlist; normalization and provenance loss are reported. HTML preserves native data in a validated attribute alongside readable native MathML; foreign HTML has limited recovery. Markdown supports prose, four math delimiter forms and code protection; native metadata is lost. Unsupported inputs fail explicitly. External HTML/XML is parsed inertly and never mounted or fetched.

The Lab loads only on request; Compute Engine loads only on first MathJSON action. Its optional chunk is substantial (about 1.56 MB gzip). The ordinary editor still uses MathLive without a Compute Engine. No semantic equivalence or untested external application editability is promised.

```
npx tsx examples/formats-consumer.ts
npm run test:conformance
PLAYWRIGHT_BROWSERS_PATH=.browsers npm run smoke -- tests/format-lab.spec.ts
```

Independent consumers import `src/sdk` plus `createFormatRegistry` from `src/formats`; these codecs run in Node without a DOM. They are not bundled into the core SDK subpath. See [format compatibility](docs/FORMAT_COMPATIBILITY.md), [MathML](docs/MATHML_ADAPTER.md), [MathJSON](docs/MATHJSON_ADAPTER.md), [HTML](docs/HTML_ADAPTER.md), [Markdown](docs/MARKDOWN_ADAPTER.md), [DOCX/OMML assessment](docs/DOCX_OMML_FEASIBILITY.md) and [Phase 3 report](PHASE_3_REPORT.md) for tested coverage and verification limitations.


Run `MATHBRIDGE_EVIDENCE_DIR=docs/evidence/phase3-5-context-menu npm run test:firefox-context-menu` for the real headed right-click/numerator-edit/insertion/virtual-keyboard/OS-clipboard scenario. It uses the same isolated Firefox runner as the single-chat acceptance test. `tests/context-menu.spec.ts` adds keyboard, caret/selection and emulated-touch coverage to the regular Playwright suite. Both Firefox commands overwrite the actual clipboard. MathLive's explicitly named format exports under **More mathematical tools** retain their own format-specific behavior; use **Copy equation** or select math and use Ctrl+C for MathBridge's structured representation.

## Interoperability Lab — Stage 3.9

Open **http://127.0.0.1:5173/interop** to inspect browser-visible clipboard representations or local files, review editable recovery and fidelity, choose Inline / Own line, then export explicitly. `/chat` and the original `/` laboratory remain available.

Input: bounded DOCX/OMML, MathML (`.mml`), HTML, Markdown, supported MathJSON, native `.eqtxt`, and text with explicit math delimiters. Ambiguous prose is preserved; unsupported containers are not reconstructed. Preview does not replace a session. Choose **Use recovered document** before export.

Output: native MathBridge, Markdown/HTML mixed content, selected-equation LaTeX/MathML/MathJSON/OMML, and new DOCX with native Office equations for the supported subset. MathJSON loads its existing large semantic dependency only on request; Office/recognition code loads on `/interop`, not the initial chat page.

**Microsoft Word compatibility is NOT YET VERIFIED.** Actual LibreOffice 25.2.3.2 opened, edited and reopened an exported fraction as a native Formula. This does not establish Word compatibility. The bridge is experimental and rejects unsupported Office structures, media, external relationships, macros and oversized packages. See [DOCX limits and subset](docs/DOCX_IMPORT_EXPORT.md), [12-format research matrix](docs/FORMAT_RECOGNITION_MATRIX.md), [clipboard evidence](docs/CLIPBOARD_INTEROPERABILITY.md) and [Stage 3.9 report](STAGE_3_9_REPORT.md).

Additional verification (Node 24, local dependencies):

```sh
npm run typecheck
npm test
npm run test:conformance
npm run build:sdk
npm run test:sdk-bundle
npm run example:office
python3 tests/inspect-office-package.py
npm run test:firefox-interop
```

`test:firefox-interop` requires the running loopback server, Firefox ESR, X11 and xclip and overwrites the real clipboard. The Python package inspector expects saved evidence DOCX artifacts; run the office example with `MATHBRIDGE_EVIDENCE_DIR=docs/evidence/stage3-9` to refresh its output there. New runtime dependency: fflate 0.8.3 (MIT); saxes, MathLive and existing format adapters are reused. No Office application is required by MathBridge.
