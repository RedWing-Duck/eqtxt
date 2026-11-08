# MathBridge Stage 3.9 report

Date: 2026-11-06. Local lab: **http://127.0.0.1:5173/interop**. Existing chat: `/chat`; development and Format Lab: `/`.

**Implemented-subset acceptance: VERIFIED**, subject to the test receipts below. **Microsoft Word interoperability: NOT YET VERIFIED.** The bounded converter is experimental, not full Word document round-trip support. LibreOffice results are explicitly independent of Word.

## Checkpoint and scope

Branch: `stage3-9-interop`. Local checkpoint: `checkpoint-before-stage3-9`, commit `05c9296` (approved context-menu baseline). Existing work was preserved. No push, publication, global configuration change, remote document upload or Stage 4 implementation.

Baseline: typecheck/build passed; 50 unit tests passed, including 10 conformance tests; 15 available headless browser scenarios passed. Saved baseline receipts are in `docs/evidence/stage3-9/baseline-*.txt`.

## Delivered

- Dedicated local Interoperability Lab with file upload, actual clipboard inspection, exposed MIME reporting, explicit-source input, safe recognition and editable MathLive preview.
- Input recognition for native `.eqtxt`, DOCX/OMML, MathML, HTML, Markdown, supported MathJSON and explicit LaTeX/text. Unsupported researched containers are identified without claiming equation reconstruction.
- Separate parsing/reconstruction, source provenance, equation count, inline/display layout, warnings and five-dimensional fidelity reports. User action activates a recovered document; invalid input retains the prior preview.
- Inline / Own line changes canonical mode only. Visual edits preserve imported provenance and update the source through existing MathLive integration.
- Native export, mixed Markdown/HTML export, selected-equation LaTeX/MathML/MathJSON/OMML, and binary DOCX export with actual native Office Math markup.
- DOM-free optional recognition and document modules, additive SDK binary transport helpers, explicit static binary adapter list, and existing SDK-conformant OMML / LaTeX text adapters.
- A 12-format research matrix, bounded Office architecture/security documentation, reproducible fixtures and independent external-application evidence.

Core schema v1, existing adapters, structured clipboard transport, `/chat` layout and approved MathLive context-menu code remain unchanged. Source changes are isolated to `src/documents/`, `src/recognition/`, `src/interop/`, the additive `src/sdk/binary.ts` export and entry-route selection. Tests/examples/docs/package lock accompany them.

## Conversion architecture and coverage

ZIP central/local preflight → bounded streaming DEFLATE → namespace-aware XML / relationship and content-type validation → ordered Word paragraphs / OMML → existing Presentation MathML conversion → canonical validation. Export uses MathLive's existing SSR mathematical conversion, explicit inverse OMML mappings and a new minimal OPC package. No Office application or server is required by the webpage.

| Route | Actual evidence / result |
|---|---|
| DOCX → MathBridge | Synthetic independently authored 12-equation corpus recovered with editable LaTeX, original normalized OMML alternate, ordering and mode; actual LibreOffice-saved fraction also recovered |
| MathBridge → DOCX | Native `m:oMath`, `m:f`, scripts, radicals, n-ary and matrix structures inspected; no equation image or raw LaTeX substitute |
| DOCX → MathBridge → DOCX | All 12 corpus equations exported, independently ZIP/XML inspected |
| MathBridge → DOCX → MathBridge | Ten mathematical construct fixtures with source object immutability, generated editable source and supported modes checked |
| MathML / Markdown / HTML → MathBridge | Existing adapters reused; new recognition unit/browser tests plus original Format Lab regressions passed |
| Native clipboard → MathBridge | Headed Firefox / X11, trusted interaction and independent xclip evidence; edited Interop result pasted back into chat with new IDs and unchanged original |
| DOCX external editor | LibreOffice 25.2.3.2 opened a MathBridge-generated fraction as a native Formula, changed it to 3/4, saved and reopened it as editable; saved DOCX reimported successfully |
| Microsoft Word | NOT YET VERIFIED: Word unavailable; no Word-origin fixture or clipboard observation claimed |

Supported math: variables, bar fractions and nesting, powers, subscripts/combined scripts, radicals, Greek/Unicode tokens, grouping, supported summation/integral limits and rectangular matrices up to 20 × 20. The synthetic corpus has 12 equations including mixed inline/display prose. Fixtures and their SHA-256/provenance are documented in `tests/fixtures/stage3-9/README.md`.

## Fidelity distinctions

- **Original source:** unchanged native content/clipboard retains source. OMML conversion generates LaTeX; it does not recover a nonexistent original LaTeX spelling. Original validated OMML is retained in normalized alternate form, not byte-exact XML.
- **Structure:** supported typed Office constructs are tested, but token/grouping changes can occur. General structure fidelity remains partial. No semantic-equivalence claim.
- **Text/order:** supported paragraph text and math ordering recover; a display equation may split exported Word paragraphs, so original block segmentation/styles are not preserved.
- **Visual:** actual browser screenshots show rendered/editable fractions on desktop/mobile; actual LibreOffice PDF/render shows the edited fraction. General Office typography/layout fidelity is partial.
- **Editability:** recovered equations are MathLive objects. LibreOffice fraction editability was tested separately. External Word editability remains unverified, not inferred from XML or visual similarity.

## Commands and verification receipts

All commands executed locally with Node 24.22.2. Final receipts are in `docs/evidence/stage3-9/`.

| Check | Result / receipt |
|---|---|
| `npm run typecheck` | PASS; final-types.txt |
| `npm test` | 63 passed, 0 failed; final-unit.txt |
| `npm run test:conformance` | 12 passed, 0 failed; final-conformance.txt (subset of unit count) |
| `npm run build` | PASS; final-build.txt |
| `npm run build:sdk` | PASS; final-sdk-build.txt |
| `npm run test:sdk-bundle` | PASS in Node without DOM; final-sdk-bundle.txt |
| `npm run example:sdk` / `npm run example:formats` | PASS; final-sdk-example.txt / final-formats-example.txt |
| `MATHBRIDGE_EVIDENCE_DIR=docs/evidence/stage3-9 npm run example:office` | PASS, 12 recovered/exported equations; final-office-consumer.txt |
| `npx --no-install tsx examples/inspect-office.ts` | PASS, actual LibreOffice output reimported with fraction 3/4; final-office-reimport.txt |
| `python3 tests/inspect-office-package.py` | PASS, independent Python ZIP CRC/XML structure inspection of four generated documents; package-inspection.json |
| Playwright core, Format Lab, single-chat, context-menu and Interop specs | 18 passed; final-browser.txt |
| `npm run test:firefox-chat` | VERIFIED genuine headed Firefox/X11 clipboard; final-firefox-chat.txt |
| `npm run test:firefox-context-menu` | VERIFIED genuine headed Firefox interactions/clipboard; final-firefox-context-menu.txt |
| `npm run test:firefox-interop` | VERIFIED genuine headed Firefox/X11 chat → Interop → chat; final-firefox-interop.txt |
| Actual LibreOffice UNO / ZIP inspection / save and reopen | VERIFIED for LibreOffice only; libreoffice.json, libreoffice-edited.docx, libreoffice-render.pdf/png |

Browser test command: `MATHBRIDGE_CHROMIUM=$PWD/.browsers/chromium-1243/chrome-linux64/chrome MATHBRIDGE_EVIDENCE_DIR=docs/evidence/stage3-9 PLAYWRIGHT_BROWSERS_PATH=.browsers npm run smoke -- tests/browser.spec.ts tests/format-lab.spec.ts tests/single-chat.spec.ts tests/context-menu.spec.ts tests/interop.spec.ts`.

Firefox tests run with `MATHBRIDGE_EVIDENCE_DIR=docs/evidence/stage3-9`. Browser versions: Firefox ESR 140.15.0 (headed); Chrome for Testing 153.0.8010.12 (headless). Headed Chromium's pre-existing page-startup stall remains unresolved; no headed Chromium OS clipboard claim is made. Browser API and mocked error-path tests are not counted as OS transport proof. Firefox trusted keyboard/mouse actions and actual xclip reads supply that evidence.

## Security tests and limits

Tested malformed ZIP/XML, CRC mismatch, excessive entries, path traversal, declared ZIP bombs, dishonest expanded-size streams, oversized and excessive-depth XML, entity/DTD input, external/missing relationships, unexpected/active content types, unsupported Word/OMML constructs and populated hidden arguments. Import failure retains the prior valid preview.

Limits: 4 MB compressed, 8 MB expanded, 128 entries, expansion ratio 200; 1 MB per XML/text input, XML depth 48, combined 50,000 nodes, 256 equations. ZIP64/encryption/symlinks/alternate paths, macros/media/embedded binaries and external relationships are rejected. No imported resources are fetched or executed. See `DOCX_IMPORT_EXPORT.md` for exact scope; this is not a complete Office security audit.

## Failures and repairs

- Initial npm metadata inspection attempted a read-only global cache; subsequent operations used project-local `.npm-cache`.
- Browser test assertions initially treated a textarea as text content and matched internal MathLive status roles; corrected assertions target actual values and the application status. No application behavior or acceptance criterion was weakened.
- Unknown `*Pr` OMML elements were initially filtered too broadly; replaced with an explicit supported-property set and added rejection coverage.
- LibreOffice emits harmless unused PNG/JPEG content-type declarations plus paragraph/section properties. Allowed those declarations and the observed benign property names; actual non-XML/media payloads remain rejected.
- Populated hidden mathematical degree/limit arguments now fail explicitly to avoid silent content loss.
- A new negative test initially invoked an optional adapter method directly; corrected it to exercise the public registry and satisfy its import context contract.

## Resource impact

Only new runtime dependency: **fflate 0.8.3, MIT**. Existing saxes, MathLive SSR, format adapters and optional Compute Engine are reused. Compared with baseline production build, added JS is approximately **53.13 KB / 20.99 KB gzip** (bundle-comparison.json; rounding varies slightly after formatting). Core SDK bundle: **21.98 KB / 6.95 KB gzip**. The pre-existing semantic MathJSON chunk remains approximately 5.37 MB / 1.56 MB gzip and loads only for semantic conversion. Office/recognition code is not initialized by `/chat`, verified by a browser network test. The preview renders at most 64 equations while preserving remaining recovered content for export. No comprehensive memory benchmark was performed; parsing/output limits bound work but do not constitute measured peak-RAM claims.

## Acceptance and limitations

| Gate | Status |
|---|---|
| Real-browser Interop Lab and supported format recognition | VERIFIED |
| Existing adapter conformance and core SDK independence | VERIFIED |
| Native OMML DOCX recovery and editable mathematical preview | VERIFIED for documented subset |
| Fraction/exponent/radical/declared-construct bounded round trips | VERIFIED |
| Native Office equation export / independent package inspection | VERIFIED for generated package subset |
| Inline / Own line source-preserving transition | VERIFIED |
| Unsupported input reporting and security regressions | VERIFIED |
| Original chat/context-menu/genuine clipboard workflow | VERIFIED |
| External Microsoft Word rendering/editability/clipboard | NOT YET VERIFIED |

Known limitations: main-body supported paragraphs only; full Word styles, tables, images, tracked changes, fields and arbitrary OOXML are unsupported. No PPTX/XLSX/ODT/Pages/PDF conversion, OCR, desktop package or extension was implemented. Word-specific manual procedure is documented. LibreOffice native clipboard exposed private object/image representations, not demonstrated browser-readable OMML. Synthetic fixtures are labeled and never offered as Word behavior evidence.

**Final verdict: VERIFIED for the implemented Stage 3.9 subset. Microsoft Word interoperability remains NOT YET VERIFIED.**

Server remains loopback-only at port 5173 in the MathBridge development terminal. Stop with Ctrl+C in that terminal; restart with `npm run dev -- --port 5173` (load the installed Node path if needed).
