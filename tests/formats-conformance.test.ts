import { test } from "node:test";
import assert from "node:assert/strict";
import { runConformance } from "../src/sdk";
import { formatAdapters } from "../src/formats";
import { formatFixture as fixture } from "./format-fixtures";
for (const adapter of formatAdapters)
  test(`${adapter.id}: public SDK conformance and independent registration`, () => {
    const samples: Record<string, string> = {
      mathml:
        '<math xmlns="http://www.w3.org/1998/Math/MathML"><mfrac><mn>1</mn><mn>2</mn></mfrac></math>',
      mathjson: '["Divide",1,2]',
    };
    const result = runConformance(adapter, {
      document: fixture(),
      importSamples: samples,
      roundTrip: adapter.id === "html" ? "exact" : "validate-only",
      invalidImports: {
        mathml: ["<math>", "<!DOCTYPE math><math/>"],
        mathjson: ["{", '["Execute","x"]'],
        html: ["<script>alert(1)</script>"],
      },
    });
    assert.equal(result.passed, true, JSON.stringify(result, null, 2));
  });
