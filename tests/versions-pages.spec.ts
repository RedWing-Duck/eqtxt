import { expect, test } from "@playwright/test";

test("the renderer example edits a formula", async ({ page }) => {
  await page.goto("/versions/1-renderer/example.html");
  await expect(page.locator(".math-gutter-toggle")).toHaveCount(0);
  await page.locator("#editor").click();
  await page.keyboard.press("Control+m");
  await page.keyboard.type("x^2");
  const field = page.locator("math-field");
  await expect
    .poll(() => field.evaluate((node) => (node as { value: string }).value))
    .toMatch(/x(\^\{2\}|\^2)/);
  await expect(page.locator(".math-caret")).toBeVisible();
});

test("the chat page edits math and the blank backend says it is not connected", async ({ page }) => {
  await page.goto("/versions/3-chat/index.html");
  await expect(page.locator(".math-gutter-toggle")).toHaveCount(1);
  await page.locator("#composer").click();
  await page.keyboard.press("Control+m");
  await page.keyboard.type("y");
  await expect
    .poll(() =>
      page.locator("math-field").evaluate((node) => (node as { value: string }).value),
    )
    .toBe("y");
  await page.getByRole("button", { name: "Send" }).click();
  await expect(page.locator("#log")).toContainText("Not connected. No model backend is configured.");
});
