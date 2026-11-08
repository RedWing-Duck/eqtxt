import { evidencePath } from "./evidence.mjs";
// System Firefox ESR via standard WebDriver BiDi; no clipboard mocks or security-pref changes.
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import { execFileSync } from "node:child_process";
const ws = new WebSocket(
  `ws://127.0.0.1:${process.env.MATHBRIDGE_BIDI_PORT || "9224"}/session`,
);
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
  transport: "actual Firefox ESR headed / trusted BiDi / X11 clipboard",
  checks: [],
  wordEditability: "NOT YET VERIFIED",
};
const type = (c, s) =>
  keys(
    c,
    Array.from(s).flatMap((ch) => [down(ch), up(ch)]),
  );
const chord = (c, key) =>
  keys(c, [down("\uE009"), down(key), up(key), up("\uE009")]);
const press = (c, key) => keys(c, [down(key), up(key)]);
const json = async (c, e) =>
  JSON.parse(await evaluate(c, `JSON.stringify(${e})`));
const clip = (type) =>
  execFileSync("xclip", ["-selection", "clipboard", "-out", "-target", type], {
    encoding: "utf8",
    timeout: 5000,
    maxBuffer: 2000000,
  });
async function open(path) {
  const c = (await call("browsingContext.create", { type: "tab" })).context;
  await call("browsingContext.navigate", {
    context: c,
    url: "http://127.0.0.1:5173" + path,
    wait: "none",
  });
  await wait(
    c,
    path === "/chat"
      ? "!!document.querySelector('#composer')"
      : "!!document.querySelector('[aria-label=\"Recognition report\"]')",
  );
  return c;
}
async function shot(c, file) {
  const s = await call("browsingContext.captureScreenshot", {
    context: c,
    origin: "document",
  });
  await fs.writeFile(evidencePath(file), Buffer.from(s.data, "base64"));
}
try {
  const session = await call("session.new", { capabilities: {} });
  evidence.capabilities = session.capabilities;
  if (process.env.MATHBRIDGE_EXTERNAL_CLIPBOARD === "1") {
    const external = await open("/interop");
    await click(external, '[aria-label="Keyboard paste"]');
    await chord(external, "v");
    await wait(
      external,
      "JSON.parse(document.querySelector('[aria-label=\"Recognition report\"]').textContent).detected==='image-only'",
    );
    evidence.libreOfficeBrowserPaste = await json(
      external,
      "JSON.parse(document.querySelector('[aria-label=\"Recognition report\"]').textContent)",
    );
    assert.equal(evidence.libreOfficeBrowserPaste.reconstructed, false);
    assert.ok(
      evidence.libreOfficeBrowserPaste.availableTypes.includes("image/png"),
    );
    await shot(external, "firefox-libreoffice-image-only.png");
    await fs.writeFile(
      evidencePath("office-clipboard-inspected.marker"),
      "Browser observed image only; no mathematical reconstruction claimed.",
    );
    await call("browsingContext.close", { context: external });
  }
  const a = await open("/chat");
  await click(a, "#composer");
  await type(a, "From chat ");
  await button(a, "＋ Insert equation");
  await press(a, "\uE00C");
  await type(a, " preserved.");
  await button(a, "Send ↑");
  const original = await json(a, "document.querySelector('article').document");
  await button(a, "Copy");
  await wait(
    a,
    "document.querySelector('p[role=status]').textContent.includes('Message copied')",
  );
  evidence.osText = clip("text/plain");
  assert.equal(
    evidence.osText,
    String.raw`From chat \(\frac{1}{2}\) preserved.`,
  );
  assert.ok(clip("text/html").includes("data-mathbridge-session"));
  const b = await open("/interop");
  await call("browsingContext.setViewport", {
    context: b,
    viewport: { width: 1100, height: 850 },
    devicePixelRatio: 1,
  });
  await button(b, "Paste / Inspect");
  let read = false;
  for (let i = 0; i < 15; i++) {
    if (
      await evaluate(
        b,
        "document.querySelector('.document-preview').document?.chats.A.length>0",
      )
    ) {
      read = true;
      break;
    }
    await new Promise((r) => setTimeout(r, 100));
  }
  if (!read) {
    await press(b, "\uE00C");
    await click(b, '[aria-label="Keyboard paste"]');
    await chord(b, "v");
  }
  await wait(
    b,
    "document.querySelectorAll('.document-preview math-field').length===1",
  );
  evidence.clipboardRead = read
    ? "async Clipboard API"
    : "trusted keyboard paste fallback";
  evidence.recognition = await json(
    b,
    "JSON.parse(document.querySelector('[aria-label=\"Recognition report\"]').textContent)",
  );
  assert.equal(evidence.recognition.detected, "mathbridge-native");
  assert.equal(evidence.recognition.equations, 1);
  const restored = await json(
    b,
    "document.querySelector('.document-preview').document",
  );
  assert.deepEqual(restored.chats.A[0].blocks[0].runs, original.blocks[0].runs);
  await button(b, "Use recovered document");
  // Trusted mouse click within the equation area, away from its optional keyboard/menu toggles.
  const xy = await json(
    b,
    "(()=>{const e=document.querySelector('.document-preview math-field');e.scrollIntoView({block:'center'});const r=e.getBoundingClientRect();return [Math.round(r.x+12),Math.round(r.y+12)]})()",
  );
  await call("input.performActions", {
    context: b,
    actions: [
      {
        type: "pointer",
        id: "mouse",
        parameters: { pointerType: "mouse" },
        actions: [
          { type: "pointerMove", x: xy[0], y: xy[1] },
          { type: "pointerDown", button: 0 },
          { type: "pointerUp", button: 0 },
        ],
      },
    ],
  });
  await chord(b, "a");
  await type(b, "3/4");
  await wait(
    b,
    "document.querySelector('[aria-label=\"Current LaTeX source\"]').value==='\\\\frac34'",
  );
  const current = await json(
    b,
    "document.querySelector('.document-preview').document",
  );
  assert.equal(
    current.chats.A[0].blocks[0].runs[1].source,
    String.raw`\frac34`,
  );
  assert.deepEqual(
    await json(a, "document.querySelector('article').document"),
    original,
  );
  await evaluate(
    b,
    "(()=>{const e=document.querySelector('[aria-label=\"Equation layout\"]');e.value='display';e.dispatchEvent(new Event('change'))})()",
  );
  const modeChanged = await json(
    b,
    "document.querySelector('.document-preview').document",
  );
  assert.equal(
    modeChanged.chats.A[0].blocks[0].runs[1].source,
    current.chats.A[0].blocks[0].runs[1].source,
  );
  await button(b, "Copy recovered document");
  await wait(
    b,
    "document.querySelector('p[role=status]').textContent.includes('Copied native document')",
  );
  evidence.returnOsText = clip("text/plain");
  assert.equal(
    evidence.returnOsText,
    String.raw`From chat \[\frac34\] preserved.`,
  );
  await call("browsingContext.activate", { context: a });
  await click(a, "#composer");
  await chord(a, "v");
  await wait(a, "document.querySelectorAll('#composer math-field').length===1");
  const back = await json(a, "document.querySelector('#composer').document");
  assert.equal(back.blocks[0].runs[1].source, String.raw`\frac34`);
  assert.equal(back.blocks[0].runs[1].mode, "display");
  assert.notEqual(back.blocks[0].runs[1].id, original.blocks[0].runs[1].id);
  await button(a, "Send ↑");
  assert.deepEqual(
    await json(a, "document.querySelector('article').document"),
    original,
  );
  await shot(b, "firefox-interop.png");
  await shot(a, "firefox-interop-chat-return.png");
  evidence.modified = current;
  evidence.returned = back;
  evidence.checks = [
    "actual Chat Copy / X11 / Interop Paste Inspect",
    "exact native source, metadata and ordered runs",
    "trusted MathLive keyboard edit in Interop",
    "mode-only change retains source",
    "actual Interop Copy / X11 / Chat Ctrl+V",
    "new editable object IDs and independent original history",
  ];
  evidence.verdict = "VERIFIED";
} catch (e) {
  evidence.verdict = "FAILED";
  evidence.error = String(e);
  throw e;
} finally {
  await fs.writeFile(
    evidencePath("firefox-interop.json"),
    JSON.stringify(evidence, null, 2),
  );
  console.log(JSON.stringify(evidence, null, 2));
  try {
    await call("session.end");
  } catch {}
  ws.close();
}
