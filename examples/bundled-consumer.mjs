import assert from "node:assert/strict";
import * as sdk from "mathbridge-local-lab/sdk";
const document = sdk.emptySession();
const registry = sdk.createDefaultRegistry();
const out = registry.export("eqtxt-json", "session", "eqtxt-json", document);
assert.equal(out.ok, true);
const input = registry.import("eqtxt-json", "eqtxt-json", out.value);
assert.equal(input.ok, true);
assert.deepEqual(input.value, document);
assert.equal("window" in globalThis, false);
console.log(
  "VERIFIED: bundled SDK imported in Node; exact minimal-session round trip; no browser DOM.",
);
