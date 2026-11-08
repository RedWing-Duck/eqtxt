// Test-only representation: not registered in production and not a new product format.
import { eqtxtAdapter, failure, type Adapter } from "../src/sdk";
const prefix = "mathbridge-sdk-example:";
export const testEnvelopeAdapter: Adapter = {
  contractVersion: 1,
  id: "example-envelope",
  version: "1.0.0",
  status: "example",
  capabilities: [
    { direction: "export", input: "session", output: "example-envelope" },
    { direction: "import", input: "example-envelope", output: "session" },
  ],
  mimeTypes: [],
  fileExtensions: [],
  limitations: [
    "Conformance/example data only. Not a production interchange format.",
  ],
  export(content) {
    const r = eqtxtAdapter.export!(content, {
      direction: "export",
      input: "session",
      output: "eqtxt-json",
    });
    return r.ok ? { ...r, value: prefix + r.value } : r;
  },
  import(source) {
    if (typeof source !== "string" || !source.startsWith(prefix))
      return failure("EXAMPLE_PREFIX", "Expected the example envelope prefix.");
    return eqtxtAdapter.import!(source.slice(prefix.length), {
      direction: "import",
      input: "eqtxt-json",
      output: "session",
    });
  },
};
