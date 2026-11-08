import { test, expect } from "@playwright/test";
import { evidencePath } from "./evidence.mjs";
test.use({ headless: true });
async function equation(page: import("@playwright/test").Page) {
  await page.goto("/chat");
  await page.getByRole("button", { name: "Insert equation" }).click();
  const mf = page.locator("#composer math-field");
  await expect(mf).toBeFocused();
  await expect
    .poll(() =>
      mf.evaluate((e: any) => e.menuItems.some((i: any) => i.id === "mb-root")),
    )
    .toBe(true);
  return mf;
}
test("supported shadow parts hide both controls; right-click keeps selection for native insertion", async ({
  page,
}) => {
  const mf = await equation(page);
  for (const part of ["menu-toggle", "virtual-keyboard-toggle"])
    expect(
      await mf.evaluate(
        (e, p) =>
          getComputedStyle(e.shadowRoot!.querySelector(`[part=${p}]`)!).display,
        part,
      ),
    ).toBe("none");
  await mf.evaluate((e: any) => e.select());
  const selection = await mf.evaluate((e: any) => e.selection);
  await mf.click({ button: "right" });
  await expect(
    page.getByRole("menuitem", { name: "Insert square root", exact: true }),
  ).toBeVisible();
  expect(await mf.evaluate((e: any) => e.selection)).toEqual(selection);
  for (const label of [
    "Insert fraction",
    "Insert exponent",
    "Insert subscript",
    "Show math keyboard",
    "Copy equation",
  ])
    await expect(
      page.getByRole("menuitem", { name: label, exact: true }),
    ).toBeVisible();
  await expect(
    page.getByRole("menuitem", { name: /insert matrix/i }),
  ).toBeVisible();
  await page.screenshot({ path: evidencePath("context-menu-chromium.png") });
  await page
    .getByRole("menuitem", { name: "Insert square root", exact: true })
    .click();
  await expect
    .poll(() => mf.evaluate((e: any) => e.value))
    .toContain(String.raw`\sqrt{\frac`);
});
test("Shift+F10 keeps the mathematical caret; ContextMenu key and keyboard toggle work", async ({
  page,
}) => {
  const mf = await equation(page);
  await mf.evaluate((e: any) => {
    e.value = "a+b";
    e.dispatchEvent(new InputEvent("input", { bubbles: true }));
    e.position = 1;
  });
  await page.keyboard.press("Shift+F10");
  await expect(
    page.getByRole("menuitem", { name: "Insert square root", exact: true }),
  ).toBeVisible();
  expect(await mf.evaluate((e: any) => e.position)).toBe(1);
  await page
    .getByRole("menuitem", { name: "Insert square root", exact: true })
    .click();
  await expect
    .poll(() => mf.evaluate((e: any) => e.value))
    .toContain(String.raw`a\sqrt`);
  await expect(mf).toBeFocused();
  await page.keyboard.type("7");
  const value = await mf.evaluate((e: any) => e.value);
  expect(value).toContain(String.raw`a\sqrt`);
  expect(value).toContain("7");
  expect(value).toMatch(/\+b$/);
  await page.keyboard.press("ContextMenu");
  await page
    .getByRole("menuitem", { name: "Show math keyboard", exact: true })
    .click();
  await expect
    .poll(() => page.evaluate(() => window.mathVirtualKeyboard.visible))
    .toBe(true);
  await mf.click({ button: "right" });
  await page
    .getByRole("menuitem", { name: "Hide math keyboard", exact: true })
    .click();
  await expect
    .poll(() => page.evaluate(() => window.mathVirtualKeyboard.visible))
    .toBe(false);
});
test("ordinary prose keeps its native uncanceled contextmenu", async ({
  page,
}) => {
  await page.goto("/chat");
  const input = page.locator("#composer");
  await input.click();
  await page.keyboard.type("Ordinary prose.");
  await input.evaluate((e) =>
    e.addEventListener(
      "contextmenu",
      (event) => {
        (window as any).prosePrevented = event.defaultPrevented;
      },
      { once: true },
    ),
  );
  await input.click({ button: "right" });
  expect(await page.evaluate(() => (window as any).prosePrevented)).toBe(false);
  await expect(
    page.getByRole("menuitem", { name: "Insert square root", exact: true }),
  ).toHaveCount(0);
});
test("touch has an accessible native-menu fallback when long press is unavailable", async ({
  browser,
}) => {
  const context = await browser.newContext({
    hasTouch: true,
    viewport: { width: 390, height: 844 },
  });
  const page = await context.newPage();
  try {
    const mf = await equation(page);
    const box = (await mf.boundingBox())!;
    const cdp = await context.newCDPSession(page);
    await cdp.send("Input.dispatchTouchEvent", {
      type: "touchStart",
      touchPoints: [{ x: box.x + box.width / 2, y: box.y + box.height / 2 }],
    });
    // Deliberate gesture dwell: installed MathLive's native threshold is 300ms.
    await page.waitForTimeout(450);
    await cdp.send("Input.dispatchTouchEvent", {
      type: "touchEnd",
      touchPoints: [],
    });
    const item = page.getByRole("menuitem", {
      name: "Insert fraction",
      exact: true,
    });
    const nativeLongPress = await item.isVisible();
    if (!nativeLongPress)
      await page.getByRole("button", { name: "Math tools", exact: true }).tap();
    await expect(item).toBeVisible();
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    ).toBe(true);
    await page.screenshot({
      path: evidencePath("context-menu-emulated-touch.png"),
    });
    const { writeFile } = await import("node:fs/promises");
    await writeFile(
      evidencePath("touch.json"),
      JSON.stringify(
        {
          input: "Chromium emulated touch",
          nativeLongPress,
          touchFallbackUsed: !nativeLongPress,
          menuVisible: true,
        },
        null,
        2,
      ),
    );
    await page
      .getByRole("menuitem", { name: "Show math keyboard", exact: true })
      .tap();
    await expect
      .poll(() => page.evaluate(() => window.mathVirtualKeyboard.visible))
      .toBe(true);
  } finally {
    await context.close();
  }
});
test("fraction, native scripts and native matrix chooser insert editable structures", async ({
  page,
}) => {
  const mf = await equation(page);
  await mf.evaluate((e: any) => {
    e.value = "x";
    e.select();
  });
  await page.keyboard.press("Shift+F10");
  await page
    .getByRole("menuitem", { name: "Insert fraction", exact: true })
    .click();
  await expect(
    page.getByRole("menuitem", { name: "Insert fraction", exact: true }),
  ).not.toBeVisible();
  await page.keyboard.type("2");
  await expect
    .poll(() => mf.evaluate((e: any) => e.value))
    .toMatch(/\\frac\{?x\}?\{?2\}?/);
  for (const [label, character, expected] of [
    ["Insert exponent", "2", "x^2"],
    ["Insert subscript", "i", "x_{i}"],
  ]) {
    await mf.evaluate((e: any) => {
      e.value = "x";
      e.position = e.lastOffset;
      HTMLElement.prototype.focus.call(e);
    });
    await page.keyboard.press("Shift+F10");
    await page.getByRole("menuitem", { name: label, exact: true }).click();
    await expect(
      page.getByRole("menuitem", { name: label, exact: true }),
    ).not.toBeVisible();
    await page.keyboard.type(character);
    await expect.poll(() => mf.evaluate((e: any) => e.value)).toBe(expected);
  }
  await mf.evaluate((e: any) => {
    e.select();
    HTMLElement.prototype.focus.call(e);
  });
  await page.keyboard.press("Shift+F10");
  await page.getByRole("menuitem", { name: /insert matrix/i }).hover();
  const cells = page.getByRole("menuitem", { name: /^☐/ });
  await expect(cells).toHaveCount(25);
  await page.getByRole("menuitem", { name: "☐ 2 × 2", exact: true }).click();
  await expect
    .poll(() => mf.evaluate((e: any) => e.value))
    .toContain(String.raw`\begin{pmatrix}`);
  expect(
    (await mf.evaluate((e: any) => e.value)).match(/\\placeholder/g),
  ).toHaveLength(4);
});
