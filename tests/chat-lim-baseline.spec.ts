import { expect, test } from "@playwright/test";

test.use({
  browserName: "webkit",
  launchOptions: { timeout: 20000 },
});

test("lim lines up with the surrounding text and the limit sits below", async ({ page }) => {
  await page.setViewportSize({ width: 900, height: 700 });
  await page.goto("/versions/3-chat/index.html");
  const composer = page.locator("#composer");
  await composer.click();
  await page.evaluate((latex) => {
    const root = document.querySelector("#composer");
    if (!root) return;
    root.dispatchEvent(new KeyboardEvent("keydown", { key: "v", ctrlKey: true, bubbles: true }));
    const data = new DataTransfer();
    data.setData("text/plain", latex);
    root.dispatchEvent(new ClipboardEvent("paste", { clipboardData: data, bubbles: true, cancelable: true }));
  }, String.raw`$$\boxed{\displaystyle\mathrm{WELCOME}\left(\mathrm{TO}\right)=\lim_{t\to\infty}\mathrm{THE}\;\mathrm{FUTURE}(t)}$$`);
  const field = composer.locator("math-field");
  await expect(field).toHaveCount(1);
  const metrics = await field.evaluate((node) => {
    const root = (node as HTMLElement).shadowRoot;
    if (!root) return null;
    const leaves = [...root.querySelectorAll("span")].filter((el) => el.childElementCount === 0);
    const glyph = (text: string) => leaves.find((el) => el.textContent === text)?.getBoundingClientRect();
    const lim = glyph("lim");
    const welcome = glyph("W");
    const future = glyph("F");
    const infinity = glyph("∞");
    if (!lim || !welcome || !future || !infinity) return null;
    return {
      welcome: lim.bottom - welcome.bottom,
      future: lim.bottom - future.bottom,
      limitBelow: infinity.bottom - lim.bottom,
    };
  });
  expect(metrics).not.toBeNull();
  expect(Math.abs(metrics!.welcome)).toBeLessThanOrEqual(1.5);
  expect(Math.abs(metrics!.future)).toBeLessThanOrEqual(1.5);
  expect(metrics!.limitBelow).toBeGreaterThan(4);
});
