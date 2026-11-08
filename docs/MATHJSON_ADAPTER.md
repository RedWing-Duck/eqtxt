# MathJSON adapter

ID `mathjson`, v1.0.0, MIME application/json, extension .mathjson. One mathematical run exports to a bare MathJSON expression. Import returns a validated one-run v1 session. It is not a native document envelope and cannot carry prose, chat partitions, run IDs, display mode or original source metadata.

Installed CortexJS Compute Engine **0.173.0** is used independently of MathLive 0.111.4. Supported public calls: `engine.parse(latex, {form: 'raw'}).json` and `engine.box(expression, {form: 'raw'}).latex`. The current installed types reject the older `canonical` option; raw form is used instead. No `evaluate()`, `simplify()`, `N()`, compilation, assignments or mathematical-equivalence check is called. The MathLive field's Compute Engine remains disabled. [CortexJS parsing/serialization documentation](https://mathlive.io/compute-engine/guides/latex-syntax/), [raw expressions](https://mathlive.io/compute-engine/guides/expressions/).

## Subset

Finite JSON numbers; supported identifier/Greek strings; limited `{num: "decimal-or-exponent"}` numeric literals; allowlisted function arrays with checked arities:

Add, Multiply, Subtract, Divide, Rational, Power, Negate, Equal, Sin, Cos, Tan, Log, Ln, Exp, Sqrt, Root, Abs, Integrate, Sum, Tuple, List, Matrix, E and Delimiter. E as an applied function supports the existing corpus's uninterpreted E(Pi) notation; no meaning is inferred. Matrix rows must be rectangular Lists, up to 20×20. Integral/sum ranges are variables or Tuple forms. Unknown/executable heads and arbitrary metadata objects are rejected. This is not support for every MathJSON function or every valid CortexJS expression.

The shared conservative LaTeX subset is documented in MATHML_ADAPTER.md. Export verifies both supported LaTeX and the resulting MathJSON tree. Import validates data before boxing, serializes to LaTeX and checks that notation against the supported MathLive subset. If the library emits unsupported/error structures or unrepresentable notation, conversion fails explicitly.

## Fidelity and provenance

MathJSON is semantic expression data; LaTeX is notation. Raw form reduces some canonicalization but does not guarantee identical notation or semantic equivalence. For example, the integral corpus returns `\int_{0}^{1}\!x^2\, \mathrm{d}x`, while a matrix gains spacing/newlines. These are observed serialization changes, not a proof of equivalence.

Reports mark original source and structure partial. MathJSON export marks visual fidelity unsupported because the payload carries no presentation; import appearance is partial. Named Greek identifiers such as `alpha` are tested. A literal Unicode MathJSON symbol that the library serializes as unsupported `\\text{...}` notation is rejected explicitly; Unicode Greek in supported LaTeX export is tested. On import, LaTeX is a new baseline with origin `import:mathjson:generated-latex`; the original JSON text is retained as a mathjson alternate. Editability is preserved only inside MathBridge. Export does not promise external mathematical editing. MathJSON carries no presentation mode; imports start inline. Matching source strings in some cases are accidental observations, not a general exact-source promise.

## Isolation and bounds

The optional formats entry (`src/formats/index.ts`) registers all six adapters for independent TypeScript consumers. The core SDK still imports no codecs or Compute Engine. The webpage opens a light presentation registry and dynamically imports `mathjson.ts` only on first MathJSON use. Thus ordinary composing and HTML/Markdown/MathML Lab work do not load the semantic engine. It is a substantial optional dependency; measured production chunk sizes are recorded in PHASE_3_REPORT.md.

Input/output 1 MB; expression depth at most 24 and 2000 nodes; symbols/numeric strings at most 100 characters; LaTeX at most 5000 characters with bounded nesting. Canonical validation applies after conversion, including original-alternate string bounds. JSON parsing never evaluates source, and no head can invoke JavaScript. Prototype-sensitive/unexpected objects fail instead of being merged into application state.
