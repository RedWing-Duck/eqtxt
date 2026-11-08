# Adapter contract v1

The authoritative contract is `Adapter` / `AdapterDescriptor` / `Outcome<T>` in `src/sdk/types.ts`, exported from `src/sdk/index.ts`. See ADAPTER_SDK.md for runnable usage and SCHEMA_V1.md for canonical data.

Every adapter declares a unique lowercase ID, semantic implementation version, `contractVersion: 1`, implementation status, capabilities (direction/input/output), MIME types, file extensions and known limitations. Each declared direction has an implementation. Imports return a validated v1 session; exports return encoded text. All outcomes carry structured fidelity and warnings; failures carry actionable structured errors. Invalid user data is reported, never silently repaired or normalized.

The five independent fidelity dimensions are textualContent, mathematicalStructure, originalSource, visualFidelity and editability. Each uses preserved/partial/unsupported/not-applicable. Source-string preservation is a data property, never mathematical equivalence. Native conversion does not render, so appearance is not-applicable. Text fallback is not guaranteed external mathematical editability.

The explicit registry registers/looks up/describes/selects/executes adapters. It rejects duplicate identity, incompatible declarations, unsupported directions and ambiguous choices. It validates canonical input/output and checks result shape. It contains thrown adapter exceptions as typed failures; adapters are still required to return typed failures for invalid data. Registration invokes trusted local implementation modules only; no imported payload activates code.

## Production adapters

| ID / version | Directions and representations | Fidelity/limits |
|---|---|---|
| eqtxt-json / 1.0.0 | import eqtxt-json→session; export session→eqtxt-json | Exact canonical data/source preservation; validates schema version 1; no appearance/equivalence claim |
| chatgpt-text / 1.0.0 | export session/message/math→chatgpt-text; MIME text/plain | Ordered prose plus inline `\(...\)` / display `\[...\]`; structured text-fallback warning, partial source provenance/structure and unsupported external math editability |

The production registry contains only these two. The example envelope adapter is registered independently in examples/tests. No new product format adapters were added.

## Browser clipboard boundary

Clipboard representation preparation/recovery remains separate from browser read/write and from the pure SDK. It delegates native JSON/text conversion and validation to the built-ins through the existing compatibility facades. Shared FidelityReport types replace duplicated dimension/status definitions. The wire envelope remains an ordinary v1 session with one message in chat A and empty B.

Optional custom `web application/vnd.mathbridge.eqtxt+json` remains feature-detected. HTML retains `data-mathbridge-clipboard="1"` with attribute-escaped v1 native JSON in `data-mathbridge-session` plus readable paragraph/span text. Selection priority remains custom native→HTML→plain text; malformed recognized rich data fails closed. HTML is parsed detached, checked, and never mounted. Plain text reconstructs explicit delimiters only. The 1 MB/100-block/1000-run limits, real clipboard APIs/events, user-gesture requirements, safe fallback, and detached/rekeyed insertion remain intact. Clipboard reports use partial visual fidelity because rendering contexts may differ.

## Adding an adapter

Implement the public interface in a separate module; declare capabilities and limitations; use the typed result and schema helpers; register it explicitly. Run `runConformance(adapter, fixture)` for declared operations, invalid inputs and capability-dependent round trips. Import-only implementations supply encoded samples; export-only adapters do not need importer tests. See CONFORMANCE.md and the executable examples. Editor/MathLive internals must never be dependencies of an adapter.


Phase 3 additive discovery metadata: `supportedConstructs?: readonly string[]` is copied/validated by registration. Four optional production codecs use the unchanged v1 conversion contract through `src/formats/index.ts`; the core SDK registry still contains only eqtxt-json and chatgpt-text. See ADAPTER_SDK.md and FORMAT_COMPATIBILITY.md for registration and tested fidelity. Native schema and clipboard payload versions remain unchanged.

## Optional binary documents and recognition (Stage 3.9)

The text `Adapter` contract and schema v1 remain unchanged. The public SDK additionally exports `BinaryAdapter`, `importBinary` and `exportBinary`. A binary adapter uses the same descriptor, `Outcome` and five-dimensional fidelity report, with `Uint8Array` payloads. Import validates the resulting session; export validates and detaches canonical content. Errors are structured and thrown converter failures are caught. This is explicit trusted module registration, not dynamic plugin execution.

`src/documents/index.ts` exposes the optional `docxAdapter` and static `documentAdapters` list. OMML uses the normal text contract. Importing the core SDK does not initialize document converters, DOM, MathLive or clipboard. `src/recognition/index.ts` is an optional recognition entry point with `recognize(Source)` and `createRecognitionRegistry()`; it can execute in Node without a DOM. The latter contains existing format adapters plus explicit LaTeX and OMML; MathJSON is loaded on demand. Binary documents remain separate from string representations instead of encoding ZIP bytes as text.

See `examples/office-consumer.ts`, `tests/office-conformance.test.ts`, `tests/documents.test.ts` and [DOCX_IMPORT_EXPORT.md](DOCX_IMPORT_EXPORT.md). Text adapters use the existing conformance runner; binary import/export, typed outcomes, validation, limits and round trips are exercised by document tests. Native `.eqtxt` and existing clipboard payloads retain their previous serialized format.
