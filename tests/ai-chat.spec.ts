import { expect, test, type Page } from "@playwright/test";

import { HARNESS_INSTRUCTION } from "../src/chat-page/harness-instruction";

test.use({ permissions: ["clipboard-read", "clipboard-write"] });

const reply = [
  "The energy is $E=mc^2$.",
  "$$",
  String.raw`\int_0^1 x^2\,dx = \frac{1}{3}`,
  "$$",
  "Done.",
].join("\n");

test("the chat window sends a message and renders stubbed math", async ({ page }) => {
  const messages: unknown[] = [];
  await page.exposeFunction("captureConnectorMessage", (message: unknown) => messages.push(message));
  await page.route("**/versions/3-chat/backend.js", (route) =>
    route.fulfill({
      contentType: "application/javascript",
      body: `window.eqtxtSendToModel = async (message) => {
        await window.captureConnectorMessage(message);
        return { connected: true, text: ${JSON.stringify(reply)} };
      };`,
    }),
  );
  const errors: Error[] = [];
  page.on("pageerror", (error) => errors.push(error));
  await page.setViewportSize({ width: 1100, height: 760 });
  await page.goto("/versions/3-chat/index.html");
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
  expect(messages).toEqual([
    {
      text: "What is the integral of x squared?\nPlease show the work.",
      latex: [],
      system: HARNESS_INSTRUCTION,
    },
  ]);
  expect(errors).toEqual([]);
  await page.screenshot({
    path: "test-results/evidence/eqtxt-codex-chat.png",
  });
});

const marked = [
  "# Work",
  "**The energy** is $E=mc^2$.",
  "$$",
  String.raw`\int_0^1 x^2\,dx = \frac{1}{3}`,
  "$$",
  "- Done.",
].join("\n");

async function send(page: Page, stub: string) {
  await page.addInitScript((text) => {
    (window as unknown as { __eqtxtChatStub?: (user: string) => string }).__eqtxtChatStub = () => text;
  }, stub);
  await page.setViewportSize({ width: 1100, height: 760 });
  await page.goto("/versions/3-chat/index.html");
  const composer = page.locator("#composer");
  await composer.click();
  await page.keyboard.type("Show the energy.");
  await page.getByRole("button", { name: "Send" }).click();
  await expect(page.locator(".turn.assistant")).toBeVisible();
  await expect(page.locator(".thinking")).toBeHidden();
  return composer;
}

test("a reply is read-only, highlights math in the selection, and pastes back as editable math", async ({
  page,
}) => {
  const composer = await send(page, marked);
  const reply = page.locator(".turn.assistant .composer");
  const user = page.locator(".turn.user .composer");
  await expect(reply).toHaveAttribute("contenteditable", "false");
  await expect(user).toHaveAttribute("contenteditable", "false");
  await expect(composer).toHaveAttribute("contenteditable", "true");
  await expect(reply).not.toContainText("**");
  await expect(reply).not.toContainText("#");
  await expect(reply.getByText("Work")).toBeVisible();
  await expect(reply.getByText("Done.")).toBeVisible();
  const before = await reply.innerText();
  await reply.click();
  await page.keyboard.type("ZZZ");
  await page.keyboard.press("Backspace");
  await expect.poll(() => reply.innerText()).toBe(before);
  expect(await reply.locator("math-field").first().evaluate((node) => (node as { readOnly: boolean }).readOnly)).toBe(
    true,
  );
  await expect(page.locator(".ML__keyboard")).toHaveCount(0);

  const line = reply.locator(".composer-math.inline").locator("xpath=ancestor::div[contains(@class,'composer-paragraph')]");
  const box = await line.boundingBox();
  if (!box) throw new Error("missing reply line");
  await page.mouse.move(box.x + 8, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width - 4, box.y + box.height / 2, { steps: 18 });
  await page.mouse.up();
  await expect(reply.locator(".composer-math.inline.in-selection")).toHaveCount(1);
  await page.screenshot({
    path: "test-results/evidence/eqtxt-codex-chat-selection.png",
  });

  await reply.click();
  await page.keyboard.press("Control+a");
  await expect(reply.locator(".composer-math.in-selection")).toHaveCount(2);
  await page.keyboard.press("Control+c");
  await expect.poll(() => page.evaluate(() => navigator.clipboard.readText())).toContain("$E=mc^2$");
  const text = await page.evaluate(() => navigator.clipboard.readText());
  expect(text.indexOf("Work")).toBeGreaterThanOrEqual(0);
  expect(text.indexOf("Work")).toBeLessThan(text.indexOf("$E=mc^2$"));
  expect(text.indexOf("$E=mc^2$")).toBeLessThan(text.indexOf("$$"));
  expect(text).toContain(String.raw`\int`);
  expect(text.trimEnd().endsWith("Done.")).toBe(true);
  expect(text).not.toContain("**");
  expect(text).not.toContain("#");

  await composer.click();
  await page.keyboard.press("Control+v");
  await expect.poll(() => composer.locator("math-field").count()).toBe(2);
  const fields = await composer.locator("math-field").evaluateAll((nodes) =>
    nodes.map((node) => ({
      readOnly: (node as { readOnly: boolean }).readOnly,
      value: (node as { value: string }).value,
    })),
  );
  expect(fields.every((field) => field.readOnly === false)).toBe(true);
  expect(fields.some((field) => field.value.includes("E=mc^2"))).toBe(true);
  expect(fields.some((field) => field.value.includes("int"))).toBe(true);
  await expect(composer).toContainText("The energy is");
  await expect(composer).toContainText("Work");
});

test("the output menu copies and does not offer editing", async ({ page }) => {
  await send(page, marked);
  const reply = page.locator(".turn.assistant .composer");
  await reply.click();
  await page.keyboard.press("Control+a");
  await reply.click({ button: "right" });
  const menu = page.locator("[data-menu='document']");
  await expect(menu.getByRole("menuitem")).toHaveText(["Copy", "Copy as", "Select All"]);
  await menu.getByRole("menuitem", { name: "Copy as", exact: true }).click();
  await page.locator("[data-menu='copy-as'] [data-format='dollars']").click();
  await expect.poll(() => page.evaluate(() => navigator.clipboard.readText())).toContain("$E=mc^2$");
  const text = await page.evaluate(() => navigator.clipboard.readText());
  expect(text.indexOf("Work")).toBeLessThan(text.indexOf("$E=mc^2$"));
  expect(text).toContain("$$");
  expect(text).not.toContain("**");
});

test("with no model connected the reply is a received message", async ({ page }) => {
  await page.goto("/versions/3-chat/index.html");
  const composer = page.locator("#composer");
  await composer.click();
  await page.keyboard.type("Hello");
  await page.keyboard.press("Enter");
  const reply = page.locator(".turn.assistant");
  await expect(reply).toContainText("Not connected. No model backend is configured.");
  await expect(reply.locator(".composer")).toHaveAttribute("contenteditable", "false");
});

test("a failed model call leaves the next draft ready to send", async ({ page }) => {
  await page.goto("/versions/3-chat/");
  await page.evaluate(() => {
    window.__eqtxtChatStub = () => new Promise<string>((_, reject) => {
      window.addEventListener("fail-model", () => reject(Error("offline")), { once: true });
    });
  });
  const send = page.getByRole("button", { name: "Send" });
  await page.locator("#composer").click();
  await page.keyboard.type("first");
  await send.click();
  await page.locator("#composer").click();
  await page.keyboard.type("second");
  await expect(send).toBeDisabled();
  await page.evaluate(() => {
    window.__eqtxtChatStub = () => "success";
    window.dispatchEvent(new Event("fail-model"));
  });
  await expect(page.locator(".thinking")).toBeHidden();
  await expect(page.locator(".turn.user")).toContainText("first");
  await expect(page.locator(".turn.assistant")).toContainText("Please try again");
  await send.click();
  await expect(page.locator(".turn.assistant").last()).toContainText("success");
});
