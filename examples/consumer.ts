import {
  emptySession,
  message,
  mathRun,
  textRun,
  validateSession,
  createDefaultRegistry,
  type Outcome,
} from "../src/sdk";
import { testEnvelopeAdapter } from "./test-envelope-adapter";
function value<T>(r: Outcome<T>): T {
  if (!r.ok) throw Error(JSON.stringify(r.errors));
  return r.value;
}
const session = emptySession();
const m = message();
m.blocks[0].runs = [
  { ...textRun(), text: "Before " },
  mathRun(String.raw`\frac{1}{1+\frac{x}{2}}`),
  { ...textRun(), text: " after" },
];
session.chats.A = [m];
const checked = validateSession(session);
if (!checked.ok) throw Error(JSON.stringify(checked.errors));
const registry = createDefaultRegistry();
value(registry.register(testEnvelopeAdapter));
const selected = value(
  registry.select({
    direction: "export",
    input: "session",
    output: "example-envelope",
  }),
);
const encoded = registry.export(
  selected.id,
  "session",
  "example-envelope",
  checked.value,
);
if (!encoded.ok) throw Error(JSON.stringify(encoded.errors));
if (encoded.report.fidelity.originalSource !== "preserved")
  throw Error("Unexpected source fidelity.");
const decoded = value(
  registry.import(selected.id, "example-envelope", encoded.value),
);
if (JSON.stringify(decoded) !== JSON.stringify(session))
  throw Error("Round trip changed the canonical data.");
if ("document" in globalThis || "window" in globalThis)
  throw Error("Consumer must run outside a browser.");
console.log(
  JSON.stringify(
    {
      result: "VERIFIED",
      browserDOM: false,
      adapters: registry.list().map((a) => a.id),
      capabilities: selected.capabilities,
      report: encoded.report,
      exactRoundTrip: true,
    },
    null,
    2,
  ),
);
