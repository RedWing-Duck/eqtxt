import { expect, test } from "@playwright/test";

test.use({ permissions: ["clipboard-read", "clipboard-write"] });

async function seed(page: import("@playwright/test").Page) {
  await page.addInitScript(() => localStorage.removeItem("eqtxt-notepad-v1"));
  await page.goto("/notepad.html");
  const composer = page.locator("#composer");
  await composer.click();
  await page.keyboard.type("See ");
  await page.getByRole("button", { name: "Insert fraction" }).click();
  await page.locator("math-field").evaluate((node) => {
    (node as { value: string }).value = String.raw`\frac{5}{6}`;
    node.dispatchEvent(new Event("input", { bubbles: true }));
  });
  await page.keyboard.press("Escape");
  await page.keyboard.type(" later");
  return composer;
}

function sources(page: import("@playwright/test").Page) {
  return page.locator("#composer").evaluate((node) => {
    const composer = node as {
      document: { blocks: Array<{ runs: Array<{ kind: string; text?: string; source?: string }> }> };
    };
    return composer.document.blocks.flatMap((block) =>
      block.runs.map((run) => (run.kind === "text" ? run.text ?? "" : run.source ?? "")),
    );
  });
}

test("right-click in text and in an equation opens an edit menu with a Math submenu", async ({ page }) => {
  const composer = await seed(page);
  await composer.click({ button: "right", position: { x: 12, y: 16 } });
  const menu = page.locator("[data-menu='document']");
  await expect(menu.getByRole("menuitem", { name: "Cut" })).toBeDisabled();
  await expect(menu.getByRole("menuitem", { name: "Copy", exact: true })).toBeDisabled();
  await expect(menu.getByRole("menuitem", { name: "Paste" })).toBeEnabled();
  await expect(menu.getByRole("menuitem", { name: "Select All" })).toBeEnabled();
  await menu.getByRole("menuitem", { name: "More math options", exact: true }).click();
  const math = page.locator("[data-menu='math']");
  await expect(math.getByRole("menuitem", { name: "Insert fraction" })).toBeVisible();
  await expect(math.getByRole("menuitem", { name: "Insert matrix" })).toBeVisible();
  await expect(math.getByRole("menuitem", { name: "Copy equation" })).toBeVisible();
  await page.keyboard.press("Escape");

  await page.locator(".composer-math").click({ button: "right" });
  const equationMenu = page.locator("[data-menu='document']");
  await expect(equationMenu.getByRole("menuitem", { name: "Cut" })).toBeVisible();
  await expect(equationMenu.getByRole("menuitem", { name: "Copy", exact: true })).toBeVisible();
  await expect(equationMenu.getByRole("menuitem", { name: "Paste" })).toBeVisible();
  await expect(equationMenu.getByRole("menuitem", { name: "Select All" })).toBeVisible();
  await equationMenu.getByRole("menuitem", { name: "More math options", exact: true }).click();
  await expect(page.locator("[data-menu='math']").getByRole("menuitem", { name: "Insert fraction" })).toBeVisible();
  await expect(page.locator("[data-menu='math']").getByRole("menuitem", { name: "Copy equation" })).toBeVisible();
});

test("Copy and Paste from the menu keep the equation", async ({ page }) => {
  const composer = await seed(page);
  await page.keyboard.press("Control+a");
  await composer.click({ button: "right" });
  await page.getByRole("menuitem", { name: "Copy", exact: true }).click();
  const plain = await page.evaluate(() => navigator.clipboard.readText());
  expect(plain).toContain("See");
  expect(plain).toContain(String.raw`\(\frac{5}{6}\)`);
  const html = await page.evaluate(async () => {
    const [item] = await navigator.clipboard.read();
    return (await item.getType("text/html")).text();
  });
  expect(html).toContain("frac");
  await composer.click();
  await page.keyboard.press("End");
  await composer.click({ button: "right" });
  await page.getByRole("menuitem", { name: "Paste", exact: true }).click();
  await expect.poll(() => sources(page)).toEqual([
    "See ",
    String.raw`\frac{5}{6}`,
    " later",
    "See ",
    String.raw`\frac{5}{6}`,
    " later",
  ]);
});

test("Copy as writes the three plain-text formats and pastes the parenthesis form back", async ({ page }) => {
  const composer = await seed(page);
  await composer.click({ button: "right", position: { x: 12, y: 16 } });
  await expect(page.getByRole("menuitem", { name: "Copy as", exact: true })).toBeDisabled();
  await page.keyboard.press("Escape");

  await page.keyboard.press("Control+a");
  await composer.click({ button: "right" });
  const copy = page.getByRole("menuitem", { name: "Copy", exact: true });
  const copyAs = page.getByRole("menuitem", { name: "Copy as", exact: true });
  const paste = page.getByRole("menuitem", { name: "Paste", exact: true });
  await expect(copyAs).toBeEnabled();
  const copyBox = await copy.boundingBox();
  const copyAsBox = await copyAs.boundingBox();
  const pasteBox = await paste.boundingBox();
  expect(copyBox && copyAsBox && pasteBox && copyBox.y < copyAsBox.y && copyAsBox.y < pasteBox.y).toBe(true);

  async function choose(format: string) {
    await page.keyboard.press("Control+a");
    await composer.click({ button: "right" });
    await page.getByRole("menuitem", { name: "Copy as", exact: true }).click();
    const submenu = page.locator("[data-menu='copy-as']");
    await expect(submenu.getByRole("menuitem")).toHaveCount(3);
    await expect(submenu.getByRole("menuitem", { name: "$...$ / $$...$$", exact: true })).toBeVisible();
    await expect(submenu.getByRole("menuitem", { name: String.raw`\(...\) / \[...\]`, exact: true })).toBeVisible();
    await expect(submenu.getByRole("menuitem", { name: "Equation LaTeX only", exact: true })).toBeVisible();
    await submenu.locator(`[data-format='${format}']`).click();
  }

  await choose("dollars");
  await expect.poll(() => page.evaluate(() => navigator.clipboard.readText())).toBe(
    String.raw`See $\frac{5}{6}$ later`,
  );
  await choose("parens");
  await expect.poll(() => page.evaluate(() => navigator.clipboard.readText())).toBe(
    String.raw`See \(\frac{5}{6}\) later`,
  );
  await choose("latex");
  await expect.poll(() => page.evaluate(() => navigator.clipboard.readText())).toBe(
    String.raw`\frac{5}{6}`,
  );
  const types = await page.evaluate(async () => (await navigator.clipboard.read())[0].types);
  expect(types).toContain("text/plain");
  expect(types).not.toContain("text/html");

  await choose("parens");
  await expect.poll(() => page.evaluate(() => navigator.clipboard.readText())).toBe(
    String.raw`See \(\frac{5}{6}\) later`,
  );
  await composer.click();
  await page.keyboard.press("End");
  await composer.click({ button: "right" });
  await page.getByRole("menuitem", { name: "Paste", exact: true }).click();
  await expect.poll(() => sources(page)).toEqual([
    "See ",
    String.raw`\frac{5}{6}`,
    " later",
    "See ",
    String.raw`\frac{5}{6}`,
    " later",
  ]);
});
