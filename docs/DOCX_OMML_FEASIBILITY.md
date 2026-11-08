# Bounded DOCX / OMML feasibility assessment

Investigation only. No DOCX converter, package, server or experimental adapter is registered or required for Phase 3. Broad DOCX/PDF interoperability remains Phase 4.

## Representation

Word stores mathematical equations in Office Math Markup Language (OMML), inside the DOCX Open Packaging Convention ZIP/XML document parts. Inline math uses Office math objects, while display math can use math paragraphs. This is not a screenshot and is distinct from Presentation MathML. Microsoft documents MathML/LaTeX interchange and OMML storage: [Microsoft 365 math](https://learn.microsoft.com/en-us/office/math), [MathML support and mapping limitations](https://learn.microsoft.com/en-us/office/math/mathml).

## Candidate paths inspected

| Candidate | Role | Runtime and licensing | Size evidence / assessment |
|---|---|---|---|
| [docx / dolanmiu](https://github.com/dolanmiu/docx), [math API](https://docx.js.org/api/modules/math.html) | Creates DOCX/OMML math components (fractions, scripts, integrals/sums, etc.); not by itself a universal MathML↔OMML importer | JS/TS; documented browser and Node use; MIT | npm 9.15.2, unpacked 20,477,826 bytes observed. Includes distribution assets; this is **not** measured browser bundle size. Tree-shaken/lazy final size requires a future build measurement |
| [fiduswriter/mathml2omml](https://github.com/fiduswriter/mathml2omml) | Pure JavaScript MathML→OMML XML without XSLT; does not establish a reverse converter | JS; LGPL-3.0-or-later per upstream README/package; review distribution/modification obligations before adoption | npm 0.5.0, unpacked 617,371 bytes observed. Appropriate to isolate/lazy-load; final minified size not measured |
| [jgm/texmath](https://github.com/jgm/texmath) | Reads/writes TeX, Presentation MathML and OMML; established bidirectional conversion foundation behind Pandoc | Haskell; upstream GPL-2.0 license classification. Normally native executable/local process, not ordinary browser JS | Native distribution/build is substantially heavier than a small JS adapter; exact deployment size was not measured. WASM would require a separately verified build and startup/memory assessment |
| [Pandoc](https://pandoc.org/MANUAL.html) using texmath | Broader document wrappers; manual explicitly documents OMML math output for DOCX/PowerPoint | Native Haskell CLI/local service route, not a required browser runtime; licensing/deployment must be reviewed at adoption | Broad document/runtime dependency rather than a small browser feature; do not add to initial application bundle |

Package versions/licenses/unpacked sizes were queried from npm without installing these candidates; captured metadata is in docs/evidence/phase3. Upstream source/API documentation was inspected. Availability of a release is not a guarantee of future maintenance; activity and security posture must be rechecked before Phase 4 selection. The small mathml2omml project's reverse coverage and maintenance confidence are weaker than a broad bidirectional ecosystem. No licensed test corpus from those projects was copied.

## Practical boundary

An isolated **OMML XML text** adapter is practical with the present SDK's string payload contract. It could consume a supported Presentation MathML tree or validated canonical LaTeX and map to established OMML components. A browser-only JS pipeline is feasible for that subset; it does not inherently require WASM or a service. Returning a full binary .docx also needs ZIP/container packaging and a deliberately designed binary/download boundary; do not disguise ZIP bytes as ordinary text or change canonical schema v1 to accommodate it.

For broad bidirectional DOCX import/export, an isolated native Pandoc/texmath worker or a validated WASM build is another option. It would add process management, licensing, sandboxing, resource limits and deployment work; it is not justified as an incidental Phase 3 dependency. There is no cloud requirement for these local approaches.

## Fidelity, editability and future tests

OMML can remain editable in Word when a compatible subset is correctly encoded, but neither similar appearance nor generated XML proves a particular Word release accepts/edits it. Delimiter sizing, accents, n-ary operator limits, spacing, matrices, custom macros and unsupported MathML elements can change or fail mapping. Original LaTeX spelling/metadata usually cannot be recovered from OMML alone. A separate native-source carrier would need actual preservation testing across Word save/reopen cycles; external applications may strip it.

A future isolated proof must validate XML/package safety (ZIP bomb/path traversal/external relationships/macros), pass construct-level round trips, open in an actual targeted Word/LibreOffice version, edit the equation and verify output. None of those external-application tests occurred here. No lossless or Word-compatibility verdict is claimed. The decision for this phase is **feasible for a bounded future adapter, not implemented or VERIFIED as a product feature**.
