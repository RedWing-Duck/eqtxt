# Adapter conformance runner

```
npm run test:conformance
npx tsx examples/conformance.ts
```

The first command runs ten automated tests: the two existing adapters, the independent example, a deliberately broken-adapter negative test, an import-only adapter test, and invalid-declaration/fixture handling. Four additional tests exercise the production MathML, MathJSON, HTML and Markdown adapters through the same public runner. These are also included in `npm test`; do not add both counts as unique tests. The second command emits each adapter's detailed check list as JSON.

`runConformance(adapter, fixture)` is exported by the public SDK and uses no Node or DOM modules. It accepts an Adapter plus:

```ts
{
  document: Session,
  importSamples?: Record<string, string>,
  invalidImports?: Record<string, unknown[]>,
  roundTrip?: 'exact' | 'validate-only'
}
```

A fixture should contain session/message/math content sufficient for all declared fragment exporters. Missing required samples fail with an actionable check detail. Import-only implementations provide samples keyed by input representation. Format-specific invalid samples are caller-supplied; universal null import and invalid-object export cases are always tested. The default round-trip property is canonical validity; exact deep data preservation is opt-in for native/lossless representations. Exactness compares source data, not mathematical equivalence, and preserves array ordering while ignoring object key ordering.

Universal checks cover registration, duplicate identity, valid semantic implementation version, contract compatibility, capability discovery, unsupported conversion errors, successful outcome/report shape, and structured invalid-input failures. Direct handler calls make adapters that throw or return malformed reports fail conformance even though the registry safely contains those failures at runtime.

Capability-dependent checks execute each declared exporter with its canonical kind and each declared importer with a supplied or matching exported sample. Bidirectional matching session representations additionally undergo round-trip checks. Unsupported directions are checked for an explicit registry failure, then successful-operation tests for that direction are marked skipped. An export-only text adapter is not required to implement import. A skip is not evidence that an undeclared conversion works.

Results: `{adapterId, passed, checks: [{name, status, detail?}]}`. Status is passed/failed/skipped. Any failed check makes `passed` false. Conformance is a bounded smoke contract test against supplied cases, not a proof that an adapter handles every document or makes correct semantic/fidelity claims. Authors should add format-specific fixtures and negative cases.

The shared corpus covers the four exact required expressions, Greek symbols, superscripts/subscripts, mixed prose, multiple math runs and inline/display modes. Unit tests separately cover empty/minimal documents, exact IDs/metadata/modes/alternates, typed validation failures, unsafe non-JSON objects, byte limits, the original 10000-run boundary, historical `.eqtxt` files and captured Phase 1 clipboard data. The example adapter uses the public interface and is excluded from production registration.

`npm run typecheck` checks the app, DOM-free SDK/examples and unit/conformance tests. `npm run build:sdk` also verifies its bundle dependency graph; `npm run example:sdk` and `npm run test:sdk-bundle` execute source and bundled consumers outside the browser.

Run `PLAYWRIGHT_BROWSERS_PATH=.browsers npm run smoke` for the unchanged behavioral Phase 0/1 browser scenarios, including actual headed X11 clipboard tests. Optional `MATHBRIDGE_EVIDENCE_DIR=docs/evidence/phase3` selects a phase-specific artifact directory; the safe default is ignored `test-results/evidence`. Test artifact routing now preserves historical evidence. The Firefox ESR BiDi scenario accepts the same environment variable. Clipboard mocks remain limited to permission/API failure paths and the old ChatGPT-copy feedback checks, not transport verification.


Phase 3 adds format-specific corpus routes, security/unsupported-input tests and `examples/formats-consumer.ts`. Exact source is asserted only for annotated MathML, native-carrier HTML and supported Markdown mathematical strings; semantic MathJSON uses validity and documented representation checks. The generated 32-case compatibility evidence is `docs/evidence/phase3/format-matrix.json`. Passing conformance is not a proof of semantic equivalence or browser compatibility. See PHASE_3_REPORT.md for the final browser results and startup limitation.
