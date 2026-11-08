import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { resolveDistFile, startLiveServer } from "../server/live-server";

const payload = JSON.parse(
  readFileSync(new URL("../runtime/live-payload.json", import.meta.url), "utf8"),
);

function fixture() {
  const dist = mkdtempSync(join(tmpdir(), "mathbridge-live-"));
  writeFileSync(join(dist, "index.html"), "<!doctype html><div id=\"app\"></div>");
  writeFileSync(join(dist, "asset.js"), "console.log(1)");
  return dist;
}

test("dist paths stay inside the runtime directory", () => {
  const dist = fixture();
  assert.equal(resolveDistFile(dist, "/asset.js"), join(dist, "asset.js"));
  for (const sample of ["/%2e%2e/%2e%2e/etc/passwd", "/../package.json", "/../../etc/passwd"]) {
    const resolved = resolveDistFile(dist, sample);
    assert.ok(
      resolved === undefined ||
        (resolved.startsWith(`${dist}/`) && !resolved.includes("/../")),
    );
  }
});

test("loopback runtime serves the page and does not call xAI without a key", async () => {
  const dist = fixture();
  let called = false;
  const live = await startLiveServer({
    dist,
    port: 0,
    env: {},
    fetchImpl: async () => {
      called = true;
      throw Error("provider must not be called");
    },
  });
  try {
    const status = await fetch(`${live.url}/api/chat`);
    assert.equal(status.status, 200);
    const body = await status.json();
    assert.equal(body.configured, false);
    assert.equal(body.live, false);
    assert.equal(body.provider, "xai");
    assert.equal(body.model, "grok-4.7");
    assert.equal(body.endpoint, "https://api.x.ai/v1/responses");
    assert.equal(body.keyEnvironmentVariable, "XAI_API_KEY");
    assert.equal(JSON.stringify(body).includes("sk-"), false);
    const page = await fetch(`${live.url}/chat`);
    assert.equal(page.status, 200);
    assert.match(await page.text(), /id="app"/);
    const asset = await fetch(`${live.url}/asset.js`);
    assert.equal(await asset.text(), "console.log(1)");
    const missing = await fetch(`${live.url}/%2e%2e/%2e%2e/etc/passwd`);
    assert.equal(missing.status, 404);
    const exchange = await fetch(`${live.url}/api/chat`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(payload),
    });
    assert.equal(exchange.status, 503);
    const denied = await exchange.json();
    assert.equal(denied.ok, false);
    assert.equal(denied.live, false);
    assert.equal(denied.code, "missing_api_key");
    assert.equal("message" in denied && typeof denied.message === "string", true);
    assert.equal(called, false);
    const malformed = await fetch(`${live.url}/api/chat`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: "{",
    });
    assert.equal(malformed.status, 400);
    assert.equal((await malformed.json()).code, "invalid_request");
  } finally {
    await live.close();
  }
});
