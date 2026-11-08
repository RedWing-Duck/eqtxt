import { evidencePath } from "./evidence.mjs";
// System Firefox ESR via standard WebDriver BiDi; no clipboard mocks or security-pref changes.
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import { execFileSync } from "node:child_process";
const ws = new WebSocket("ws://127.0.0.1:9224/session");
await new Promise((resolve, reject) => {
  ws.onopen = resolve;
  ws.onerror = reject;
});
let serial = 0;
const pending = new Map();
ws.onmessage = (event) => {
  const m = JSON.parse(event.data);
  if (m.id) {
    const p = pending.get(m.id);
    if (p) {
      pending.delete(m.id);
      clearTimeout(p.timer);
      m.type === "error"
        ? p.reject(Error(JSON.stringify(m)))
        : p.resolve(m.result);
    }
  }
};
const call = (method, params = {}) =>
  new Promise((resolve, reject) => {
    const id = ++serial;
    const timer = setTimeout(() => {
      pending.delete(id);
      reject(Error(`Timed out: ${method}`));
    }, 15000);
    pending.set(id, { resolve, reject, timer });
    ws.send(JSON.stringify({ id, method, params }));
  });
async function evaluate(context, expression) {
  const r = await call("script.evaluate", {
    expression,
    target: { context },
    awaitPromise: true,
  });
  if (r.type === "exception") throw Error(JSON.stringify(r.exceptionDetails));
  return r.result.value;
}
const wait = async (context, expression) => {
  for (let i = 0; i < 50; i++) {
    if (await evaluate(context, expression)) return;
    await new Promise((r) => setTimeout(r, 100));
  }
  throw Error("Condition failed: " + expression);
};
async function click(context, selector) {
  await call("browsingContext.activate", { context });
  const [x, y] = JSON.parse(
    await evaluate(
      context,
      `JSON.stringify((()=>{const e=document.querySelector(${JSON.stringify(selector)});e.scrollIntoView({block:'center'});const r=e.getBoundingClientRect();return [Math.round(r.x+r.width/2),Math.round(r.y+r.height/2)]})())`,
    ),
  );
  await call("input.performActions", {
    context,
    actions: [
      {
        type: "pointer",
        id: "mouse",
        parameters: { pointerType: "mouse" },
        actions: [
          { type: "pointerMove", x, y },
          { type: "pointerDown", button: 0 },
          { type: "pointerUp", button: 0 },
        ],
      },
    ],
  });
}
async function button(context, label) {
  await evaluate(
    context,
    `document.querySelectorAll('button').forEach(b=>{if(b.textContent===${JSON.stringify(label)})b.dataset.firefoxTarget='yes'})`,
  );
  await click(context, "button[data-firefox-target=yes]");
  await evaluate(
    context,
    "document.querySelectorAll('[data-firefox-target]').forEach(e=>e.removeAttribute('data-firefox-target'))",
  );
}
async function keys(context, values) {
  await call("input.performActions", {
    context,
    actions: [{ type: "key", id: "keyboard", actions: values }],
  });
}
const down = (value) => ({ type: "keyDown", value }),
  up = (value) => ({ type: "keyUp", value });
const evidence = {
  transport:
    "actual system Firefox ESR / BiDi trusted gestures / X11 clipboard",
  checks: [],
};
try {
  const session = await call("session.new", { capabilities: {} });
  evidence.capabilities = session.capabilities;
  const a = (await call("browsingContext.create", { type: "tab" })).context;
  const b = (await call("browsingContext.create", { type: "tab" })).context;
  for (const c of [a, b]) {
    await call("browsingContext.navigate", {
      context: c,
      url: "http://127.0.0.1:5173",
      wait: "complete",
    });
    await wait(
      c,
      "!!document.querySelector('textarea[aria-label=\"Message prose\"]')",
    );
  }
  evidence.apis = JSON.parse(
    await evaluate(
      a,
      "JSON.stringify({read:typeof navigator.clipboard?.read,write:typeof navigator.clipboard?.write,custom:typeof ClipboardItem.supports==='function'&&ClipboardItem.supports('web application/vnd.mathbridge.eqtxt+json')})",
    ),
  );
  await evaluate(
    a,
    `(()=>{const t=document.querySelector('textarea[aria-label="Message prose"]');t.value='Before ';t.dispatchEvent(new Event('input',{bubbles:true}))})()`,
  );
  await button(a, "Insert equation");
  await evaluate(
    a,
    `(()=>{const ts=document.querySelectorAll('section[aria-label="Chat A"] textarea[aria-label="Message prose"]');const t=ts[ts.length-1];t.value=' after';t.dispatchEvent(new Event('input',{bubbles:true}))})()`,
  );
  await button(a, "Send in Chat A");
  await button(a, "Select message");
  await button(a, "Copy structured");
  await wait(
    a,
    "document.querySelector('p[role=status]').textContent.includes('Copied structured')",
  );
  evidence.osText = execFileSync(
    "xclip",
    ["-selection", "clipboard", "-out", "-target", "text/plain"],
    { encoding: "utf8", timeout: 5000 },
  );
  assert.equal(evidence.osText, String.raw`Before \(\frac{1}{2}\) after`);
  evidence.copyReport = JSON.parse(
    await evaluate(
      a,
      "document.querySelector('[aria-label=\"Clipboard inspector\"]').textContent",
    ),
  );
  await call("browsingContext.close", { context: a });
  // First exercise the real API button. A native browser prompt may require the keyboard fallback.
  await button(b, "Paste structured");
  let pasted = false;
  for (let i = 0; i < 15; i++) {
    if (await evaluate(b, "document.querySelectorAll('article').length===1")) {
      pasted = true;
      break;
    }
    await new Promise((r) => setTimeout(r, 100));
  }
  evidence.asyncRead = pasted
    ? "succeeded after same-origin write"
    : "prompt or denied; used trusted keyboard fallback";
  if (!pasted) {
    await click(b, 'textarea[aria-label="Clipboard keyboard fallback"]');
    await keys(b, [down("\uE009"), down("v"), up("v"), up("\uE009")]);
  }
  await wait(b, "document.querySelectorAll('article').length===1");
  assert.equal(
    await evaluate(b, "document.querySelectorAll('article .run').length"),
    3,
  );
  await button(b, "Inspect equation");
  assert.equal(
    await evaluate(
      b,
      "document.querySelector('[aria-label=\"Exact stored LaTeX source\"]').value",
    ),
    String.raw`\frac{1}{2}`,
  );
  evidence.pasteReport = JSON.parse(
    await evaluate(
      b,
      "document.querySelector('[aria-label=\"Clipboard inspector\"]').textContent",
    ),
  );
  assert.equal(evidence.pasteReport.nativeStructureRecovered, true);
  await evaluate(b, "document.querySelector('article math-field').focus()");
  await wait(b, "document.activeElement.tagName==='MATH-FIELD'");
  await keys(b, [
    down("\uE009"),
    down("a"),
    up("a"),
    up("\uE009"),
    down("3"),
    up("3"),
    down("/"),
    up("/"),
    down("4"),
    up("4"),
  ]);
  await button(b, "Inspect equation");
  assert.equal(
    await evaluate(
      b,
      "document.querySelector('[aria-label=\"Exact stored LaTeX source\"]').value",
    ),
    String.raw`\frac34`,
  );
  evidence.checks.push(
    "native mixed-message round trip; source tab closed",
    "X11 text/plain verified with xclip",
    "3 ordered runs recovered",
    "exact initial source recovered",
    "real keyboard MathLive edit recovered as \\frac34",
  );
  const shot = await call("browsingContext.captureScreenshot", {
    context: b,
    origin: "document",
  });
  await fs.writeFile(
    evidencePath("firefox.png"),
    Buffer.from(shot.data, "base64"),
  );
  evidence.verdict = "VERIFIED";
  await fs.writeFile(
    evidencePath("firefox.json"),
    JSON.stringify(evidence, null, 2),
  );
  console.log(JSON.stringify(evidence, null, 2));
} catch (error) {
  evidence.verdict = "FAILED";
  evidence.error = String(error);
  await fs.writeFile(
    evidencePath("firefox.json"),
    JSON.stringify(evidence, null, 2),
  );
  throw error;
} finally {
  try {
    await call("session.end");
  } catch {}
  ws.close();
}
