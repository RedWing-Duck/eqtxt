# Presentation MathML adapter

ID `mathml`, v1.0.0, MIME application/mathml+xml, extension .mml. Export accepts one math run; import accepts one `<math>` XML document and returns a validated v1 session. Mixed prose is handled by the HTML/Markdown adapters, not silently dropped by this adapter.

Export uses the installed MathLive 0.111.4 **DOM-free public `mathlive/ssr`** functions `validateLatex()` and `convertLatexToMathMl()`. No mathfield is initialized. A standards-based `<math xmlns="http://www.w3.org/1998/Math/MathML" display="inline|block">` wraps Presentation MathML with a `<semantics>` / `<annotation encoding="application/x-tex">` containing exact current LaTeX. Source text is XML-escaped, not normalized in the canonical model. External renderers may strip annotations; no external application editability guarantee is made. See the [MathLive static-formula API](https://mathlive.io/mathfield/guides/static/).

## Supported subset

Tokens mi/mn/mo; grouping math/mrow/semantics; fractions mfrac; scripts msub/msup/msubsup/munder/mover/munderover; matrices mtable/mtr/mtd (rectangular, at most 20×20); roots msqrt/mroot; limited mfenced/mstyle/mspace; LaTeX annotations. Integrals/summations use operator tokens and limit scripts. Parentheses, arithmetic/comparison operators and standard sin/cos/tan/log/ln/exp operators are supported.

Greek mapping: alpha, beta, gamma, delta, epsilon/varepsilon, theta, lambda, mu, pi, rho, sigma, phi/varphi, omega and capital Gamma, Delta, Theta, Lambda, Pi, Sigma, Phi, Omega. Unsupported glyphs/operators return an error. Only normal/italic mi variants are accepted; arbitrary styling is not interpreted as mathematical semantics.

LaTeX export uses an explicit command subset: frac/dfrac/tfrac, sqrt, int, sum, left/right, supported matrix environments, the named standard functions, operatorname/roman typography, arithmetic operators, infinity/partial, and the Greek mapping. MathLive validates syntax before conversion; unsupported commands/environments fail rather than disappear. The adapter also checks MathLive's output through the same supported MathML tree boundary.

## Import source policy

Saxes parses strict XML without DOM or resource loading. The presentation tree must be supported even when an annotation exists. A single supported LaTeX annotation is authoritative notation and is retained exactly; it is **not** proven equivalent to the visible MathML. Multiple annotations are rejected as ambiguous. Without an annotation, the supported tree is deterministically translated to new LaTeX. Original LaTeX was unavailable: provenance says `import:mathml:generated-latex`; `metadata.originalSource` is the generated notation baseline, and the exact imported XML is retained in `alternates` as mathml.

Inline/block MathML maps to inline/display. Generated LaTeX may add braces/spacing, and style/appearance can differ. Reports mark mathematical structure/appearance partial; original source is partial without an annotation. Import editability means inside EQtxt only. Content MathML (`apply`, `ci`, `cn`, etc.), arbitrary annotations, resources, links, unsupported attributes and custom layout are not implemented.

Limits: 1 MB input/output; XML at most 5000 elements/depth 32; converted LaTeX at most 5000 characters/brace depth 24; original alternate strings must also meet canonical 100000-code-unit limits. DTDs, entity declarations, processing instructions, CDATA, foreign namespaces, malformed XML and unsafe attributes fail safely. No external entity/resource is fetched.

Evidence: tests/formats.test.ts, tests/formats-conformance.test.ts and the generated `test-results/evidence/format-matrix.json`. Annotated corpus round trips compare exact source; foreign-tree tests assert generated provenance, editable runs and retained XML. No mathematical equivalence test is claimed.
