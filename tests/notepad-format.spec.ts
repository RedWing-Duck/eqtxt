import { expect, test } from "@playwright/test";
import { strFromU8, unzipSync } from "fflate";

test.use({
  permissions: ["clipboard-read", "clipboard-write"],
});

test("the ribbon formats prose and a right-click inserts math", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.addInitScript(() => localStorage.removeItem("eqtxt-notepad-v1"));
  await page.goto("/notepad.html");
  const composer = page.locator("#composer");
  await composer.click();
  await page.keyboard.type("Hello");
  await page.keyboard.press("Control+a");
  await page.setViewportSize({ width: 960, height: 700 });
  await expect(page.locator(".app-label")).toHaveText("EQtxt");
  await expect(page.locator(".chat-header")).toHaveCount(0);
  await expect(page.locator(".local-badge")).toHaveCount(0);
  const ribbon = page.locator(".notepad-ribbon");
  const ribbonBox = await ribbon.boundingBox();
  expect(ribbonBox?.height ?? 99).toBeLessThan(42);
  expect(
    await ribbon.evaluate((node) => node.scrollWidth <= node.clientWidth + 1),
  ).toBe(true);
  await expect(page.locator(".composer-card")).toHaveCSS("border-top-width", "0px");
  await expect(page.locator(".composer-card")).toHaveCSS("box-shadow", "none");
  const bold = page.getByRole("button", { name: "Bold", exact: true });
  await bold.click();
  await expect(bold).toHaveAttribute("aria-pressed", "true");
  await page.keyboard.press("Control+i");
  const italic = page.getByRole("button", { name: "Italic", exact: true });
  await expect(italic).toHaveAttribute("aria-pressed", "true");
  await page.getByRole("button", { name: "Underline", exact: true }).click();
  await page.getByRole("button", { name: "Strikethrough" }).click();
  await page.getByRole("button", { name: "Align center" }).click();
  await expect(page.getByRole("button", { name: "Align center" })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  const formatted = await composer.evaluate((node) => {
    const document = (node as { document?: { blocks: Array<{ align?: string; runs: Array<{ kind: string; text?: string; style?: Record<string, boolean> }> }> } }).document;
    return document?.blocks[0];
  });
  expect(formatted?.align).toBe("center");
  expect(formatted?.runs[0]?.style).toMatchObject({
    bold: true,
    italic: true,
    underline: true,
    strike: true,
  });

  await page.evaluate(() => {
    document.querySelector("#composer")!.addEventListener(
      "contextmenu",
      (event) => {
        (window as unknown as { __prevented?: boolean }).__prevented = event.defaultPrevented;
      },
      true,
    );
  });
  await composer.click();
  await page.keyboard.press("Control+End");
  const point = await composer.evaluate((node) => {
    const walker = document.createTreeWalker(node, NodeFilter.SHOW_TEXT);
    let current = walker.nextNode();
    while (current) {
      if (current.textContent?.includes("Hello")) {
        const range = document.createRange();
        range.setStart(current, current.textContent.length);
        range.collapse(true);
        const rect = range.getBoundingClientRect();
        return { x: rect.left, y: rect.top + Math.max(rect.height, 8) / 2 };
      }
      current = walker.nextNode();
    }
    return null;
  });
  if (!point) throw new Error("Could not find Hello to right-click after it.");
  await page.mouse.click(point.x + 4, point.y, { button: "right" });
  const menu = page.locator("[data-menu='document']");
  await expect(menu).toBeVisible();
  await menu.getByRole("menuitem", { name: "More math options", exact: true }).click();
  await expect(page.locator("[data-menu='math']").getByRole("menuitem", { name: "Insert fraction" })).toBeVisible();
  expect(
    await page.evaluate(
      () => (window as unknown as { __prevented?: boolean }).__prevented,
    ),
  ).toBe(true);
  await page.locator("[data-menu='math']").getByRole("menuitem", { name: "Insert fraction" }).click();
  await expect(menu).toBeHidden();
  await expect(composer.locator("math-field")).toHaveCount(1);
  await expect(page.locator(".eqtxt-math-menu")).toHaveCount(0);

  await page.keyboard.press("Escape");
  await page.keyboard.press("Control+a");
  await page.keyboard.press("Control+c");
  const plain = await page.evaluate(async () => {
    const items = await navigator.clipboard.read();
    return (await items[0].getType("text/plain")).text();
  });
  expect(plain).toContain("Hello");
  expect(plain).toContain("\\(\\frac");
  expect(plain.indexOf("Hello")).toBeLessThan(plain.indexOf("\\(\\frac"));

  await page.getByRole("button", { name: "Clear formatting" }).click();
  await expect(bold).toHaveAttribute("aria-pressed", "false");
  const cleared = await composer.evaluate((node) => {
    const document = (node as { document?: { blocks: Array<{ align?: string; runs: Array<{ kind: string; style?: unknown }> }> } }).document;
    const text = document?.blocks[0].runs.find((run) => run.kind === "text");
    return { align: document?.blocks[0].align, style: text?.style };
  });
  expect(cleared.align).toBeUndefined();
  expect(cleared.style).toBeUndefined();
  expect(errors).toEqual([]);
});

test("Save as .docx writes real Office Math and Open reads it back", async ({ page }) => {
  await page.addInitScript(() => localStorage.removeItem("eqtxt-notepad-v1"));
  await page.addInitScript(() => {
    const target = window as unknown as {
      __docx?: string;
      webkit?: { messageHandlers: { eqtxt: { postMessage: (value: string) => void } } };
    };
    target.webkit = {
      messageHandlers: {
        eqtxt: {
          postMessage(value: string) {
            if (value === "open") {
              (window as unknown as { eqtxtOfficeResult?: (result: unknown) => void }).eqtxtOfficeResult?.({
                ok: true,
                op: "open",
                data: target.__docx,
              });
            } else {
              target.__docx = value.slice(5);
              (window as unknown as { eqtxtOfficeResult?: (result: unknown) => void }).eqtxtOfficeResult?.({
                ok: true,
                op: "save",
              });
            }
          },
        },
      },
    };
  });
  await page.goto("/notepad.html");
  const composer = page.locator("#composer");
  await composer.click();
  await page.keyboard.type("Area ");
  await page.getByRole("button", { name: "Insert fraction" }).click();
  await page.locator("math-field").evaluate((node) => {
    (node as { value: string }).value = String.raw`\frac{1}{2}`;
    node.dispatchEvent(new Event("input", { bubbles: true }));
  });
  await page.getByRole("button", { name: "Save Word document" }).click();
  await expect(page.locator(".chat-status")).toContainText("Saved the Word document.");
  const encoded = await page.evaluate(() => (window as unknown as { __docx?: string }).__docx ?? "");
  const xml = strFromU8(unzipSync(Buffer.from(encoded, "base64"))["word/document.xml"]);
  expect(xml).toContain("<m:oMath");
  expect(xml).toContain("<m:f>");
  expect(xml).toContain("Area");
  await composer.click();
  await page.keyboard.press("Control+a");
  await page.keyboard.press("Backspace");
  await page.getByRole("button", { name: "Open Word, Markdown, or Typst document" }).click();
  await expect(composer.locator("math-field")).toHaveCount(1);
  const source = await composer.locator("math-field").evaluate((node) => (node as { value?: string }).value);
  expect(source).toContain("\\frac");
});
