import { expect, test, type Page } from "@playwright/test";

async function open(page: Page, path: "/notepad.html" | "/codex-chat.html") {
  await page.addInitScript(() => localStorage.removeItem("eqtxt-notepad-v1"));
  await page.goto(path);
  await page.locator("#composer").click();
}

test("Math on the menu types x^2+1 on the line, then prose continues", async ({ page }) => {
  await open(page, "/notepad.html");
  await page.keyboard.type("See ");
  await page.locator("#composer").click({ button: "right" });
  const item = page.getByRole("menuitem", { name: "Math", exact: true });
  await expect(item).toHaveAttribute("aria-checked", "false");
  await item.click();
  const field = page.locator("math-field");
  await expect(field).toBeFocused();
  await page.keyboard.type("x^2+1");
  await expect
    .poll(() => field.evaluate((node) => (node as { value: string }).value))
    .toMatch(/x(\^\{2\}|\^2)\+1/);
  const caret = page.locator(".math-caret");
  await expect(caret).toBeVisible();
  const caretBox = await caret.boundingBox();
  const fieldBox = await field.boundingBox();
  expect(caretBox && fieldBox && caretBox.x).toBeGreaterThan((fieldBox?.x ?? 0) - 24);
  expect(caretBox && fieldBox && caretBox.x).toBeLessThan((fieldBox?.x ?? 0) + (fieldBox?.width ?? 0) + 28);
  const button = page.locator(".math-gutter-toggle");
  await expect(button).toHaveAttribute("aria-pressed", "true");
  const buttonBox = await button.boundingBox();
  const composer = await page.locator("#composer").boundingBox();
  expect(buttonBox && composer && buttonBox.x).toBeLessThan(composer.x + 36);
  expect(buttonBox && fieldBox && Math.abs(buttonBox.y - fieldBox.y)).toBeLessThan(48);
  await page.keyboard.press("Escape");
  await expect(button).toHaveAttribute("aria-pressed", "false");
  await expect(caret).toBeHidden();
  await page.keyboard.type("then");
  const paragraph = page.locator(".composer-paragraph").last();
  await expect(paragraph.locator("math-field")).toHaveCount(1);
  await expect(paragraph).toContainText("See");
  await expect(paragraph).toContainText("then");
  expect(await field.evaluate((node) => (node as { value: string }).value)).not.toContain("then");
});

test("Ctrl+M on and off with nothing typed leaves no field", async ({ page }) => {
  await open(page, "/notepad.html");
  await page.keyboard.press("Control+m");
  await expect(page.locator("math-field")).toHaveCount(1);
  await expect(page.locator(".math-gutter-toggle")).toHaveAttribute("aria-pressed", "true");
  await expect(page.locator(".math-caret")).toBeVisible();
  await page.keyboard.press("Control+m");
  await expect(page.locator("math-field")).toHaveCount(0);
  await expect(page.locator(".math-gutter-toggle")).toHaveAttribute("aria-pressed", "false");
  await expect(page.locator(".math-caret")).toBeHidden();
});

test("the calculator button toggles and Math stays highlighted in the menu", async ({ page }) => {
  await open(page, "/notepad.html");
  await page.locator(".math-gutter-toggle").click();
  await expect(page.locator("math-field")).toBeFocused();
  await page.locator("#composer").click({ button: "right" });
  const item = page.getByRole("menuitem", { name: "Math", exact: true });
  await expect(item).toHaveClass(/math-mode-on/);
  await expect(item).toHaveAttribute("aria-checked", "true");
  await item.click();
  await expect(page.locator("math-field")).toHaveCount(0);
  await expect(page.locator(".math-gutter-toggle")).toHaveAttribute("aria-pressed", "false");
});

test("math mode follows the caret onto the next inline formula", async ({ page }) => {
  await open(page, "/notepad.html");
  await page.keyboard.type("Hello ");
  await page.keyboard.press("Control+m");
  await page.keyboard.type("x");
  await page.keyboard.press("ArrowRight");
  await page.keyboard.type("y");
  await expect(page.locator(".math-gutter-toggle")).toHaveAttribute("aria-pressed", "true");
  const values = await page.locator("math-field").evaluateAll((nodes) =>
    nodes.map((node) => (node as { value: string }).value),
  );
  expect(values).toEqual(["x", "y"]);
  await expect(page.locator(".composer-paragraph")).toHaveCount(1);
});

test("chat composer toggles math on the same line", async ({ page }) => {
  await open(page, "/codex-chat.html");
  await page.keyboard.press("Control+m");
  await page.keyboard.type("x^2+1");
  const field = page.locator("#composer math-field");
  await expect
    .poll(() => field.evaluate((node) => (node as { value: string }).value))
    .toMatch(/x(\^\{2\}|\^2)\+1/);
  await expect(page.locator(".math-caret")).toBeVisible();
  await page.keyboard.press("Escape");
  await page.keyboard.type(" next");
  await expect(page.locator("#composer")).toContainText("next");
  await expect(field).toHaveCount(1);
});
