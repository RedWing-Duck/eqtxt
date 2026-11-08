# MathBridge Phase 3 report

## Verdict

**INCONCLUSIVE — implementation and conversion gates verified; complete browser regression acceptance remains blocked by headed Chromium startup.** Do not treat this report as full Phase 3 approval. No Phase 4 work was implemented.

Local application: **http://127.0.0.1:5173** (HTTP 200 verified at handoff). The loopback Vite server remains in the **MathBridge development server** XFCE terminal. Stop with Ctrl+C there; restart with `./scripts/dev.sh`. All application functionality is local; no account, API key or cloud inference is required.

## Baseline and preservation

Read the approved Phase 0–2 reports, README, schema v1, SDK/contract/conformance documentation and implementation. Baseline at `be74d44`: typecheck passed, **27/27 unit tests**, production build passed and **9/9 Chromium browser tests** passed, including actual X11 clipboard tests. Logs are `docs/evidence/phase3/baseline-*.txt`.

Created `checkpoint-phase2-approved` at that commit and development branch `phase3-formats`. Historical evidence, user files and the canonical v1 serialization remain unchanged. `src/editor`, `src/model` and `src/clipboard` have no diff from the checkpoint. Existing composer/MathLive interaction, two chats, native files and clipboard payloads remain the compatibility baseline. No push or publication occurred.

## Implementation and API decisions

- `src/formats/common.ts`, `tree.ts`: shared bounded conversion/error helpers; Saxes strict XML and parse5 inert HTML behind a DOM-free parsing boundary. Canonical validation is reused before/after conversion.
- `mathml.ts`: Presentation MathML subset via supported MathLive SSR conversion; exact current LaTeX annotation on export; foreign trees create editable generated LaTeX with XML provenance. No Content MathML.
- `mathjson.ts`, `mathjson-meta.ts`: isolated CortexJS 0.173.0 raw parse/box public APIs; bounded semantic function allowlist; no evaluation, assignments or equivalence claims. Notation/mode/provenance loss reported.
- `html.ts`: readable paragraphs/native MathML plus safely encoded validated schema-v1 carrier; exact native session recovery; constrained foreign text/math recovery. No imported HTML is mounted into the live DOM and no resources are fetched.
- `markdown.ts`: Markdown-it tokenizer plus bounded delimiter rules; dollars/backslash inline/display math, multiline display, escaped delimiters, code spans/fences. Mathematical source copied verbatim where supported; native metadata and formatting loss reported.
- `src/formats/index.ts`: optional explicit registry with six production adapters through the existing SDK. Core `src/sdk` still has two lightweight adapters and no codec/DOM/editor dependency. `presentation.ts` enables a lighter browser registry.
- SDK descriptor adds only optional `supportedConstructs` discovery metadata; registration validates and copies it. Contract/schema/clipboard versions are unchanged.
- `src/lab/index.ts`, `src/main.ts`, scoped CSS: lazily opened Format Lab with selection export, copy/download, paste/upload, source preview, explicit destination-chat commit and five-dimensional reports. Commit clones/rekeys messages; previews never replace the session. Stale input/format changes invalidate candidates.
- New tests/fixtures, four adapter conformance cases, DOM-free `examples/formats-consumer.ts`, and documented SDK/format workflows. `npm run example:formats` runs the independent format consumer.

All four production adapters support import and export; MathML/MathJSON export one selected equation, HTML/Markdown accept mixed messages or sessions through the SDK. Unsupported directions return structured failures. Reports distinguish text, mathematical structure, original source, visual fidelity and editability. External editing is never inferred from MathBridge editing.

## Actual final checks

Node 24.22.2; TypeScript 7.0.2; Vite 8.3.5; MathLive 0.111.4. Full evidence: `docs/evidence/phase3/`.

| Command/check | Actual result | Evidence |
|---|---|---|
| `npm run typecheck` | Passed: app, DOM-free SDK/examples, unit types | typecheck.txt |
| `MATHBRIDGE_EVIDENCE_DIR=docs/evidence/phase3 npm test` | **48 passed, 0 failed** | unit.txt |
| `npm run test:conformance` | **10 passed, 0 failed**; included in the 48, not additional unique tests | conformance.txt |
| `npm run build` | Passed; expected large optional-chunk warning | build.txt |
| `npm run build:sdk` | Passed, dependency graph guard retained | sdk-build.txt |
| `npm run example:sdk` | Executed exact native adapter workflow without DOM | sdk-consumer.txt |
| `npm run test:sdk-bundle` | Executed bundled SDK in Node | sdk-bundled-consumer.txt |
| `npx tsx examples/formats-consumer.ts` / `npm run example:formats` equivalent | All four import/export workflows executed without DOM | formats-consumer.json |
| `npm run smoke -- tests/browser.spec.ts tests/format-lab.spec.ts` with project-local Chromium 153 | **5 passed** (two Phase 0, three Lab) | browser-headless.txt |
| Existing Firefox BiDi scenario `node tests/firefox-clipboard.mjs` | **VERIFIED actual headed X11 clipboard**, no mock | firefox-run.txt, firefox.json/png |
| Existing headed Chromium native clipboard test | **FAILED to start first page**, before app navigation; full headed suite not verified | browser-headed-compatible-failure.txt, browser-independent-readiness.txt |
| `git diff --check` | Passed | final local check |
| Loopback endpoint | HTTP 200 | final local check |

Headless browser command used:

```
MATHBRIDGE_CHROMIUM=$PWD/.browsers/chromium-1243/chrome-linux64/chrome \
MATHBRIDGE_EVIDENCE_DIR=docs/evidence/phase3 PLAYWRIGHT_BROWSERS_PATH=.browsers \
npm run smoke -- tests/browser.spec.ts tests/format-lab.spec.ts
```

The compatible browser was downloaded project-locally using `PLAYWRIGHT_BROWSERS_PATH=.browsers npm exec --yes --cache .npm-cache --package playwright@1.63.0 -- playwright install chromium`; application dependency pins remain unchanged. Playwright library 1.64.1 controlled Chromium 153.0.8010.12 successfully in headless tests. This is the tested pairing, not a claim about all browser revisions.

## Browser observations and unresolved blocker

Chromium 153.0.8010.12 headless passed the complete Phase 0 composition/local transfer/source/native-file/fallback/error workflow and exact local corpus rendering. The new Lab workflow exported a mixed message through HTML, downloaded it, previewed/imported to Chat B, inspected exact fraction source, edited B to 3/4 and proved A remained 1/2 with surrounding prose intact. The other Lab tests verified all four format previews, stale-preview protection, unsafe upload rejection without remote requests, unsupported selection errors, native MathML rendering of controlled HTML and mobile width at 390px. Fresh desktop/mobile/native-HTML screenshots were inspected; this is appearance evidence, not a mathematical-equivalence proof. The engine remains null in the MathLive editor even after semantic conversion loads.

Firefox ESR **140.15.0**, headed on X11, passed the existing real clipboard script: native HTML + plain text copy, xclip independently verified text, source tab closed, receiver recovered three ordered runs and exact source, then a trusted keyboard MathLive edit stored `\frac34`. Report selected text/html/native recovery; custom MIME unsupported. No mocked clipboard contributed to this verdict. Format Lab was not separately automated in Firefox; no such compatibility claim is made.

After the successful initial baseline, headed Chromium **156.0.8078.4** stalled at `browserContext.newPage()`. A minimal launch with no application and no clipboard permissions reproduced the first-page failure. Project-local fresh config/cache/runtime and bounded per-process backend/GPU/session variants did not repair it. A downloaded Chromium **153.0.8010.12** reproduced the same headed failure while its headless tests passed. Logs contain a DBus systemd scope error about a namespace process being a kernel thread; this is an observation, **not a proven root cause**. No workstation/global settings or sandbox protections were changed. Temporary diagnostic flags were removed; actual clipboard tests remain headed and their assertions unchanged.

A headless X11-backend diagnostic correctly failed the independent xclip check: the OS selection still held Firefox's earlier content. Therefore headless clipboard APIs were **not** counted as an OS regression pass. Seven existing headed clipboard scenarios could not be completed post-change; permission/custom-format/HTML/plain-text/error browser regressions remain unverified in Chromium, although their pure validation tests pass and Firefox native transport passes. Mock-based permission/error tests are not real transport evidence. Resolving the desktop/headed-browser startup condition and rerunning `PLAYWRIGHT_BROWSERS_PATH=.browsers npm run smoke` is the outstanding acceptance action. Further global desktop/sandbox intervention is outside this assignment's authorization.

## Conversion coverage and fidelity

The [compatibility matrix](docs/FORMAT_COMPATIBILITY.md) links actual **32 corpus round trips** (eight expressions × four formats). All imports/exports succeeded for that supported corpus. Annotated MathML, HTML native carrier and Markdown retain tested current mathematical strings (8/8 each). Native HTML also deep-compares a mixed session including IDs/order/modes/metadata/alternates. MathJSON reimports/reexports valid supported trees; 4/8 source strings happen to match, while integral, matrix, subscript and summation notation change. All semantic reports remain partial for source/structure, and export appearance is unsupported.

Foreign MathML tests cover nested fractions, integral/sum limits, Greek/powers/grouping and matrices with generated-source provenance. Foreign HTML tests preserve ordered prose/math and report styling loss. Markdown tests cover multiple inline expressions, all delimiter forms, multiline display, escapes and code protection. Empty HTML/Markdown sessions and unsupported math-only session exports are tested. Negative inputs cover malformed/oversized content, XML entities/depth, unsafe HTML/resources/events, invalid native carriers, executable/unknown MathJSON heads, invalid matrix/range shapes, and delimiter-heavy Markdown. Exact-source checks are intentionally absent for semantic conversion. No Word, chat-service or arbitrary-web-page compatibility is claimed.

## Repairs and audit trail

1. Installed Compute Engine types rejected the older canonical parse option; switched to documented `{form: 'raw'}` with `.json` / `.latex` public interfaces. Build and corpus tests pass.
2. Markdown escaped brackets could collide with the backslash math delimiter. Export now entity-encodes literal brackets/ampersands; a literal-prose round-trip regression passes.
3. An initially combined Lab/Compute Engine chunk delayed ordinary Lab startup. Split the semantic module into first-MathJSON-use loading; browser tests verify no CortexJS request during ordinary composition or opening the Lab.
4. Added narrow supported notation for library Abs/Exp serialization. Literal Unicode MathJSON symbols can serialize as unsupported `\text`; they now have explicit failure evidence rather than a false successful-source claim. Named Greek and standard functions pass.
5. Headed Chromium startup retries failed independently of app code; preserved failure evidence and kept acceptance inconclusive. No test was weakened to hide the OS clipboard contradiction.

## Performance and dependencies

Pinned runtime additions: Compute Engine 0.173.0, markdown-it 15.0.3, parse5 8.1.0, saxes 6.0.0; development-only markdown-it types. Lockfile records versions. Libraries/assets run locally; no CDN or remote math service.

| Production JS | Size | gzip | Loading |
|---|---:|---:|---|
| Initial application | 837.22 kB | 232.86 kB | Normal page |
| Presentation Lab | 651.21 kB | 200.80 kB | Open Format Lab |
| MathJSON engine | 5,371.16 kB | 1,560.17 kB | First semantic conversion only |
| Standalone core SDK | 21.12 kB | 6.73 kB | Independent build |

Baseline initial entry was 834.63 kB / 231.88 kB gzip: initial increase about 1 kB gzip. CSS is 2.43 kB / 0.95 kB gzip. Browser workflow durations (about 3.6–11.6 seconds including all test actions, with total startup overhead) are recorded in browser-headless.txt, not asserted as a benchmark. Optional semantic parsing still has a substantial memory/download cost; no measured peak-RAM claim is made.

## Acceptance checklist

| Gate | Status | Evidence/limit |
|---|---|---|
| 1. MathML supported subset import/export | VERIFIED | Corpus + foreign-tree + negative tests |
| 2. MathJSON supported subset import/export | VERIFIED | Corpus, functions, checked trees, negative tests |
| 3. Safe HTML mixed import/export | VERIFIED | Exact native + foreign ordering + malicious inputs |
| 4. Markdown prose/math import/export | VERIFIED | Corpus, dialect/code/escape/negative tests |
| 5. Public SDK contract | VERIFIED | Four conformance cases; independent Node consumer |
| 6. Visual Format Lab | VERIFIED | Three actual browser workflows/screenshots |
| 7. Test-backed matrix | VERIFIED | 32 generated records plus dedicated foreign/security cases |
| 8. Unsupported/lossy reports | VERIFIED | Explicit typed failures/five fidelity dimensions |
| 9. Native and clipboard preservation | INCONCLUSIVE overall | Native tests + actual Firefox pass; Chromium suite incomplete |
| 10. Full Phase 0–2 regressions | INCONCLUSIVE | 48 unit + two core browser pass; headed suite startup blocker |
| 11. Production build | VERIFIED | Final successful build |
| 12. Separate DOCX/OMML assessment | VERIFIED | docs/DOCX_OMML_FEASIBILITY.md; no product converter added |

## Known limitations and handoff

Supported subsets are deliberate: no Content MathML, universal LaTeX/MathJSON parsing, arbitrary HTML recovery, complete Markdown word processing or semantic-equivalence guarantee. Presentation/foreign semantic conversions may generate new notation and lose native metadata. Imports are bounded and can reject valid but out-of-subset content. MathML/MathJSON export is equation-only. External editability is untested. Native HTML metadata is authoritative data, not proven equivalent to visible markup. The optional semantic chunk remains large. Firefox Lab and external application compatibility are not verified. The required Chromium clipboard regression completion is the sole outstanding acceptance blocker.

Documentation: README; SDK/contract/conformance updates; individual adapter documents; compatibility matrix; bounded DOCX/OMML feasibility assessment with licensing/runtime/size sources. Broad DOCX/PDF and Phase 4 are intentionally absent.
