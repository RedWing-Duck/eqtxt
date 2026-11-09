import { expect, test } from "@playwright/test";

test.use({
  permissions: ["clipboard-read", "clipboard-write"],
});

test("paste and a neighbouring equation follow the caret", async ({ page }) => {
  await page.addInitScript(() => localStorage.removeItem("eqtxt-notepad-v1"));
  await page.goto("/notepad.html");
  const composer = page.locator("#composer");
  await composer.click();
  await page.keyboard.type("alpha beta");
  await page.keyboard.press("Home");
  for (let step = 0; step < "alpha ".length; step += 1)
    await page.keyboard.press("ArrowRight");
  await page.evaluate(async () => {
    await navigator.clipboard.writeText("X");
  });
  await page.keyboard.press("Control+v");
  await expect
    .poll(async () => (await composer.innerText()).replace(/\s+/g, " ").trim())
    .toBe("alpha Xbeta");

  await page.keyboard.press("Control+a");
  await page.keyboard.press("Backspace");
  await page.keyboard.type("word");
  await page.keyboard.press("ArrowLeft");
  await page.keyboard.press("ArrowLeft");
  await page.evaluate(async () => {
    await navigator.clipboard.writeText("Q");
  });
  await page.getByRole("button", { name: "Paste", exact: true }).click();
  await expect.poll(async () => composer.innerText()).toContain("woQrd");

  await page.keyboard.press("Control+a");
  await page.keyboard.press("Backspace");
  await page.keyboard.type("The result is for this example.");
  await page.keyboard.press("Home");
  for (let step = 0; step < "The result is".length; step += 1)
    await page.keyboard.press("ArrowRight");
  await page.getByRole("button", { name: "Insert fraction" }).click();
  await page.keyboard.press("Escape");
  const plain = await composer.evaluate((node) => {
    const document = (
      node as {
        document: {
          blocks: Array<{ runs: Array<{ kind: string; text?: string; source?: string }> }>;
        };
      }
    ).document;
    return document.blocks
      .flatMap((block) => block.runs)
      .map((run) => (run.kind === "text" ? (run.text ?? "") : `\\(${run.source}\\)`))
      .join("");
  });
  expect(plain).toMatch(/is \\\(/);
  expect(plain).not.toMatch(/is  \\\(/);
  expect(plain).toMatch(/\\\) for/);
});
