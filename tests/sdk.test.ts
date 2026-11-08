import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import {
  AdapterRegistry,
  createDefaultRegistry,
  emptySession,
  message,
  mathRun,
  validateSession,
  parseSession,
  validateContent,
  fidelity,
  type Adapter,
} from "../src/sdk";
import { sdkFixture } from "./sdk-fixtures";
import { testEnvelopeAdapter } from "../examples/test-envelope-adapter";

test("native exact round trip retains IDs, order, metadata, modes and opaque alternates", () => {
  const s = sdkFixture();
  const run = s.chats.A[0].blocks[0].runs[1];
  assert.equal(run.kind, "math");
  if (run.kind === "math")
    run.alternates = [
      {
        format: "future-example",
        source: "opaque source",
        metadata: { origin: "test" },
      },
    ];
  const r = createDefaultRegistry();
  const encoded = r.export("eqtxt-json", "session", "eqtxt-json", s);
  assert.ok(encoded.ok);
  const decoded = r.import("eqtxt-json", "eqtxt-json", encoded.value);
  assert.ok(decoded.ok);
  assert.deepEqual(decoded.value, s);
  assert.equal(encoded.report.fidelity.originalSource, "preserved");
});
test("Phase 0/1 files and captured custom/HTML native payloads remain valid", (t) => {
  const required = [
    "docs/verified-session.eqtxt",
    "docs/evidence/phase1/regression-session.eqtxt",
    "docs/evidence/phase1/real-clipboard.json",
  ];
  const missing = required.filter((path) => !existsSync(path));
  if (missing.length) {
    t.skip(
      `prior evidence files were not in the import snapshot and were not fabricated: ${missing.join(", ")}`,
    );
    return;
  }
  const registry = createDefaultRegistry();
  for (const path of [
    "docs/verified-session.eqtxt",
    "docs/evidence/phase1/regression-session.eqtxt",
  ]) {
    const original = JSON.parse(readFileSync(path, "utf8"));
    const imported = registry.import(
      "eqtxt-json",
      "eqtxt-json",
      JSON.stringify(original),
    );
    assert.ok(imported.ok);
    assert.deepEqual(imported.value, original);
  }
  const evidence = JSON.parse(
    readFileSync("docs/evidence/phase1/real-clipboard.json", "utf8"),
  );
  const encoded = /data-mathbridge-session="([\s\S]*?)"/.exec(
    evidence.osHtml,
  )![1];
  const native = encoded
    .replaceAll("&quot;", '"')
    .replaceAll("&lt;", "<")
    .replaceAll("&gt;", ">")
    .replaceAll("&amp;", "&");
  assert.ok(parseSession(native).ok);
});
test("minimal documents/fragments validate without source normalization", () => {
  assert.ok(validateSession(emptySession()).ok);
  const m = message();
  assert.ok(validateContent(m, "message").ok);
  const run = mathRun(String.raw`\frac{1}{ 2 }`);
  const checked = validateContent(run, "math");
  assert.ok(checked.ok);
  assert.deepEqual(checked.value, run);
  assert.equal(validateContent(m.blocks[0].runs[0], "math").ok, false);
});
test("typed validation gives paths for structural, identity and metadata failures", () => {
  const s = sdkFixture();
  const invalids = [
    null,
    { ...s, version: 2 },
    { ...s, chats: { A: [{ id: "x", blocks: [] }], B: [] } },
  ];
  const duplicate = structuredClone(s);
  duplicate.chats.A.push(duplicate.chats.A[0]);
  invalids.push(duplicate);
  for (const patch of [
    { kind: "image" },
    { mode: "block" },
    { metadata: { edited: "no" } },
    { source: 5 },
    { alternates: [{ format: "x", source: { code: "unsafe" } }] },
  ]) {
    const v = sdkFixture();
    Object.assign(v.chats.A[0].blocks[0].runs[1], patch);
    invalids.push(v);
  }
  for (const input of invalids) {
    const r = validateSession(input);
    assert.equal(r.ok, false);
    if (!r.ok) {
      assert.ok(r.errors[0].code);
      assert.ok(r.errors[0].path.startsWith("$"));
      assert.ok(r.errors[0].message);
    }
  }
  assert.equal(parseSession("{").ok, false);
});
test("executable objects, accessors, unsafe keys, cycles and oversized data fail without executing", () => {
  let called = false;
  const getter = emptySession();
  Object.defineProperty(getter, "extension", {
    enumerable: true,
    get() {
      called = true;
      return "bad";
    },
  });
  const cyclic: any = emptySession();
  cyclic.extension = cyclic;
  const oversized: any = emptySession();
  oversized.extension = "x".repeat(100001);
  for (const v of [
    getter,
    cyclic,
    oversized,
    { ...emptySession(), extension: () => {} },
    JSON.parse(
      '{"format":"mathbridge","version":1,"chats":{"A":[],"B":[]},"__proto__":{}}',
    ),
  ])
    assert.equal(validateSession(v).ok, false);
  assert.equal(called, false);
  assert.equal(parseSession(" ".repeat(5_000_001)).ok, false);
  // Markup-like prose is inert data, not executed or silently rewritten.
  const v = emptySession();
  v.chats.A = [message()];
  (v.chats.A[0].blocks[0].runs[0] as any).text =
    "<script>literal prose</script>";
  assert.ok(validateSession(v).ok);
});
test("registry rejects duplicates/incompatible capabilities and isolates discovered metadata", () => {
  const r = createDefaultRegistry();
  assert.equal(r.register(testEnvelopeAdapter).ok, true);
  assert.equal(r.register(testEnvelopeAdapter).ok, false);
  assert.equal(
    r.register({
      ...testEnvelopeAdapter,
      contractVersion: 2,
    } as unknown as Adapter).ok,
    false,
  );
  assert.equal(
    r.register({ ...testEnvelopeAdapter, id: "bad", import: undefined }).ok,
    false,
  );
  const found = r.get("eqtxt-json");
  assert.ok(found.ok);
  (found.value.capabilities as any[]).length = 0;
  assert.ok(r.export("eqtxt-json", "session", "eqtxt-json", emptySession()).ok);
  assert.equal(r.import("chatgpt-text", "chatgpt-text", "text").ok, false);
  assert.equal(r.get("missing").ok, false);
  const copy = { ...testEnvelopeAdapter, id: "second-example" };
  assert.ok(r.register(copy).ok);
  assert.equal(
    r.select({
      direction: "export",
      input: "session",
      output: "example-envelope",
    }).ok,
    false,
  );
});
test("registry contains thrown implementations and invalid success/error reports", () => {
  for (const fn of [
    () => {
      throw Error("oops");
    },
    () => ({ ok: true, value: "x", report: {} }),
    () => ({
      ok: false,
      errors: [],
      report: { fidelity: fidelity("unsupported"), warnings: [] },
    }),
  ]) {
    const r = new AdapterRegistry();
    assert.ok(r.register({ ...testEnvelopeAdapter, export: fn } as Adapter).ok);
    const result = r.export(
      "example-envelope",
      "session",
      "example-envelope",
      emptySession(),
    );
    assert.equal(result.ok, false);
  }
});
test("text export reports partial structure/source and unsupported external editability", () => {
  const r = createDefaultRegistry().export(
    "chatgpt-text",
    "session",
    "chatgpt-text",
    sdkFixture(),
  );
  assert.ok(r.ok);
  assert.equal(r.report.fidelity.editability, "unsupported");
  assert.equal(r.report.fidelity.originalSource, "partial");
  assert.equal(r.report.warnings[0].code, "TEXT_FALLBACK");
  assert.ok(r.value.includes(String.raw`\[\int_0^1 x^2\,dx\]`));
});
test("independent SDK consumer executes in Node with no browser DOM", () => {
  const result = execFileSync(
    process.execPath,
    ["--import", "tsx", "examples/consumer.ts"],
    { encoding: "utf8", timeout: 15000 },
  );
  const evidence = JSON.parse(result);
  assert.equal(evidence.result, "VERIFIED");
  assert.equal(evidence.browserDOM, false);
  assert.equal(evidence.exactRoundTrip, true);
});
test("schema accepts the existing 10000-run boundary and rejects overflow without mutation", () => {
  const s = emptySession();
  const m = message();
  m.blocks[0].runs = Array.from({ length: 10000 }, () => mathRun("x"));
  s.chats.A = [m];
  assert.ok(validateSession(s).ok);
  m.blocks[0].runs.push(mathRun("x"));
  const result = validateSession(s);
  assert.equal(result.ok, false);
  if (!result.ok) assert.equal(result.errors[0].code, "LIMIT");
  assert.equal(m.blocks[0].runs.length, 10001);
});
test("empty sessions use not-applicable math fidelity and invalid semantic versions are rejected", () => {
  const r = createDefaultRegistry().export(
    "eqtxt-json",
    "session",
    "eqtxt-json",
    emptySession(),
  );
  assert.ok(r.ok);
  assert.equal(r.report.fidelity.originalSource, "not-applicable");
  for (const version of ["1.0", "01.0.0", "1.0.0-..", "1.0.0-01"])
    assert.equal(
      new AdapterRegistry().register({ ...testEnvelopeAdapter, version }).ok,
      false,
    );
});
