import { test, expect } from "@playwright/test";
import { evidencePath } from "./evidence.mjs";
test.use({
  headless: true,
  permissions: ["clipboard-read", "clipboard-write"],
});
async function compose(page: import("@playwright/test").Page) {
  const input = page.getByRole("textbox", { name: "Message composer" });
  await input.click();
  await page.keyboard.type("Consider the function ");
  await page.getByRole("button", { name: "Insert equation" }).click();
  await page.keyboard.press("Escape");
  await page.keyboard.type(" and compare it with ");
  await page.getByLabel("Equation structure").selectOption("x^2+y^2");
  await page.getByRole("button", { name: "Insert equation" }).click();
}
test("single-chat browser clipboard restores two visual objects and independent immutable history", async ({
  page,
}) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto("/chat");
  await compose(page);
  await expect(page.locator("#composer math-field")).toHaveCount(2);
  await page.getByRole("button", { name: "Send message" }).click();
  await expect(page.locator("article")).toHaveCount(1);
  await expect(page.locator("article math-field")).toHaveCount(0);
  await expect(page.locator("article .sent-equation")).toHaveCount(2);
  const original = await page
    .locator("article")
    .evaluate((e) => (e as any).document);
  expect(
    original.blocks[0].runs.map((r: any) =>
      r.kind === "math" ? r.source : r.text,
    ),
  ).toEqual([
    "Consider the function ",
    String.raw`\frac{1}{2}`,
    " and compare it with ",
    "x^2+y^2",
  ]);
  await expect(page.locator("#composer")).toBeFocused();
  await page.getByRole("button", { name: "Copy message" }).click();
  await expect(page.getByRole("status")).toContainText("Message copied");
  await page.locator("#composer").click();
  await page.keyboard.press("Control+v");
  await expect(page.locator("#composer math-field")).toHaveCount(2);
  const pasted = await page
    .locator("#composer")
    .evaluate((e) => (e as any).document);
  expect(
    pasted.blocks[0].runs.map((r: any) =>
      r.kind === "math" ? r.source : r.text,
    ),
  ).toEqual(
    original.blocks[0].runs.map((r: any) =>
      r.kind === "math" ? r.source : r.text,
    ),
  );
  expect(pasted.blocks[0].runs[1].id).not.toBe(original.blocks[0].runs[1].id);
  expect(
    await page
      .locator("#composer")
      .evaluate((e) => (e as any).clipboardReport.nativeStructureRecovered),
  ).toBe(true);
  await page.screenshot({ path: evidencePath("chat-recovered.png") });
  await page
    .locator("#composer math-field")
    .first()
    .evaluate((e: HTMLElement) => e.focus());
  await expect(page.locator("#composer math-field").first()).toBeFocused();
  await page.keyboard.press("Control+a");
  await page.keyboard.type("3/4");
  await page.getByRole("button", { name: "Send message" }).click();
  await expect(page.locator("article")).toHaveCount(2);
  expect(
    await page
      .locator("article")
      .first()
      .evaluate((e) => (e as any).document),
  ).toEqual(original);
  expect(
    await page
      .locator("article")
      .last()
      .evaluate((e) => (e as any).document.blocks[0].runs[1].source),
  ).toBe(String.raw`\frac34`);
  const body = page.locator("article .message-body").first();
  await body.click();
  await page.keyboard.type("cannot edit");
  expect(
    await page
      .locator("article")
      .first()
      .evaluate((e) => (e as any).document),
  ).toEqual(original);
  expect(await body.getAttribute("contenteditable")).toBeNull();
  await expect(page.locator("header")).toBeInViewport();
  await page.screenshot({ path: evidencePath("chat-desktop.png") });
  await page.setViewportSize({ width: 390, height: 844 });
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
  await expect(
    page.getByRole("button", { name: "Send message" }),
  ).toBeInViewport();
  await page.screenshot({ path: evidencePath("chat-mobile.png") });
  expect(errors).toEqual([]);
});
test("normal prose, paragraphs, undo, Enter and safe rejected paste", async ({
  page,
}) => {
  await page.goto("/chat");
  const input = page.locator("#composer");
  await expect(
    page.getByRole("button", { name: "Send message" }),
  ).toBeDisabled();
  await input.click();
  await page.keyboard.type("The cost is $5. A backslash: \\");
  await page.keyboard.press("Shift+Enter");
  await page.keyboard.type("Next paragraph.");
  await page.keyboard.press("Control+z");
  await page.keyboard.press("Control+Shift+z");
  expect(await input.evaluate((e) => (e as any).document.blocks.length)).toBe(
    2,
  );
  await expect(input.locator("math-field")).toHaveCount(0);
  await page.keyboard.press("Enter");
  await expect(page.locator("article")).toHaveCount(1);
  await input.evaluate((e) => {
    const d = new DataTransfer();
    d.setData(
      "text/html",
      '<img src="https://invalid.invalid/x" onerror="alert(1)">',
    );
    e.dispatchEvent(
      new ClipboardEvent("paste", {
        clipboardData: d,
        bubbles: true,
        cancelable: true,
      }),
    );
  });
  await expect(page.getByRole("status")).toContainText("Paste failed");
  await expect(page.locator("article")).toHaveCount(1);
  await expect(input.locator("math-field")).toHaveCount(0);
});
test("paragraph and display matrix clipboard paste preserves blocks inside existing prose; IME and MathLive Enter do not send", async ({
  page,
}) => {
  await page.goto("/chat");
  const input = page.locator("#composer");
  await input.click();
  await page.keyboard.type("First paragraph.");
  await input.evaluate((e) =>
    e.dispatchEvent(
      new KeyboardEvent("keydown", {
        key: "Enter",
        isComposing: true,
        bubbles: true,
        cancelable: true,
      }),
    ),
  );
  await expect(page.locator("article")).toHaveCount(0);
  await page.keyboard.press("Shift+Enter");
  await page.keyboard.type("Matrix ");
  await page.getByLabel("Equation structure").selectOption({ label: "Matrix" });
  await page.getByLabel("Equation placement").selectOption("display");
  await page.getByRole("button", { name: "Insert equation" }).click();
  await page.keyboard.press("Enter");
  await expect(page.locator("article")).toHaveCount(0);
  await page.getByRole("button", { name: "Send message" }).click();
  const original = await page
    .locator("article")
    .evaluate((e) => (e as any).document);
  expect(original.blocks).toHaveLength(2);
  await expect(page.locator("article .sent-equation.display")).toHaveCount(1);
  await page.getByRole("button", { name: "Copy message" }).click();
  await expect(page.getByRole("status")).toContainText("Message copied");
  await input.click();
  await page.keyboard.type("Prefix ");
  await page.keyboard.press("Control+v");
  await expect(input.locator("math-field")).toHaveCount(1);
  const recovered = await input.evaluate((e) => (e as any).document);
  expect(recovered.blocks).toHaveLength(2);
  expect(recovered.blocks[0].runs[0].text).toBe("Prefix First paragraph.");
  const math = recovered.blocks
    .flatMap((b: any) => b.runs)
    .filter((r: any) => r.kind === "math");
  expect(math[0].mode).toBe("display");
  expect(math[0].source).toBe(
    original.blocks[1].runs.find((r: any) => r.kind === "math").source,
  );
});

test("arrow navigation leaves an equation for ordinary prose", async ({
  page,
}) => {
  await page.goto("/chat");
  await page.getByRole("button", { name: "Insert equation" }).click();
  const mf = page.locator("#composer math-field");
  await expect(mf).toBeFocused();
  await page.keyboard.press("Control+End");
  await page.keyboard.press("ArrowRight");
  await expect(page.locator("#composer")).toBeFocused();
  await page.keyboard.type(" is a fraction.");
  const runs = await page
    .locator("#composer")
    .evaluate((e) => (e as any).document.blocks[0].runs);
  expect(runs[0].kind).toBe("math");
  expect(runs[1].text).toBe(" is a fraction.");
});
test("unsupported partial mathematical selection fails explicitly; message copy denial gives feedback", async ({ page }) => {
  await page.goto("/chat"); await compose(page);
  await page.getByRole("button", { name: "Send message" }).click();
  await page.evaluate(() => {
    const math = document.querySelector(".sent-equation")!;
    const range = document.createRange(); range.selectNodeContents(math);
    const selection = getSelection()!; selection.removeAllRanges(); selection.addRange(range);
  });
  await page.keyboard.press("Control+c");
  await expect(page.getByRole("status")).toContainText("Select the entire equation");
  await page.evaluate(() => Object.defineProperty(navigator.clipboard, "write", { value: async () => { throw new DOMException("Denied", "NotAllowedError"); }, configurable: true }));
  await page.getByRole("button", { name: "Copy message" }).click();
  await expect(page.getByRole("status")).toContainText("Copy failed");
  await expect(page.getByRole("status")).toContainText("Ctrl+C");
  await expect(page.locator("article")).toHaveCount(1);
});
