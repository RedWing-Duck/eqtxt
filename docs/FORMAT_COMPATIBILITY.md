# Phase 3 conversion compatibility

Reproduce: `MATHBRIDGE_EVIDENCE_DIR=docs/evidence/phase3 npm test`, `npm run test:conformance`, `npm run example:formats`. The machine-readable [32-case matrix](evidence/phase3/format-matrix.json) records actual input/recovered strings and both reports. Tests do not assert semantic equivalence.

The eight-expression corpus is the four exact required fixtures (error expression, integral, 2×2 matrix, nested fraction), plus alpha+beta, subscript/superscript, summation and sin/cos. Each expression is exported and imported through each format. Separate tests cover mixed prose, multiple equations, modes, empty documents, foreign content, malformed/unsafe input and unsupported conversions.

| Route | Successful tested coverage | Source policy | Structure / editability | Limits |
|---|---|---|---|---|
| MathBridge → MathML | 8/8 corpus; Presentation markup plus annotation | Exact current LaTeX annotation; canonical source untouched | Presentation structure partial; external editing unsupported | One equation; explicit command/tree subset |
| MathML → MathBridge | 8/8 annotated exports; five foreign-tree cases | Annotation copied exactly; foreign trees generate a new baseline with XML alternate | Editable MathLive run; structural inference partial | No Content MathML; unsupported layout/glyphs rejected |
| MathBridge → MathJSON | 8/8 corpus through raw CortexJS parse | Original spelling/provenance partial | Semantic tree, no visual representation; external editing unsupported | One equation; allowlisted functions/arity |
| MathJSON → MathBridge | 8/8 exports; standard functions, named Greek | New generated LaTeX; original JSON retained | Editable inside MathBridge; structure/appearance partial | Unsupported serialization fails explicitly |
| MathBridge → HTML | 8/8 corpus; mixed native session with IDs/modes/metadata/alternates | Exact validated native carrier plus readable MathML | Native structure preserved; external editing unsupported | Supported math subset; no CDN |
| HTML → MathBridge | Exact native session; foreign prose/MathML | Native exact; foreign source generated or recovered from documented marker | Native editable structure preserved; foreign partial | Safe allowlist; no arbitrary web-page recovery |
| MathBridge → Markdown | 8/8 corpus; mixed prose/math and literal-delimiter prose | Current math strings verbatim; old metadata/IDs lost | Ordered math retained; block/format metadata partial | Documented math dialect; code-format loss reported |
| Markdown → MathBridge | 8/8 exports; dollar/backslash delimiters, multiline display, code protection | Explicit math copied verbatim into a new baseline | Editable MathLive math; text styling reduced | No arbitrary-prose inference; unsupported delimiter collisions/CR input rejected |

## Round trips

- Annotated MathML: 8/8 exact current mathematical source strings and tested alternating modes; IDs/metadata are not native-preserving. This is notation recovery, not proof that presentation and annotation mean the same thing.
- MathJSON: 8/8 valid editable reimports/reexports. Only 4/8 strings happen to match exactly. Integral spacing/limits, matrix spacing/newline, subscript braces and summation formatting change. Source policy remains **partial for every semantic route**, including matching strings. Display mode is absent and imports inline.
- HTML native carrier: 8/8 source checks plus a deep-equal mixed session test preserves identifiers, order, metadata, display modes and alternates. HTML appearance and annotation consistency are not proven equivalent.
- Markdown: 8/8 exact mathematical source/mode checks; supported literal prose escapes and mixed ordering tested. Native IDs, alternate representations, historical original-source metadata, chat partition and some block grouping are lost. This is not a lossless native document round trip.

## Appearance and browser evidence

Chromium **153.0.8010.12 headless**: five browser tests passed, including the complete Phase 0 workflow, local exact-source corpus rendering, Lab HTML export/import/source inspection/independent edit, all-format previews/security, and controlled native MathML HTML rendering with zero external requests. Screenshots: [Lab desktop](evidence/phase3/format-lab-desktop.png), [mobile](evidence/phase3/format-lab-mobile.png), [native HTML](evidence/phase3/exported-html-native.png). Screenshot review confirms readable fractions; it is not a general visual-equivalence proof.

Firefox ESR **140.15.0 headed**: the existing real X11 clipboard native message scenario passed after these changes, including source-tab closure, xclip text verification and keyboard MathLive edit. This does not establish Format Lab coverage in Firefox or Word/other external applications.

The full headed Chromium clipboard regression suite could not be completed: both installed 156.0.8078.4 and project-local 153.0.8010.12 stalled creating their first page before application navigation. Headless Chromium does not prove X11 clipboard access; a diagnostic headless xclip assertion correctly failed against the unrelated Firefox clipboard contents. See PHASE_3_REPORT.md. No mock is counted as a real OS exchange.

## Negative and unsupported routes

All four reject oversized input and unsupported LaTeX (for example color commands) rather than silently discarding it. MathML rejects malformed XML, DTD/entities, unsafe attributes, Content MathML, invalid arity and excessive depth. MathJSON rejects malformed JSON, unknown/executable heads, bad arity/matrix/range shapes and prototype-sensitive objects. Literal Unicode MathJSON symbols that serialize into unsupported text notation fail; named Greek identifiers work. HTML rejects scripts, event handlers, SVG/images/resource URLs and malformed/unsupported native carriers. Markdown protects code from math parsing, rejects images and delimiter-heavy/CR inputs, and reduces styling/links to inert prose. HTML/Markdown empty sessions work; math-only formats reject session export with an actionable unsupported-direction result.

No route proves mathematical equivalence. No external editor's native editability is claimed. Detailed bounds and subset definitions are in each adapter document.
