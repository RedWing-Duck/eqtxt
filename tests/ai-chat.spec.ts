import { expect, test } from "@playwright/test";

const reply = [
  "The energy is $E=mc^2$.",
  "$$",
  String.raw`\int_0^1 x^2\,dx = \frac{1}{3}`,
  "$$",
  "Done.",
].join("\n");

test("the chat window sends a message and renders stubbed math", async ({ page }) => {
  await page.addInitScript((text) => {
    (window as unknown as { __eqtxtChatStub?: (user: string) => string }).__eqtxtChatStub = () => text;
  }, reply);
  await page.setViewportSize({ width: 1100, height: 760 });
  await page.goto("/codex-chat.html");
  await expect(page.getByText("EQtxt", { exact: true }).first()).toBeVisible();
  await expect(page.locator(".notepad-ribbon")).toHaveCount(0);
  const composer = page.locator("#composer");
  await composer.click();
  await page.keyboard.type("What is the integral of x squared?");
  await page.keyboard.press("Shift+Enter");
  await page.keyboard.type("Please show the work.");
  await page.getByRole("button", { name: "Send" }).click();
  await expect(page.getByText("What is the integral of x squared?")).toBeVisible();
  await expect(page.getByText("Please show the work.")).toBeVisible();
  await expect(page.locator("math-field")).toHaveCount(2);
  await expect(page.locator(".thinking")).toBeHidden();
  await expect(page.getByText("Done.")).toBeVisible();
  await page.screenshot({
    path: "/cursor/stores/self/artifacts/eqtxt-codex-chat.png",
  });
});

test("without the app shell the chat explains that Codex is unavailable", async ({ page }) => {
  await page.goto("/codex-chat.html");
  const composer = page.locator("#composer");
  await composer.click();
  await page.keyboard.type("Hello");
  await page.keyboard.press("Enter");
  await expect(page.getByText("Open this chat with eqtxt --chat")).toBeVisible();
  await expect(page.locator(".turn.assistant")).toHaveCount(0);
});
