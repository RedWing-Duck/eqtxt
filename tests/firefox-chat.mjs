import { evidencePath } from "./evidence.mjs";
// System Firefox ESR via standard WebDriver BiDi; no clipboard mocks or security-pref changes.
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import { execFileSync } from "node:child_process";
const ws = new WebSocket(`ws://127.0.0.1:${process.env.MATHBRIDGE_BIDI_PORT || "9224"}/session`);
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
  transport: "actual Firefox ESR headed / trusted BiDi actions / X11 xclip",
  checks: [],
};
const type = (c, s) =>
  keys(
    c,
    Array.from(s).flatMap((ch) => [down(ch), up(ch)]),
  );
const press = (c, key) => keys(c, [down(key), up(key)]);
const chord = (c, key) =>
  keys(c, [down("\uE009"), down(key), up(key), up("\uE009")]);
const json = async (c, expression) =>
  JSON.parse(await evaluate(c, `JSON.stringify(${expression})`));
const xclip = (type) =>
  execFileSync("xclip", ["-selection", "clipboard", "-out", "-target", type], {
    encoding: "utf8",
    timeout: 5000,
    maxBuffer: 2000000,
  });
const values = (m) =>
  m.blocks.flatMap((b) =>
    b.runs.map((r) => (r.kind === "math" ? r.source : r.text)),
  );
async function shot(c, file) {
  const r = await call("browsingContext.captureScreenshot", {
    context: c,
    origin: "viewport",
  });
  await fs.writeFile(evidencePath(file), Buffer.from(r.data, "base64"));
}
try {
  const session = await call("session.new", { capabilities: {} });
  evidence.capabilities = session.capabilities;
  const c = (await call("browsingContext.create", { type: "tab" })).context;
  await call("browsingContext.navigate", {
    context: c,
    url: "http://127.0.0.1:5173/chat",
    wait: "none",
  });
  await wait(c, "!!document.querySelector('#composer')");
  await call("browsingContext.setViewport", {
    context: c,
    viewport: { width: 1100, height: 850 },
    devicePixelRatio: 1,
  });
  await shot(c, "firefox-chat-empty.png");
  await click(c, "#composer");
  await type(c, "Consider the function ");
  await button(c, "＋ Insert equation");
  await press(c, "\uE00C");
  assert.equal(await evaluate(c, "document.activeElement.id"), "composer");
  await type(c, " and compare it with ");
  await evaluate(
    c,
    "document.querySelector('[aria-label=\"Equation structure\"]').value='x^2+y^2'",
  );
  await button(c, "＋ Insert equation");
  await shot(c, "firefox-chat-composed.png");
  await button(c, "Send ↑");
  await wait(c, "document.querySelectorAll('article').length===1");
  const original = await json(c, "document.querySelector('article').document");
  const expected = [
    "Consider the function ",
    String.raw`\frac{1}{2}`,
    " and compare it with ",
    "x^2+y^2",
  ];
  assert.deepEqual(values(original), expected);
  assert.equal(
    await evaluate(c, "document.querySelectorAll('article math-field').length"),
    0,
  );
  assert.equal(
    await evaluate(
      c,
      "document.querySelectorAll('article .sent-equation').length",
    ),
    2,
  );
  assert.equal(await evaluate(c, "document.activeElement.id"), "composer");
  await button(c, "Copy");
  await wait(
    c,
    "document.querySelector('[role=status]').textContent.includes('Message copied')",
  );
  evidence.osText = xclip("text/plain");
  assert.equal(
    evidence.osText,
    String.raw`Consider the function \(\frac{1}{2}\) and compare it with \(x^2+y^2\)`,
  );
  evidence.osHtmlHasNative = xclip("text/html").includes(
    "data-mathbridge-session",
  );
  assert.equal(evidence.osHtmlHasNative, true);
  await click(c, "#composer");
  await chord(c, "v");
  await wait(c, "document.querySelectorAll('#composer math-field').length===2");
  const restored = await json(
    c,
    "document.querySelector('#composer').document",
  );
  assert.deepEqual(values(restored), expected);
  assert.notEqual(restored.id, original.id);
  assert.notEqual(restored.blocks[0].runs[1].id, original.blocks[0].runs[1].id);
  assert.deepEqual(
    restored.blocks[0].runs[1].metadata,
    original.blocks[0].runs[1].metadata,
  );
  evidence.clipboardReport = await json(
    c,
    "document.querySelector('#composer').clipboardReport",
  );
  assert.equal(evidence.clipboardReport.nativeStructureRecovered, true);
  await shot(c, "firefox-chat-recovered.png");
  await click(c, "#composer math-field");
  await chord(c, "a");
  await chord(c, "c");
  await wait(c, "document.querySelector('[role=status]').textContent==='Copied selected equation.'");
  evidence.composerEquationCopy = xclip("text/plain");
  assert.equal(evidence.composerEquationCopy, String.raw`\(\frac{1}{2}\)`);
  await type(c, "3/4");
  await button(c, "Send ↑");
  await wait(c, "document.querySelectorAll('article').length===2");
  const sent = await json(
    c,
    "Array.from(document.querySelectorAll('article')).map(a=>a.document)",
  );
  assert.deepEqual(sent[0], original);
  assert.equal(sent[1].blocks[0].runs[1].source, String.raw`\frac34`);
  assert.equal(
    sent[1].blocks[0].runs[1].metadata.originalSource,
    String.raw`\frac{1}{2}`,
  );
  assert.equal(sent[1].blocks[0].runs[1].metadata.edited, true);
  assert.equal(sent[1].blocks[0].runs[3].source, "x^2+y^2");
  evidence.original = original;
  evidence.modified = sent[1];
  await wait(c, "!window.mathVirtualKeyboard.visible");
  evidence.layout = await json(
    c,
    "({scrollY, headerTop:document.querySelector('header').getBoundingClientRect().top, composerBottom:document.querySelector('footer').getBoundingClientRect().bottom, viewportHeight:innerHeight})",
  );
  assert.ok(evidence.layout.headerTop >= 0);
  assert.ok(evidence.layout.composerBottom <= evidence.layout.viewportHeight);
  await shot(c, "firefox-chat-desktop.png");
  // Native text-only selection is copied by the browser, without MathBridge's rich copy override.
  await evaluate(
    c,
    `(()=>{const t=document.querySelector('.message-body p').firstChild;const r=document.createRange();r.setStart(t,0);r.setEnd(t,8);const s=getSelection();s.removeAllRanges();s.addRange(r)})()`,
  );
  await chord(c, "c");
  evidence.selectionText = xclip("text/plain");
  assert.equal(evidence.selectionText, "Consider");
  await click(c, "#composer");
  await chord(c, "v");
  await wait(
    c,
    "document.querySelector('#composer').document.blocks[0].runs[0].text==='Consider'",
  );
  assert.equal(
    await evaluate(
      c,
      "document.querySelectorAll('#composer math-field').length",
    ),
    0,
  );
  // Whole rendered equation selection uses the real copy event and preserves a math object.
  await evaluate(
    c,
    `(()=>{const n=document.querySelector('.sent-equation');const r=document.createRange();r.selectNode(n);const s=getSelection();s.removeAllRanges();s.addRange(r)})()`,
  );
  await chord(c, "c");
  assert.equal(xclip("text/plain"), String.raw`\(\frac{1}{2}\)`);
  await click(c, "#composer");
  await chord(c, "a");
  await chord(c, "v");
  await wait(c, "document.querySelectorAll('#composer math-field').length===1");
  assert.equal(
    (await json(c, "document.querySelector('#composer').document")).blocks
      .flatMap((b) => b.runs)
      .filter((r) => r.kind === "math")[0].source,
    String.raw`\frac{1}{2}`,
  );
  await call("browsingContext.setViewport", {
    context: c,
    viewport: { width: 390, height: 844 },
    devicePixelRatio: 1,
  });
  assert.equal(
    await evaluate(c, "document.documentElement.scrollWidth<=innerWidth"),
    true,
  );
  await shot(c, "firefox-chat-mobile.png");
  evidence.checks.push(
    "trusted typing + visual fraction/power templates",
    "sent history contains static markup and zero math-fields",
    "actual message Copy → X11 HTML/plain → trusted Ctrl+V",
    "two editable mathematical objects, exact source/metadata and four ordered runs",
    "keyboard fraction edit and independent resend",
    "native prose selection remains prose",
    "whole equation selection preserves structured copy",
    "390px viewport without horizontal overflow",
  );
  evidence.verdict = "VERIFIED";
} catch (error) {
  evidence.verdict = "FAILED";
  evidence.error = String(error);
  throw error;
} finally {
  await fs.writeFile(
    evidencePath("firefox-chat.json"),
    JSON.stringify(evidence, null, 2),
  );
  console.log(JSON.stringify(evidence, null, 2));
  try {
    await call("session.end");
  } catch {}
  ws.close();
}
