# MathBridge TypeScript SDK v1

Public entry: `src/sdk/index.ts`. It exposes canonical types/factories, typed validation, adapter types, results, fidelity types, `AdapterRegistry`, `createDefaultRegistry()`, built-in adapters and `runConformance()`. It imports no chat UI, MathLive, DOM, navigator or clipboard module. Runtime requirements: Node 24 (tested), or an environment with ES2022, TextEncoder, structuredClone and crypto.randomUUID. Browser UI requirements remain separate.

## Run the examples

```
npm run typecheck
npm run example:sdk
npm run build:sdk
npm run test:sdk-bundle
npm run test:conformance
```

`examples/consumer.ts` constructs and validates a mixed document, registers the test-only example adapter, discovers its capabilities, exports, inspects its report, imports, and verifies exact canonical data preservation. It runs in Node with no browser DOM. `examples/bundled-consumer.mjs` imports the built SDK through the package's public self-reference, `mathbridge-local-lab/sdk`.

`npm run build:sdk` emits an independent ES module at `dist-sdk/mathbridge-sdk.js`. The public package subpath points TypeScript at the source entry and JavaScript at this bundle. No package is published; the project remains private. Its build guard checks the module graph and rejects chat/editor/clipboard/MathLive dependencies; `dist-sdk/sdk-modules.json` records the graph. A separate SDK typecheck excludes DOM libraries. Only `@types/node` was added, as a development dependency.

## Basic consumer

```ts
import {emptySession, validateSession, createDefaultRegistry} from './src/sdk';

const checked = validateSession(emptySession());
if (!checked.ok) {
  console.error(checked.errors); // code, path, actionable message
} else {
  const adapters = createDefaultRegistry();
  const exported = adapters.export('eqtxt-json', 'session', 'eqtxt-json', checked.value);
  if (exported.ok) {
    console.log(exported.report.fidelity);
    const imported = adapters.import('eqtxt-json', 'eqtxt-json', exported.value);
    if (!imported.ok) console.error(imported.errors);
  }
}
```

Canonical helpers: `emptySession()`, `message()`, `textRun()`, `mathRun(source)`, `id()`, and `transfer(message)`. Transfer deep clones and rekeys; it is not a transport. `validateSession`, `parseSession` and `validateContent` return typed validation results and detached data. See SCHEMA_V1.md for field semantics and bounds.

## Adapter declarations

```ts
interface AdapterDescriptor {
  contractVersion: 1;
  id: string;
  version: string; // semantic version of implementation, independent of schema version
  status: 'stable' | 'experimental' | 'example';
  capabilities: readonly {direction: 'import' | 'export'; input: string; output: string}[];
  mimeTypes: readonly string[];
  fileExtensions: readonly string[];
  limitations: readonly string[];
  supportedConstructs?: readonly string[]; // optional additive discovery metadata
}
interface Adapter extends AdapterDescriptor {
  import?(source: unknown, capability: Capability): Outcome<Session>;
  export?(content: unknown, capability: Capability): Outcome<string>;
}
```

Input/output representation names are explicit identifiers. Imports consume encoded text and produce a session. Exports accept the declared canonical kind (`session`, `message` or `math`) and produce encoded text. This v1 SDK supports text representations; binary transports and new production formats are outside Phase 2. Handlers receive a capability selected from their declaration; use the registry for public calls rather than passing arbitrary capabilities directly.

An importer must reject invalid input with a typed failure. An exporter must validate its declared canonical kind. Handlers must not throw on ordinary invalid data; the conformance runner checks them directly as well as through the registry. Registration supports import-only, export-only and bidirectional implementations. MIME/extension lists may be empty when irrelevant. A status does not replace a working implementation: every declared direction must have its handler.

## Outcomes and fidelity

```ts
type Outcome<T> =
  | {ok: true; value: T; report: ConversionReport}
  | {ok: false; errors: Issue[]; report: ConversionReport};
interface Issue {code: string; path: string; message: string}
interface ConversionReport {fidelity: FidelityReport; warnings: Issue[]}
```

`success(value, report)`, `failure(code, message, path?)`, `fromErrors(errors)` and `fidelity(status)` are public helpers. All five fidelity fields are required: `textualContent`, `mathematicalStructure`, `originalSource`, `visualFidelity`, `editability`. Status vocabulary: `preserved`, `partial`, `unsupported`, `not-applicable`. Warnings and errors have stable machine-readable codes plus paths/messages. Failures include no usable converted payload. The registry contains exceptions and malformed outcomes as typed `ADAPTER_EXCEPTION` / `ADAPTER_CONTRACT` failures.

Native `.eqtxt` preserves canonical text, math structure, source strings, IDs, modes, metadata and alternate representations. Native data conversion has no rendering step, so visual fidelity is `not-applicable`; empty documents also use not-applicable mathematical dimensions. Text export retains readable prose and literal current LaTeX but loses identities, metadata and alternates: structure/source provenance is partial and external mathematical editability unsupported. It never claims an untested application supports native mathematics. No report proves mathematical equivalence.

Clipboard reports reuse the same FidelityReport/Preservation definitions. Browser-specific transport reporting (available types, selected representation, native recovery, string warnings) remains in the clipboard layer. Its visual fidelity remains partial because layout can differ. This avoids changing Phase 1 payloads or browser security behavior.

## Registry operations

- `new AdapterRegistry()` creates an empty explicit registry. `createDefaultRegistry()` registers only eqtxt-json and chatgpt-text.
- `register(adapter)` returns a typed descriptor outcome; duplicates, incompatible contract versions, invalid versions/IDs, inconsistent/duplicate capabilities and missing handlers are rejected.
- `get(id)` returns a typed descriptor outcome; `list()` returns copied descriptors for discovery; `size` counts implementations. Caller mutations of descriptors cannot change registered capabilities.
- `select({direction, input, output, adapterId?})` finds a supported conversion. Unknown/unsupported conversions fail. Multiple matching adapters fail with `AMBIGUOUS_ADAPTER`; callers choose explicitly.
- `convert(request, unknown)` executes a selected operation, validates canonical input/output, enforces bounds and checks the returned outcome/report.
- `import(id, representation, source)` and `export(id, canonicalKind, representation, content)` are typed convenience operations over convert.

Registry inputs/outputs are detached. Registration is static and auditable; there is no downloader, plugin loader, marketplace or evaluation of imported code. A developer adds a trusted module and a registration line. Implementations remain trusted application code; the registry is not a security sandbox against a malicious adapter.

## Extending independently

See `examples/test-envelope-adapter.ts`: it imports only the public SDK, implements `Adapter`, delegates native validation/conversion to eqtxt-json, adds an example-only envelope, and registers using `registry.register(testEnvelopeAdapter)`. The production registry, canonical model, renderer and composer need no modification. This is a test representation, not a Phase 3 product adapter. Conformance runs against it through the public API.

The old `src/adapters/index.ts` exports compatibility facades for Phase 0/1 consumers (`.value`, string warnings, coarse fidelity, throwing errors). They delegate conversion to the SDK and do not duplicate validators or encoders. New code should use the typed SDK contract.


## Optional production format registry (Phase 3)

The default registry remains lightweight and compatible. For the four additional codecs:

```ts
import { mathRun } from '../src/sdk';
import { createFormatRegistry } from '../src/formats';
const registry = createFormatRegistry(); // six explicit production registrations
const exported = registry.export('mathml', 'math', 'mathml', mathRun(String.raw`\frac{1}{2}`));
if (exported.ok) {
  const recovered = registry.import('mathml', 'mathml', exported.value);
  console.log(recovered.report);
}
```

`registerFormatAdapters(existingRegistry)` adds the four modules and returns a typed registration result (duplicate registration fails). Registration is sequential, so a failure may leave earlier registrations installed; use a fresh registry when atomic setup is needed. Each descriptor advertises supportedConstructs, MIME/extension, limitations and direction. MathML/MathJSON export `math` only; HTML/Markdown export `session`, `message` or `math`; all four import to a validated session. No editor or DOM is required. `examples/formats-consumer.ts` executes all four routes independently.

The optional formats entry statically imports its libraries, including Compute Engine. Do not import it from code that needs the minimal core. The webpage uses `src/formats/presentation.ts` for three presentation codecs and dynamically imports `mathjson.ts` on first semantic conversion; it never initializes MathLive's Compute Engine. The public core bundle remains free of all format dependencies. For a custom registry, import an adapter module and call `registry.register(adapter)`; no renderer/composer changes are needed. Dependency versions, input limits and fidelity policies are documented per format. No binary transport or dynamic plugin loading was added.

## Optional binary documents and recognition (Stage 3.9)

The text `Adapter` contract and schema v1 remain unchanged. The public SDK additionally exports `BinaryAdapter`, `importBinary` and `exportBinary`. A binary adapter uses the same descriptor, `Outcome` and five-dimensional fidelity report, with `Uint8Array` payloads. Import validates the resulting session; export validates and detaches canonical content. Errors are structured and thrown converter failures are caught. This is explicit trusted module registration, not dynamic plugin execution.

`src/documents/index.ts` exposes the optional `docxAdapter` and static `documentAdapters` list. OMML uses the normal text contract. Importing the core SDK does not initialize document converters, DOM, MathLive or clipboard. `src/recognition/index.ts` is an optional recognition entry point with `recognize(Source)` and `createRecognitionRegistry()`; it can execute in Node without a DOM. The latter contains existing format adapters plus explicit LaTeX and OMML; MathJSON is loaded on demand. Binary documents remain separate from string representations instead of encoding ZIP bytes as text.

See `examples/office-consumer.ts`, `tests/office-conformance.test.ts`, `tests/documents.test.ts` and [DOCX_IMPORT_EXPORT.md](DOCX_IMPORT_EXPORT.md). Text adapters use the existing conformance runner; binary import/export, typed outcomes, validation, limits and round trips are exercised by document tests. Native `.eqtxt` and existing clipboard payloads retain their previous serialized format.
