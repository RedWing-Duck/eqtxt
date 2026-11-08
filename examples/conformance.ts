import { eqtxtAdapter, chatgptTextAdapter, runConformance } from "../src/sdk";
import { testEnvelopeAdapter } from "./test-envelope-adapter";
import { sdkFixture } from "../tests/sdk-fixtures";
const results = [eqtxtAdapter, chatgptTextAdapter, testEnvelopeAdapter].map(
  (adapter) =>
    runConformance(adapter, {
      document: sdkFixture(),
      roundTrip: "exact",
      invalidImports: {
        "eqtxt-json": ["{", '{"format":"mathbridge","version":2}'],
        "example-envelope": ["wrong prefix"],
      },
    }),
);
console.log(JSON.stringify(results, null, 2));
if (results.some((result) => !result.passed))
  throw Error("Adapter conformance failed.");
