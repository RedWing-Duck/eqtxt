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
  transport:
    "Firefox ESR headed / trusted BiDi mouse and keyboard / actual X11 clipboard",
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
const json = async (c, e) =>
  JSON.parse(await evaluate(c, `JSON.stringify(${e})`));
const source = (c) =>
  evaluate(
    c,
    "document.querySelector('#composer').document.blocks[0].runs.find(r=>r.kind==='math').source",
  );
const xclip = (type) =>
  execFileSync("xclip", ["-selection", "clipboard", "-out", "-target", type], {
    encoding: "utf8",
    timeout: 5000,
    maxBuffer: 2000000,
  });
async function point(c, expression, button = 0) {
  await call("browsingContext.activate", { context: c });
  const [x, y] = await json(c, expression);
  await call("input.performActions", {
    context: c,
    actions: [
      {
        type: "pointer",
        id: "mouse",
        parameters: { pointerType: "mouse" },
        actions: [
          { type: "pointerMove", x: Math.round(x), y: Math.round(y) },
          { type: "pointerDown", button },
          { type: "pointerUp", button },
        ],
      },
    ],
  });
}
const numberPoint = (n) =>
  `(()=>{const e=Array.from(document.querySelector('math-field').shadowRoot.querySelectorAll('.ML__cmr')).find(e=>e.textContent===${JSON.stringify(n)});const r=e.getBoundingClientRect();return [r.x+r.width*.85,r.y+r.height/2]})()`;
async function menu(c, label) {
  await point(
    c,
    `(()=>{const e=window.menuQuery('[role^=menuitem]').find(e=>e.textContent.trim()===${JSON.stringify(label)});const r=e.getBoundingClientRect();return [r.x+r.width/2,r.y+r.height/2]})()`,
  );
  await wait(
    c,
    "!window.menuQuery('[role^=menuitem]').some(e=>e.getClientRects().length)",
  );
}
async function shot(c, file) {
  const r = await call("browsingContext.captureScreenshot", {
    context: c,
    origin: "viewport",
  });
  await fs.writeFile(evidencePath(file), Buffer.from(r.data, "base64"));
}
let c;
try {
  const session = await call("session.new", { capabilities: {} });
  evidence.capabilities = session.capabilities;
  c = (await call("browsingContext.create", { type: "tab" })).context;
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
  await click(c, "#composer");
  await type(c, "A fraction: ");
  await button(c, "＋ Insert equation");
  await wait(
    c,
    "document.querySelector('math-field').menuItems.some(i=>i.id==='mb-root')",
  );
  await evaluate(
    c,
    "window.menuQuery=(selector,root=document)=>[...root.querySelectorAll(selector),...Array.from(root.querySelectorAll('*')).filter(e=>e.shadowRoot).flatMap(e=>window.menuQuery(selector,e.shadowRoot))]",
  );
  evidence.controls = await json(
    c,
    `Array.from(document.querySelector('math-field').shadowRoot.querySelectorAll('[part=menu-toggle],[part=virtual-keyboard-toggle]')).map(e=>({part:e.getAttribute('part'),display:getComputedStyle(e).display}))`,
  );
  assert.equal(evidence.controls.length, 2);
  assert.ok(evidence.controls.every((e) => e.display === "none"));
  await shot(c, "after-controls-hidden.png");
  // Click the actual rendered numerator, then edit only its digit with trusted keyboard input.
  await point(c, numberPoint("1"));
  await press(c, "\uE003");
  await type(c, "3");
  assert.equal(await source(c), String.raw`\frac32`);
  await keys(c, [down("\uE008"), down("\uE012"), up("\uE012"), up("\uE008")]);
  const before = await json(
    c,
    "document.querySelector('math-field').selection",
  );
  await point(c, numberPoint("3"), 2);
  await wait(
    c,
    "window.menuQuery('[role^=menuitem]').some(e=>e.textContent.trim()==='Insert square root')",
  );
  assert.deepEqual(
    await json(c, "document.querySelector('math-field').selection"),
    before,
  );
  await shot(c, "native-context-menu.png");
  await menu(c, "Insert square root");
  evidence.afterInsert = await source(c);
  assert.ok(evidence.afterInsert.includes("\\sqrt"));
  assert.ok(evidence.afterInsert.includes("3"));
  assert.match(evidence.afterInsert, /(?:2|\{2\})$/);
  await point(c, numberPoint("3"));
  await press(c, "\uE003");
  await type(c, "5");
  evidence.edited = await source(c);
  assert.ok(evidence.edited.includes("5"));
  assert.ok(!evidence.edited.includes("3"));
  await keys(c, [down("\uE008"), down("\uE03A"), up("\uE03A"), up("\uE008")]);
  await wait(
    c,
    "window.menuQuery('[role^=menuitem]').some(e=>e.textContent.trim()==='Show math keyboard')",
  );
  await menu(c, "Show math keyboard");
  await wait(c, "window.mathVirtualKeyboard.visible");
  await shot(c, "virtual-keyboard-from-menu.png");
  await point(c, numberPoint("5"), 2);
  await menu(c, "Hide math keyboard");
  await wait(c, "!window.mathVirtualKeyboard.visible");
  await point(c, numberPoint("5"), 2);
  await menu(c, "Copy equation");
  await wait(
    c,
    "document.querySelector('[role=status]').textContent==='Equation copied.'",
  );
  assert.ok(xclip("text/html").includes("data-mathbridge-session"));
  assert.equal(
    xclip("text/plain"),
    String.raw`\(` + evidence.edited + String.raw`\)`,
  );
  await press(c, "\uE00C");
  await type(c, " stays structured.");
  // Record whether the browser contextmenu event is canceled over ordinary prose.
  await evaluate(
    c,
    "document.querySelector('#composer').addEventListener('contextmenu',e=>{window.proseContextCanceled=e.defaultPrevented},{once:true})",
  );
  await point(
    c,
    `(()=>{const e=Array.from(document.querySelectorAll('#composer [data-text-id]')).find(e=>e.textContent.includes('stays structured'));const r=e.getBoundingClientRect();return [r.x+15,r.y+r.height/2]})()`,
    2,
  );
  assert.equal(await evaluate(c, "window.proseContextCanceled"), false);
  assert.equal(
    await evaluate(
      c,
      "window.menuQuery('[role=menu]').some(e=>e.getBoundingClientRect().width>0)",
    ),
    false,
  );
  await press(c, "\uE00C");
  await button(c, "Send ↑");
  await wait(c, "document.querySelectorAll('article').length===1");
  const original = await json(c, "document.querySelector('article').document");
  assert.equal(
    await evaluate(c, "document.querySelectorAll('article math-field').length"),
    0,
  );
  await button(c, "Copy");
  await wait(
    c,
    "document.querySelector('[role=status]').textContent.includes('Message copied')",
  );
  evidence.osText = xclip("text/plain");
  assert.ok(xclip("text/html").includes("data-mathbridge-session"));
  await click(c, "#composer");
  await chord(c, "v");
  await wait(c, "document.querySelectorAll('#composer math-field').length===1");
  const restored = await json(
    c,
    "document.querySelector('#composer').document",
  );
  assert.deepEqual(
    restored.blocks[0].runs.map((r) => (r.kind === "math" ? r.source : r.text)),
    original.blocks[0].runs.map((r) => (r.kind === "math" ? r.source : r.text)),
  );
  const math = (r) =>
    r.blocks.flatMap((b) => b.runs).find((r) => r.kind === "math");
  assert.deepEqual(math(restored).metadata, math(original).metadata);
  assert.notEqual(math(restored).id, math(original).id);
  evidence.clipboardReport = await json(
    c,
    "document.querySelector('#composer').clipboardReport",
  );
  assert.equal(evidence.clipboardReport.nativeStructureRecovered, true);
  await shot(c, "recovered-editable-math.png");
  await point(c, numberPoint("5"));
  await press(c, "\uE003");
  await type(c, "7");
  evidence.furtherEdited = await source(c);
  assert.ok(evidence.furtherEdited.includes("7"));
  assert.deepEqual(
    await json(c, "document.querySelector('article').document"),
    original,
  );
  evidence.original = original;
  evidence.restored = restored;
  evidence.checks.push(
    "both persistent controls hidden",
    "actual left-click numerator edit",
    "native right-click menu with preserved selection",
    "root insertion and direct content edit",
    "Shift+F10 menu and virtual keyboard show/hide",
    "context Copy equation verified with xclip",
    "ordinary prose contextmenu uncanceled",
    "sent-message actual OS Copy / Ctrl+V restores editable math",
    "recovered numerator edit leaves sent snapshot unchanged",
  );
  evidence.verdict = "VERIFIED";
} catch (error) {
  evidence.verdict = "FAILED";
  evidence.error = String(error);
  if (c) {
    try {
      evidence.debug = await json(
        c,
        "({active:document.activeElement.tagName,status:document.querySelector('[role=status]')?.textContent,doc:document.querySelector('#composer')?.document,menus:window.menuQuery('[role^=menuitem]').map(e=>e.textContent)})",
      );
      await shot(c, "failure.png");
    } catch {}
  }
  throw error;
} finally {
  await fs.writeFile(
    evidencePath("firefox-context-menu.json"),
    JSON.stringify(evidence, null, 2),
  );
  console.log(JSON.stringify(evidence, null, 2));
  try {
    await call("session.end");
  } catch {}
  ws.close();
}
