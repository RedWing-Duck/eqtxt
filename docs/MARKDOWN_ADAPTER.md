# Markdown math dialect

ID `markdown`, v1.0.0, MIME text/markdown, extension .md. Session/message/math export and Markdown-text import are supported through the SDK. Markdown-it 15.0.3 supplies the block/inline tokenizer; this is not a single-regex parser. Custom math rules are inserted alongside its existing code/escape rules.

## Supported syntax

- Ordinary paragraphs and multiple math runs in order.
- Inline `$...$` or `\(...\)`.
- Display `$$...$$` or `\[...\]`, including multiline display bodies and blank lines in block display expressions.
- Inline dollar bodies have nonempty, non-whitespace edges. Unmatched delimiters remain literal prose; currency is not guaranteed mathematical reconstruction.
- Escaped delimiters remain prose. Code spans become code marks and fenced blocks become literal code blocks. Fence language tags are dropped. Indented code stays literal prose; math delimiters inside them are not equations.
- The editor retains headings, emphasis and bullet or numbered lists. Lists use two spaces per level and clamp at level 2. No full word-processing layout is promised. Image syntax is rejected, links do not become active URLs, raw HTML is literal text (HTML parsing disabled).

Import copies a recognized mathematical body verbatim, including its internal LaTeX spacing/newlines, into a new run. The body must satisfy the documented MathLive subset. Provenance says `import:markdown:verbatim-latex`; original native IDs/metadata are unavailable. `originalSource` is the imported notation baseline, with a markdown-latex alternate. Native data/code styling and paragraph grouping cannot be reconstructed exactly, so overall structure/textual fidelity is partial even where source is retained.

Export uses backslash math delimiters, escaping prose separately. Literal prose brackets are encoded as numeric entities rather than `\[`/`\]` to avoid accidentally creating display math; ampersands are escaped before entity encoding. Display runs may create their own paragraph blocks. Chat partitions, native IDs, metadata and alternates are not encoded. Current mathematical source is retained where representable, but original provenance is reported partial. Mathematical source containing a conflicting closing delimiter or CR is rejected; use .eqtxt for those exact-source cases. Imported CR/CRLF is rejected rather than silently normalized; LF is supported.

## Bounds and behavior

1 MB input/output; at most 4000 potential mathematical markers, 10000 lines/tokens, 1000 recovered paragraphs, parser nesting 32 and bounded mathematical nesting/source length. A linear input preflight and cached unmatched inline closers bound delimiter-heavy input. Canonical validation runs before any commit. Unsupported LaTeX fails rather than being stripped or reinterpreted as equivalent mathematics.

Tests cover all exact required sources, multiple inline equations, display modes/multiline bodies, escaped dollar/bracket delimiters, code spans/fences, literal prose escaping, empty documents, unsupported syntax and delimiter-heavy inputs. Matching raw source does not establish mathematical equivalence or external application editability.
