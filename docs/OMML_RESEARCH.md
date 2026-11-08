# Office Math research and implementation decision

Research date: 2026-11-06. Implementation scope is the bounded subset in [DOCX_IMPORT_EXPORT.md](DOCX_IMPORT_EXPORT.md).

## Representation

[ECMA-376](https://ecma-international.org/publications-and-standards/standards/ecma-376/) defines OOXML markup and package conventions. DOCX is an OPC ZIP package, not a LaTeX file. Office mathematical objects use the Office Math namespace. `m:oMath` groups an equation; `m:oMathPara` supplies display-paragraph context. Fractions (`m:f`), script families, radicals (`m:rad`), n-ary operators, delimiters and matrices store mathematical structure rather than a screenshot.

[Microsoft's Presentation MathML mapping](https://learn.microsoft.com/en-us/office/math/mathml) documents how Office maps mathematical layout constructs. Content MathML semantics are a separate concern. Our bridge reuses existing Presentation MathML conversion; it does not prove semantic equivalence.

## Alternatives evaluated

| Candidate | Direction / role | Licensing and constraints | Decision |
|---|---|---|---|
| [scienceai/omml2mathml](https://github.com/scienceai/omml2mathml) | OMML → MathML JS | Apache-2.0; DOM/XPath dependencies; no inverse or our package security boundary | Researched, not installed |
| [fiduswriter/mathml2omml](https://github.com/fiduswriter/mathml2omml) | MathML → OMML JS | LGPL-3.0-or-later; inverse still needed; distribution obligations require review | Researched, not installed |
| `docx` | General OOXML generation | MIT; broader document stack than required, no corresponding bounded equation importer | Not installed |
| Pandoc / texmath | Broad document / math conversion | Native tooling and GPL licensing; unsuitable initial browser dependency | Not installed |
| LibreOffice | Independent actual editor / validation | Existing external application; substantial process, not shipped or required | Used only for external verification |
| fflate 0.8.3 | Local ZIP/DEFLATE | MIT; no Office conversion semantics | Added as the only new runtime dependency |

Chosen approach: small explicit OMML ↔ existing MathML tree mapping, existing MathLive SSR LaTeX export, existing saxes namespace parser and fflate. This gives deterministic errors for unsupported notation and one shared canonical validation boundary. No third-party converter source was copied. The tradeoff is intentionally limited Office coverage and a requirement for ongoing fixture-based tests.

## Evidence boundaries

Synthetic fixtures exercise 12 equations independently authored from the exporter. Native LibreOffice saved output supplies a separate producer. Independent Python ZIP/XML inspection confirms actual `m:oMath`, `m:f`, scripts, radicals, operators and matrix markup. LibreOffice 25.2.3.2 loaded a MathBridge export as an embedded Formula, changed its formula from 1/2 to 3/4, saved and reopened it as editable. A PDF/image captures that application's rendering.

**Microsoft Word was unavailable. Word file opening, rendering, editability and clipboard behavior remain NOT YET VERIFIED.** No synthetic or LibreOffice observation substitutes for Word evidence. See the manual procedure in [CLIPBOARD_INTEROPERABILITY.md](CLIPBOARD_INTEROPERABILITY.md).
