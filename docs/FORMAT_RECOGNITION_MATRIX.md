# Format recognition research matrix

Research and local evidence: 2026-11-06. **Recognition is not reconstruction.** File extensions/MIME identify candidates; validated explicit structure determines recovery. No OCR, arbitrary mathematical inference or remote document processing is implemented. Browser clipboard observations cover exposed MIME only, not every native OS format.

Evidence levels: **T** local deterministic + browser tests; **A** actual named external application; **S** public specification/library research only. “Feasible” is an engineering assessment, not implemented compatibility. All clipboard columns describe candidates unless explicitly marked observed.

| Target / support | Representation / container; semantics | Clipboard / browser recognition | File import / export | Expected losses; current evidence |
|---|---|---|---|---|
| Markdown — Implemented and tested subset | UTF-8 prose, math delimiters, fenced/code spans; notation, not semantic AST | Usually text/plain; explicit format selection for ambiguous dollar dialect | Existing `markdown` SDK adapter both ways | IDs, provenance and rich styling lost; supported math source and order tested; T |
| HTML — Implemented and tested subset | HTML tree; MathML, native metadata or explicit math source; presentation | text/html plus text/plain; safe native carrier prioritized, supported MathML parsed | Existing `html` adapter both ways, no remote resources | Arbitrary page styles/resources unsupported; foreign HTML need not have editable math; T |
| MathML — Implemented and tested Presentation subset | XML MathML namespace; Presentation layout; Content semantics distinct | application/mathml+xml or HTML math island; structurally recognized | Existing `mathml` adapter both ways | Original foreign LaTeX unavailable; unsupported elements fail; T |
| MathJSON — Implemented and tested subset | JSON expression trees; semantic operators through Compute Engine | JSON/plain candidates require explicit intent when ambiguous | Existing `mathjson` adapter both ways, semantic library lazy | Normalization and notation changes; unsupported operators fail; no semantic-equivalence claim; T |
| LaTeX — Partially implemented | Explicit delimited math or selected equation source, not full TeX document/macros | application/x-latex, explicit \(…\) / \[…\]; prose remains prose | New equation-only `latex` adapter; .txt supports explicit delimiters, .tex explicit equation intent | No arbitrary packages/macros/preamble; native metadata lost; T |
| DOCX — Partially implemented, experimental bridge | OPC ZIP, WordprocessingML paragraphs + native OMML; editable layout structure | Word may offer HTML/RTF/private Office objects/images; browser cannot assume OMML access | New bounded `docx-omml` binary adapter both ways | Main body subset; styles/layout/objects not preserved; generated LaTeX not original; T + A LibreOffice, Word NOT YET VERIFIED |
| PPTX — Technically feasible, not implemented | OPC ZIP, slides/shapes and relationships; Office math may appear in drawing extension such as a14:m; images/OLE separate | Rich Office/native data or rendered images possible; no tested payload | Container recognition only; no importer/exporter | Shape placement, text runs, drawing wrappers and unsupported objects need dedicated mapping; S |
| XLSX — Technically feasible, not implemented | OPC ZIP, worksheets/shared strings/drawings; cell `<f>` calculation formulas are not OMML equations; drawing Office objects/images separate | Grid HTML/text, formulas or private spreadsheet data; no tested equation clipboard | Container recognition only; no importer/exporter | Calculation semantics, values, displayed text and equation objects must remain distinct; S |
| ODT — Technically feasible, not implemented | ODF ZIP, content.xml/manifest; embedded formula subdocument can contain MathML | Application-dependent HTML/text/images/private formula objects | Container recognition only; no importer/exporter | Styles, embedded-object linking and formula notation mapping need tests; S |
| Apple Pages — Experimental research, unsupported conversion | Proprietary version-dependent package/IWA document internals; equation UI accepts LaTeX/MathML, which does not specify container storage | Platform-dependent rich/native clipboard; no Apple observation | Container candidate recognized by name only; no importer/exporter | Private storage and application behavior unverified; supported interchange is preferable; S |
| PDF — Unsupported reconstruction | Page drawing/text/images; some tagged PDFs have formula tags/alternate text or associated source, many do not | Plain text/images possible; visual formula not structural proof | Filename recognized only; no import/export or OCR | Font encodings, reading order and structure/source frequently absent; S |
| Plain text — Implemented and tested | Unicode strings; no inherent equation model | text/plain directly observed through Firefox/X11; explicit delimiters only reconstructed | .txt import; ChatGPT/text and selected LaTeX exports | Ordinary prose unchanged; raw dollars/backslashes not automatically equations; text fallback cannot promise external editability; T |

## Candidate tools, licensing and fixture requirements

| Target | Libraries/specifications worth investigating | Licensing concerns | Fixtures still needed / existing fixtures |
|---|---|---|---|
| Markdown | Existing markdown-it tokenizer and documented math scanner | MIT existing dependency | Existing code spans/fences/escaped delimiters/inline/display corpus |
| HTML | Existing parse5 + whitelist and canonical validation | MIT existing dependency | Existing safe/unsafe HTML; genuine foreign-application HTML still desirable |
| MathML | Existing saxes + MathLive SSR; W3C MathML | ISC saxes; MIT MathLive; no new converter | Existing fractions/scripts/integrals/matrices and malformed XML |
| MathJSON | Existing CortexJS Compute Engine | MIT existing dependency | Existing semantic operator, unsupported/error and normalized-source corpus |
| LaTeX | Existing MathLive/checkLatex supported subset | MIT existing dependency; avoid executing TeX | Explicit-source, ordinary prose, unsupported command fixtures |
| DOCX | fflate, custom bounded mapping; omml2mathml, mathml2omml alternatives researched | fflate MIT; alternatives Apache-2.0 / LGPL-3.0-or-later not installed | Labeled synthetic 12-case corpus, actual LibreOffice-saved fraction; genuine Microsoft Word-created corpus still needed |
| PPTX | OPC reader + public OOXML/Office extension specs | fflate MIT reusable; any future converter needs license review | Word/PowerPoint versions, inline/display, a14:m, images and embedded objects separately |
| XLSX | SheetJS or ExcelJS for spreadsheet containers; OOXML drawing math investigation separate | SheetJS CE Apache-2.0, ExcelJS MIT; versions/distribution review before adoption | Native editable equation shapes versus `<f>` calculations, values, strings and pictures |
| ODT | fflate + ODF MathML parser; LibreOffice external validation | fflate MIT; ODF spec terms; no new dependency installed | Actual formula subdocuments, manifests, broken relationships, independent editor tests |
| Pages | Supported export/interchange; no selected native converter | Proprietary format; no reverse-engineered dependency adopted | Actual Pages versions/platform exports and clipboard data, legal fixtures |
| PDF | PDF.js for reading/rendering; tagged formula/associated-source research | Apache-2.0 PDF.js; OCR/model license and resources need separate scope | Tagged with source, tagged without source, untagged/vector/image equations distinguished |
| Plain text | Existing bounded explicit-delimiter parser | Existing project code only | Literal dollars/backslashes, mixed paragraphs, malformed delimiters, real clipboard |

These candidate libraries are not promises of mathematical conversion. Only fflate was added in this stage. No PPTX/XLSX/ODT/Pages/PDF converter is registered.

## Sources and interpretation

- [ECMA-376 packaging and vocabularies](https://ecma-international.org/publications-and-standards/standards/ecma-376/) underpins Office container research.
- [Microsoft Office MathML mapping](https://learn.microsoft.com/en-us/office/math/mathml) documents Presentation MathML interoperability and display layout; application/version observations still require testing.
- [Microsoft SpreadsheetML formulas](https://learn.microsoft.com/en-us/office/open-xml/spreadsheet/working-with-formulas) describes cell calculations, a different kind of mathematical data from Office equations.
- [Microsoft PPTX extensions](https://learn.microsoft.com/en-us/openspecs/office_standards/ms-pptx/) covers PresentationML extension markup; no slide converter was tested.
- [OASIS OpenDocument 1.3](https://docs.oasis-open.org/office/OpenDocument/v1.3/os/) supplies the ODF container/schema reference.
- [Apple equation authoring](https://support.apple.com/en-eg/102138) describes supported authoring input, not a public native Pages parser.
- [PDF Association Math in PDF](https://pdfa.org/download-area/publications/BPG-Math-in-PDF.pdf) explains mathematical accessibility/source considerations; visual PDF extraction alone cannot establish an expression tree.
- [Web Clipboard API](https://www.w3.org/TR/clipboard-apis/) defines web-visible access/security. Native clipboard formats may be inaccessible.

Local implementation evidence: `tests/documents.test.ts`, `tests/office-conformance.test.ts`, `tests/interop.spec.ts`, `tests/firefox-interop.mjs` and `docs/evidence/stage3-9/`. The actual LibreOffice clipboard contained private object formats and images, not a browser-readable MathML/OMML equation claim.
