# MathBridge Phase 2 report

**Final verdict: VERIFIED — all Phase 2 acceptance conditions passed.** No Phase 3 implementation was started. The approved visual editor and composer were preserved.

## Baseline and history

Inspected the repository, README, both prior phase reports, model, native adapters, clipboard boundary and tests. Vite was stopped at entry; restarted it on 127.0.0.1:5173 before the baseline run. Baseline results: 10 unit tests, all 9 existing browser tests and the production build passed. Captured logs are in docs/evidence/phase2/baseline-*.txt.

Created approved Phase 1 checkpoint **cbd7068** and development branch **phase2-sdk** before implementation. Prior sessions and Phase 0/1 evidence were preserved; browser artifact output was redirected to a phase-specific directory rather than overwriting historical files. Byte comparisons confirm 27 historical documentation/evidence files are unchanged (history-preservation.json). No remote was added, package published or code pushed.

## Implemented architecture

| Area | Files/modules | Result |
|---|---|---|
| Canonical schema | src/model/types.ts, validation.ts, index.ts | Public v1 types, optional opaque alternates, typed runtime validation and compatibility helpers |
| Public SDK | src/sdk/index.ts, types.ts, results.ts, fidelity.ts | Standalone pure API, structured outcomes/issues/warnings and five fidelity dimensions |
| Registry | src/sdk/registry.ts | Explicit registration/discovery/selection/conversion; duplicate/incompatible/ambiguous/unsupported failures |
| Existing adapters | src/sdk/builtins.ts; src/adapters/index.ts | Native JSON and ChatGPT text conform to the public contract; old callers delegate through compatibility facades |
| Conformance | src/sdk/conformance.ts; tests/conformance.test.ts | Reusable capability-aware runner, direct-handler validation, invalid declarations and exception/report guards |
| Independent examples | examples/test-envelope-adapter.ts, consumer.ts, bundled-consumer.mjs, conformance.ts | Working adapter/registration and source/bundled Node consumers through the public SDK |
| Clipboard | src/clipboard/representations.ts | Shared fidelity types and status vocabulary; existing transport/security/payload behavior retained |
| Build/type boundaries | tsconfig.sdk.json, tsconfig.tests.json, vite.sdk.config.ts, package scripts | DOM-free SDK typecheck, independent bundle and forbidden-dependency build guard |
| Evidence routing | tests/evidence.mjs and three existing browser scripts | Behavioral assertions retained; configurable artifact path preserves earlier evidence |
| Documentation | SCHEMA_V1, ADAPTER_SDK, ADAPTER_CONTRACT, CONFORMANCE, README | Actual implemented types, contract, compatibility, extension workflow and commands |

The SDK entry has no chat, editor, MathLive, DOM or clipboard imports. The independent SDK build records its dependency graph and fails if those modules leak into the bundle. It emits an ES module; the private package exposes it as `mathbridge-local-lab/sdk` after building. Only pinned **@types/node 24.19.2** was added, as a development dependency. No runtime dependency was added.

The source files for MathLive integration, chat state, main composer and CSS are unchanged from the approved Phase 1 checkpoint. Existing browser behavior continues to use the same visual editor.

## Schema/API decisions and compatibility

- Serialized format remains **mathbridge/version 1**. Session is the versioned envelope; Message is an ordered document fragment inheriting that version. No arbitrary document version or renumbering was introduced.
- Current source, original source, format, mode, metadata, identifiers and ordering survive unchanged native round trips. Actual MathLive input may normalize current source and marks edited=true; originalSource remains intact. Validation does not normalize or infer mathematical equivalence.
- Optional `alternates` stores up to 16 opaque labeled source strings beside the authoritative original. No semantic evaluation or additional production converters were implemented. Alternates are unverified and may become stale after edits.
- Validation returns `{ok,value}` or `{ok:false,errors}` with codes/paths/messages. It clones accepted data, rejects unsupported schema/run/block/mode/metadata/structure and checks safe JSON/size bounds. The old throwing model helper is retained only for compatibility and excluded from the public SDK exports.
- Ordinary unknown safe JSON extensions are retained. Non-JSON executable/accessor/class/cyclic data and prototype-sensitive keys are rejected. Markup-like prose remains inert literal data, not executable instructions. These security checks do not change any supported canonical serialized field.
- Native documents retain the 1000-message/10000-run boundary; the existing 10000-math-run case is directly tested. Additional guards: 5 MB UTF-8, 100000-code-unit strings, depth 32 and 250000 JSON values. Clipboard limits stay 1 MB/100 blocks/1000 runs.
- Adapter contractVersion=1 and implementation version are independent of native schema version. Each declaration includes status, capability triples, MIME/extension metadata and limitations. Registry operations return typed outcomes and contain adapter exceptions/malformed reports.
- Fidelity is shared across adapters and clipboard: text, structure, original source, appearance and mathematical editability have separate statuses. Native data conversion has no rendering step, so appearance is not-applicable; clipboard appearance stays partial. Text export reports partial structure/provenance and unsupported external math editability.
- Existing Phase 0/1 native files and captured Phase 1 HTML/native clipboard data are explicit compatibility fixtures. The old adapter facade delegates conversion to the SDK, preserving old call sites without maintaining another validator/encoder.

## Commands and actual final results

Existing Node 24.22.2, TypeScript 7.0.2 and Vite 8.3.5 were used.

| Command | Result |
|---|---|
| `npm run typecheck` | VERIFIED: application, DOM-free SDK/examples, unit/conformance tests pass |
| `npm test` | VERIFIED: **27 passed, 0 failed**; includes the 10 original unit tests and conformance tests |
| `npm run test:conformance` | VERIFIED: **6 passed, 0 failed**; these six are already included in the 27, not additional unique tests |
| `npx tsx examples/conformance.ts` | VERIFIED: all three declared adapter workflows pass; detailed checks below |
| `npm run example:sdk` | VERIFIED: Node consumer constructs/validates, registers/discovers example adapter, exports/inspects/imports and verifies exact canonical data |
| `npm run build:sdk` | VERIFIED: DOM-free typecheck and independent 20.81 kB ES module / gzip 6.67 kB; no forbidden dependencies |
| `npm run test:sdk-bundle` | VERIFIED: public package SDK subpath imported in Node; exact minimal native round trip, no browser DOM |
| `npm run build` | VERIFIED: production app build; 22 modules, JS 834.63 kB / gzip 231.88 kB |
| `MATHBRIDGE_EVIDENCE_DIR=docs/evidence/phase2 PLAYWRIGHT_BROWSERS_PATH=.browsers npm run smoke` | VERIFIED: **9 passed, 0 failed**, 41.3 seconds |
| `MATHBRIDGE_EVIDENCE_DIR=docs/evidence/phase2 node tests/firefox-clipboard.mjs` | VERIFIED: actual Firefox ESR scenario; exact native recovery and real keyboard edit after paste |
| HTTP check at 127.0.0.1:5173 | VERIFIED: 200 |
| Git diff whitespace check | VERIFIED: passes |

Conformance evidence (independent check counts, not Node test counts):

| Adapter | Passed checks | Failed | Skipped |
|---|---:|---:|---:|
| eqtxt-json | 16 | 0 | 0 |
| chatgpt-text | 17 | 0 | 1 (successful import intentionally undeclared) |
| example-envelope | 15 | 0 | 0 |

The example adapter is a separate module importing only the public SDK. It registers into an explicit registry, advertises capabilities, produces typed outcomes/fidelity and passes exact round-trip conformance. It is not in the production registry and is not a new product conversion format. Additional conformance tests prove import-only capability handling and detect thrown implementations, malformed outcomes, invalid declarations and invalid fixtures.

The full corpus covers the four exact required source strings, Greek symbols, superscripts/subscripts, multiple math runs, inline/display modes, mixed prose, empty/minimal documents, alternates and negative input. Native tests compare complete data, including identifiers, metadata, source and ordering. Source and bundled consumer examples were executed, not merely compiled.

## Browser and real clipboard regression evidence

The existing two Phase 0 browser tests pass composition, visual fraction insertion, independent Chat A/B transfer/editing, exact source inspection, native file round trip, text preview/fallback, malformed/unsupported imports and responsive layout.

All seven Phase 1 browser scenarios also pass. **Six use actual headed Chromium/X11 clipboard operations**: independent-context native recovery after closing the source context, HTML-only corpus, plain-text keyboard paste, malformed/sanitized HTML handling, keyboard copy of a display equation/repeated paste, and invalid custom MIME payloads. xclip independently reads actual OS HTML/plain-text data. No storage, shared application object, BroadcastChannel or fake clipboard substitutes for this transport.

One Phase 1 scenario deliberately mocks denied permissions/API absence; the Phase 0 text-copy feedback test also retains mocks. These error-path mocks are not OS transport evidence. The real clipboard tests were preserved rather than replaced by mocks; only their output paths changed.

System **Firefox ESR 140.15.0** was tested in an isolated project-local profile using trusted WebDriver BiDi gestures. After closing the source tab, another tab recovered three ordered runs, exact original fraction source and native HTML structure, then accepted real keyboard editing to `\frac34`. xclip confirmed the OS plain-text selection. Firefox feature detection omitted unsupported custom MIME; same-origin async read succeeded. Chromium **156.0.8078.4** retained the custom web MIME and HTML/plain text. See the fresh JSON/screenshot evidence in docs/evidence/phase2.

Fresh Chromium native-paste evidence was visually inspected; assertions supply exactness evidence. The prior layout checks still show no horizontal page overflow at 390×844. No new claim is made about Android clipboard support, other external applications or mathematical equivalence.

## Repairs and audit

- Startup server was absent; started the existing loopback Vite workflow before baseline tests.
- Hardened validation while explicitly testing the old 10000-run boundary to avoid accidentally reducing supported canonical document capacity.
- Refined no-math fidelity to not-applicable and text-export provenance/editability to partial/unsupported; appearance remains distinct from source.
- Hardened the conformance runner so invalid declarations/fixtures return failed checks with details instead of continuing into missing capabilities.
- The first Firefox harness connection happened before BiDi was ready. Preserved the failure log, verified the endpoint was responding, then reran successfully. Browser security preferences were not changed.
- Added a safe evidence-path helper after observing the old tests write historical artifact filenames; prior evidence files remain unchanged.

## Acceptance gate

| Requirement | Verdict | Direct evidence |
|---|---|---|
| Documented versioned schema | VERIFIED | Public types/validator, SCHEMA_V1.md, exact v1 compatibility fixtures |
| Existing files/clipboard compatible | VERIFIED | Historical fixtures plus fresh real Chromium/Firefox clipboard runs |
| Reusable TypeScript SDK | VERIFIED | src/sdk/index.ts and exported API |
| Independent import | VERIFIED | DOM-free typecheck, module graph guard, executed source/bundled Node consumers |
| Existing adapters conform | VERIFIED | Built-in contract implementations plus dedicated conformance results |
| Example registers independently | VERIFIED | examples/test-envelope-adapter.ts; executed consumer; no composer/renderer changes |
| Conformance runner works | VERIFIED | Three adapter workflows plus import-only and deliberately broken cases |
| Fidelity dimensions distinct | VERIFIED | Shared type, structured outcome tests and captured reports |
| Prior functionality regresses cleanly | VERIFIED | All original unit/browser assertions retained and passing |
| Production build | VERIFIED | Successful TypeScript/Vite build |

## Limitations and handoff

No blocking issue remains. Conformance is a bounded contract test against caller-supplied fixtures, not a proof of all semantic or format behavior. Adapter implementations are trusted local code; registration is not a sandbox. The v1 SDK converts encoded text; binary transports and additional production formats are outside Phase 2. Opaque alternates have no semantic validator or freshness guarantee. Validation stops at the first issue and does not judge mathematical correctness. Native visual fidelity is not assessed; other applications may retain only text. Existing browser permission and volatile-session/export limitations remain.

Open **http://127.0.0.1:5173**. The server remains loopback-only; stop the named MathBridge development server terminal with Ctrl+C and restart using `./scripts/dev.sh`. All changes and evidence are local to the MathBridge project; no Phase 3 adapters were added.
