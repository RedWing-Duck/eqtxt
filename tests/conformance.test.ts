import { test } from "node:test";
import assert from "node:assert/strict";
import {
  eqtxtAdapter,
  chatgptTextAdapter,
  runConformance,
  fidelity,
  type Adapter,
} from "../src/sdk";
import { testEnvelopeAdapter } from "../examples/test-envelope-adapter";
import { sdkFixture } from "./sdk-fixtures";
for (const adapter of [eqtxtAdapter, chatgptTextAdapter, testEnvelopeAdapter])
  test(`${adapter.id}: public adapter conformance`, () => {
    const result = runConformance(adapter, {
      document: sdkFixture(),
      roundTrip: "exact",
      invalidImports: {
        "eqtxt-json": ["{", '{"format":"mathbridge","version":99}'],
        "example-envelope": ["{"],
      },
    });
    assert.equal(result.passed, true, JSON.stringify(result, null, 2));
    if (adapter === chatgptTextAdapter)
      assert.ok(
        result.checks.some(
          (c) => c.name === "import conversions" && c.status === "skipped",
        ),
      );
  });
test("conformance runner catches invalid outcomes and uncaught adapter exceptions", () => {
  for (const method of [
    () => {
      throw Error("bad adapter");
    },
    () => ({
      ok: true,
      value: "bad",
      report: { fidelity: fidelity("preserved"), warnings: ["unstructured"] },
    }),
  ]) {
    const adapter = {
      ...chatgptTextAdapter,
      export: method,
    } as unknown as Adapter;
    assert.equal(
      runConformance(adapter, { document: sdkFixture() }).passed,
      false,
    );
  }
});
test("import-only adapter conformance uses caller samples and skips export conversions", () => {
  const document = sdkFixture();
  const adapter: Adapter = {
    ...eqtxtAdapter,
    id: "test-importer",
    export: undefined,
    capabilities: [
      { direction: "import", input: "eqtxt-json", output: "session" },
    ],
  };
  const result = runConformance(adapter, {
    document,
    importSamples: { "eqtxt-json": JSON.stringify(document) },
  });
  assert.equal(result.passed, true, JSON.stringify(result));
  assert.ok(
    result.checks.some(
      (c) => c.name === "export conversions" && c.status === "skipped",
    ),
  );
});
test("conformance returns actionable failures for invalid declarations and fixtures", () => {
  for (const adapter of [
    { ...chatgptTextAdapter, capabilities: [] },
    { ...chatgptTextAdapter, version: "bad" },
  ]) {
    const result = runConformance(adapter, { document: sdkFixture() });
    assert.equal(result.passed, false);
    assert.equal(result.checks[0].name, "registration");
    assert.ok(result.checks[0].detail);
  }
  assert.equal(
    runConformance(eqtxtAdapter, { document: { version: 99 } as any }).passed,
    false,
  );
});
