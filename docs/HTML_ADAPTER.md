# HTML adapter

ID `html`, v1.0.0, MIME text/html, extension .html. Export accepts session/message/math; import returns a validated session. Exported documents are standalone UTF-8 HTML with readable paragraphs/spans and native Presentation MathML. They do not require CDN scripts or remote assets. MathLive SSR conversion is used, not images or screenshot coordinates.

## Native carrier

A single `div` with `data-mathbridge-document="1"` carries attribute-escaped version 1 JSON in `data-mathbridge-session`. Visible p/span/MathML content accompanies it. A metadata-aware MathBridge import recovers exact native IDs, ordered blocks/runs, text, current/original source, modes, metadata and alternates. Output text/attributes are explicitly escaped. The old Phase 1 `data-mathbridge-clipboard="1"` carrier is also recognized.

Visible markup is checked before native metadata is accepted; metadata also passes the canonical validator and math source subset checks. Invalid or unsupported version metadata fails closed. Metadata is authoritative canonical data, not a proof that visible markup is mathematically equivalent. Other applications may strip the carrier; external editing is not guaranteed.

## Foreign subset

Ordinary p/div/span and simple b/strong/i/em prose, headings, lists and code/pre blocks are reduced to ordered canonical paragraph/text runs. br becomes a newline. Native MathML math subtrees are imported through the MathML adapter boundary. A documented `span data-mathbridge-latex="..." data-mode="inline|display"` can carry exact supported notation without MathML. Without recoverable math, ordinary text stays prose; the importer does not guess mathematics from arbitrary page text.

Foreign styles/identities/chat metadata are lost and reported. Source is generated from foreign MathML where no annotation exists; the imported original is retained as an alternate. Existing native metadata has exact recovery; arbitrary web pages do not.

## Security

Parse5 creates an inert, non-browser tree. Incoming markup is **never mounted into the live DOM**. An element/attribute allowlist rejects scripts, SVG, embedded frames, images, resource-loading constructs, event handlers, styles, href/src/srcdoc/action/background/http-equiv and foreign attribute namespaces. MathML has its separate strict subset. Unsupported elements/attributes return actionable errors rather than being silently promoted to editable equations. Browser preview uses validated canonical text nodes and read-only MathLive fields, never imported HTML.

Limits: 1 MB encoded input/output; at most 10000 markup markers/tree nodes and depth 32; mathematical and canonical limits also apply. External declarations are rejected. Parsers perform no network fetch. Code/pre text is literal; no code runs. Generated HTML is constructed only from controlled tags plus escaped values, separately from import parsing/sanitization.

Evidence includes native exact-session round trips, foreign mixed-order imports, unsafe markup/metadata failures, a Format Lab browser round trip that edits only the recovered copy, and request interception proving unsafe resource references cause no external request.
