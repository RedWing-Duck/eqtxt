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
  const button = page.locator(".math-gutter-toggle");
  await expect(button).toHaveCount(1);
  await expect(button).toHaveAttribute("aria-pressed", "false");
  await page.locator("#composer").click();
  await page.keyboard.press("Control+m");
  await expect(button).toHaveAttribute("aria-pressed", "true");
  await page.keyboard.type("y+1");
  await expect
    .poll(() =>
      page.locator("#composer math-field").evaluate((node) => (node as { value: string }).value),
    )
    .toMatch(/y\+1/);
  await page.getByRole("button", { name: "Send" }).click();
  const sent = page.locator(".turn.user math-field");
  await expect
    .poll(() => sent.evaluate((node) => (node as { value: string }).value))
    .toMatch(/y\+1/);
  const reply = page.locator(".turn.assistant");
  await expect(reply).toContainText("Not connected. No model backend is configured.");
  await expect(reply.locator(".composer")).toHaveAttribute("contenteditable", "false");
  await expect(page.locator(".turn.user")).not.toContainText("$y+1$");
});

test("attaching the renderer does not restyle the host page", async ({ page }) => {
  await page.goto("/versions/1-renderer/host-style.html");
  const box = await page.evaluate(() => {
    const html = getComputedStyle(document.documentElement);
    const body = getComputedStyle(document.body);
    return {
      htmlHeight: html.height,
      htmlOverflow: html.overflow,
      bodyHeight: body.height,
      bodyMargin: body.marginTop,
      bodyOverflow: body.overflow,
    };
  });
  expect(box.htmlHeight).toBe("321px");
  expect(box.bodyHeight).toBe("321px");
  expect(box.bodyMargin).toBe("12px");
  expect(box.htmlOverflow).toBe("visible");
  expect(box.bodyOverflow).toBe("visible");
  await expect(page.locator("#host.composer")).toHaveCount(1);
});
