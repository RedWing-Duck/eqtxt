import { evidencePath } from "./evidence.mjs";
import { test, expect, type Page } from "@playwright/test";
import { execFileSync } from "node:child_process";
import fs from "node:fs/promises";
// Headed X11 browser: xclip independently verifies the OS selection, not a mock.
test.use({
  headless: false,
  permissions: ["clipboard-read", "clipboard-write"],
});
const status = (p: Page) => p.locator("p[role=status]");
const report = async (p: Page) =>
  JSON.parse(await p.getByLabel("Clipboard inspector").innerText());
async function seed(p: Page, data: Record<string, string>) {
  await p.bringToFront();
  await p.evaluate(async (data) => {
    await navigator.clipboard.write([
      new ClipboardItem(
        Object.fromEntries(
          Object.entries(data).map(([type, text]) => [
            type,
            new Blob([text], { type }),
          ]),
        ),
      ),
    ]);
  }, data);
}
async function selectFraction(p: Page) {
  const a = p.getByRole("region", { name: "Chat A", exact: true });
  await a.getByLabel("Message prose").fill("The error is ");
  await a.getByRole("button", { name: "Insert equation" }).click();
  await a.getByLabel("Message prose").last().fill(" at this parameter.");
  await a.getByRole("button", { name: "Send in Chat A" }).click();
  await a
    .locator("article")
    .getByRole("button", { name: "Select message" })
    .click();
}
async function paste(p: Page) {
  await p.bringToFront();
  await p
    .getByRole("button", { name: "Paste structured", exact: true })
    .click();
  await expect(status(p)).toContainText("Clipboard message pasted");
}
const xclip = (type: string) =>
  execFileSync("xclip", ["-selection", "clipboard", "-out", "-target", type], {
    encoding: "utf8",
    timeout: 5000,
    maxBuffer: 2_000_000,
  });

test("actual X11 clipboard native round trip between independent contexts, then MathLive edit", async ({
  browser,
}) => {
  const ca = await browser.newContext({
    permissions: ["clipboard-read", "clipboard-write"],
  });
  const cb = await browser.newContext({
    permissions: ["clipboard-read", "clipboard-write"],
  });
  const a = await ca.newPage();
  const b = await cb.newPage();
  await a.goto("/");
  await b.goto("/");
  await expect(b.locator("article")).toHaveCount(0);
  await a.bringToFront();
  await selectFraction(a);
  await a.getByRole("button", { name: "Copy structured", exact: true }).click();
  await expect(status(a)).toContainText("Copied structured");
  const osHtml = xclip("text/html");
  const osText = xclip("text/plain");
  expect(osHtml).toContain("data-mathbridge-session");
  expect(osText).toBe(
    String.raw`The error is \(\frac{1}{2}\) at this parameter.`,
  );
  const copied = await report(a);
  await a.close();
  await ca.close();
  await paste(b);
  const card = b.locator("article");
  await expect(card.locator(".run")).toHaveCount(3);
  await expect(card.getByLabel("Message prose").first()).toHaveValue(
    "The error is ",
  );
  await expect(card.getByLabel("Message prose").last()).toHaveValue(
    " at this parameter.",
  );
  await card.getByRole("button", { name: "Inspect equation" }).click();
  await expect(b.getByLabel("Exact stored LaTeX source")).toHaveValue(
    String.raw`\frac{1}{2}`,
  );
  const recovered = await report(b);
  expect(recovered.nativeStructureRecovered).toBe(true);
  expect(recovered.fidelity.originalSource).toBe("preserved");
  await card.locator("math-field").evaluate((m: HTMLElement) => m.focus());
  await expect(card.locator("math-field")).toBeFocused();
  await b.keyboard.press("Control+a");
  await b.keyboard.type("3/4");
  await card.getByRole("button", { name: "Inspect equation" }).click();
  await expect(b.getByLabel("Exact stored LaTeX source")).toHaveValue(
    String.raw`\frac34`,
  );
  await fs.writeFile(
    evidencePath("real-clipboard.json"),
    JSON.stringify(
      {
        browser: browser.version(),
        transport:
          "headed Chromium / actual X11 CLIPBOARD; independent contexts; source closed before paste",
        osText,
        osHtml,
        copied,
        recovered,
      },
      null,
      2,
    ),
  );
  await b.screenshot({
    path: evidencePath("native-paste.png"),
    fullPage: true,
  });
  await cb.close();
});

test("actual HTML-only clipboard preserves exact corpus and metadata", async ({
  page,
}) => {
  await page.goto("/");
  const { corpus } = await import("./fixtures");
  const { message, mathRun, textRun } = await import("../src/model");
  const m = message();
  m.blocks[0].runs = [
    { ...textRun(), text: "Before " },
    ...corpus.map((s, i) => ({
      ...mathRun(s),
      mode: i % 2 ? ("display" as const) : ("inline" as const),
    })),
    { ...textRun(), text: " after" },
  ];
  const html = await page.evaluate(async (m) => {
    const { prepare } = await import("/src/clipboard/interop.ts");
    return prepare(m)["text/html"];
  }, m);
  await seed(page, { "text/html": html });
  expect(xclip("text/html")).toContain("data-mathbridge-clipboard");
  await paste(page);
  const r = await report(page);
  expect(r.selectedRepresentation).toBe("text/html");
  expect(r.nativeStructureRecovered).toBe(true);
  const card = page.locator("article");
  await expect(card.locator(".run")).toHaveCount(6);
  for (let i = 0; i < corpus.length; i++) {
    await card.getByRole("button", { name: "Inspect equation" }).nth(i).click();
    await expect(page.getByLabel("Exact stored LaTeX source")).toHaveValue(
      corpus[i],
    );
    expect(
      JSON.parse(await page.locator("pre").innerText()).metadata.originalSource,
    ).toBe(corpus[i]);
    await expect(card.getByLabel("Equation display mode").nth(i)).toHaveValue(
      i % 2 ? "display" : "inline",
    );
  }
});

test("actual plain-text clipboard fallback and keyboard paste event", async ({
  page,
}) => {
  await page.goto("/");
  const text = String.raw`Before \(\frac{1}{2}\) after \[x^2\]`;
  await seed(page, { "text/plain": text });
  expect(xclip("text/plain")).toBe(text);
  await page.getByLabel("Paste into chat").selectOption("B");
  await page.getByLabel("Clipboard keyboard fallback").focus();
  await page.keyboard.press("Control+v");
  await expect(status(page)).toContainText(
    "Clipboard message pasted into Chat B",
  );
  const r = await report(page);
  expect(r.selectedRepresentation).toBe("text/plain");
  expect(r.nativeStructureRecovered).toBe(false);
  expect(r.fidelity.originalSource).toBe("partial");
  await expect(page.locator("article .run")).toHaveCount(4);
});

test("actual unsafe HTML and malformed recognized payload fail without destroying history", async ({
  page,
}) => {
  await page.goto("/");
  await selectFraction(page);
  await seed(page, {
    "text/html": '<div onclick="window.__unsafe=true">unsafe</div>',
  });
  await paste(page);
  expect(await page.evaluate(() => (window as any).__unsafe)).toBeUndefined();
  expect((await report(page)).nativeStructureRecovered).toBe(false);
  await expect(page.locator("article")).toHaveCount(2);
  // The browser sanitizer removes the event handler before read(); parser rejection is separately tested below.
  const unsafe = await page.evaluate(async () => {
    const { recover } = await import("/src/clipboard/interop.ts");
    try {
      recover({
        "text/html": '<img src="https://invalid.invalid/x" onerror="alert(1)">',
      });
      return false;
    } catch {
      return true;
    }
  });
  expect(unsafe).toBe(true);
  for (const html of [
    '<div data-mathbridge-clipboard="1" data-mathbridge-session="{">bad</div>',
    '<div data-mathbridge-clipboard="99">future</div>',
  ]) {
    await seed(page, {
      "text/html": html,
      "text/plain": "must not silently downgrade",
    });
    await page
      .getByRole("button", { name: "Paste structured", exact: true })
      .click();
    await expect(status(page)).toContainText(/Unsafe|Malformed|Unsupported/);
    await expect(page.locator("article")).toHaveCount(2);
    expect((await report(page)).selectedRepresentation).toBe("none");
  }
});

test("mocked permission denial and API absence preserve history and offer keyboard fallback", async ({
  page,
}) => {
  await page.goto("/");
  await selectFraction(page);
  await page.evaluate(() =>
    Object.defineProperty(navigator, "clipboard", {
      value: {
        read: () =>
          Promise.reject(new DOMException("denied", "NotAllowedError")),
        write: () =>
          Promise.reject(new DOMException("denied", "NotAllowedError")),
      },
      configurable: true,
    }),
  );
  await page
    .getByRole("button", { name: "Copy structured", exact: true })
    .click();
  await expect(status(page)).toContainText("permission denied");
  await expect(page.getByLabel("Clipboard keyboard fallback")).toBeFocused();
  await page
    .getByRole("button", { name: "Paste structured", exact: true })
    .click();
  await expect(status(page)).toContainText("permission denied");
  await expect(page.locator("article")).toHaveCount(1);
  await page.evaluate(() =>
    Object.defineProperty(navigator, "clipboard", {
      value: undefined,
      configurable: true,
    }),
  );
  await page
    .getByRole("button", { name: "Paste structured", exact: true })
    .click();
  await expect(status(page)).toContainText("unavailable");
  await page.setViewportSize({ width: 390, height: 844 });
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
  await page.screenshot({
    path: evidencePath("mobile.png"),
    fullPage: true,
  });
});

test("actual keyboard copy carries a selected display equation and repeated paste assigns fresh IDs", async ({
  page,
  context,
}) => {
  await page.goto("/");
  await selectFraction(page);
  await page
    .locator("article")
    .getByLabel("Equation display mode")
    .selectOption("display");
  await page
    .locator("article")
    .getByRole("button", { name: "Inspect equation" })
    .click();
  await page
    .getByRole("button", { name: "Copy structured", exact: true })
    .click();
  await expect(status(page)).toContainText("Copied structured");
  // Replace clipboard contents, then prove Ctrl+C invokes the app copy-event path.
  await page.evaluate(() => navigator.clipboard.writeText("sentinel"));
  await page.getByLabel("Clipboard keyboard fallback").focus();
  await page.keyboard.press("Control+c");
  await expect(status(page)).toContainText("system copy event");
  expect(xclip("text/plain")).toBe(String.raw`\[\frac{1}{2}\]`);
  expect(xclip("text/html")).toContain("data-mathbridge-session");
  const target = await context.newPage();
  await target.goto("/");
  await paste(target);
  await paste(target);
  await expect(target.locator("article")).toHaveCount(2);
  await expect(target.locator("article .run")).toHaveCount(2);
  expect(
    await target.locator("article").first().getAttribute("data-message-id"),
  ).not.toBe(
    await target.locator("article").last().getAttribute("data-message-id"),
  );
  await expect(
    target.locator("article").first().getByLabel("Equation display mode"),
  ).toHaveValue("display");
  await target.close();
});

test("actual custom MIME rejects invalid metadata, schema, malformed and oversized payloads", async ({
  page,
}) => {
  await page.goto("/");
  await selectFraction(page);
  const custom = "web application/vnd.mathbridge.eqtxt+json";
  expect(await page.evaluate((t) => ClipboardItem.supports(t), custom)).toBe(
    true,
  );
  const { emptySession, message, mathRun } = await import("../src/model");
  const s = emptySession();
  const m = message();
  m.blocks[0].runs = [mathRun("x")];
  s.chats.A = [m];
  (m.blocks[0].runs[0] as any).metadata.edited = "invalid";
  for (const [value, error] of [
    ["{", "Malformed JSON"],
    [JSON.stringify({ ...s, version: 99 }), "Unsupported schema version"],
    [JSON.stringify(s), "Invalid math"],
    ["x".repeat(1_000_001), "exceeds 1 MB"],
  ]) {
    await page.bringToFront();
    await page.evaluate(
      async ({ custom, value }) => {
        await navigator.clipboard.write([
          new ClipboardItem({
            [custom]: new Blob([value], { type: custom.slice(4) }),
            "text/plain": new Blob(["must not downgrade"], {
              type: "text/plain",
            }),
          }),
        ]);
      },
      { custom, value },
    );
    await page
      .getByRole("button", { name: "Paste structured", exact: true })
      .click();
    await expect(status(page)).toContainText(error);
    await expect(page.locator("article")).toHaveCount(1);
  }
});
