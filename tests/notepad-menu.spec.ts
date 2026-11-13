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
  await expect(menu.getByRole("menuitem", { name: "Copy" })).toBeDisabled();
  await expect(menu.getByRole("menuitem", { name: "Paste" })).toBeEnabled();
  await expect(menu.getByRole("menuitem", { name: "Select All" })).toBeEnabled();
  await menu.getByRole("menuitem", { name: "Math", exact: true }).click();
  const math = page.locator("[data-menu='math']");
  await expect(math.getByRole("menuitem", { name: "Insert fraction" })).toBeVisible();
  await expect(math.getByRole("menuitem", { name: "Insert matrix" })).toBeVisible();
  await expect(math.getByRole("menuitem", { name: "Copy equation" })).toBeVisible();
  await page.keyboard.press("Escape");

  await page.locator(".composer-math").click({ button: "right" });
  const equationMenu = page.locator("[data-menu='document']");
  await expect(equationMenu.getByRole("menuitem", { name: "Cut" })).toBeVisible();
  await expect(equationMenu.getByRole("menuitem", { name: "Copy" })).toBeVisible();
  await expect(equationMenu.getByRole("menuitem", { name: "Paste" })).toBeVisible();
  await expect(equationMenu.getByRole("menuitem", { name: "Select All" })).toBeVisible();
  await equationMenu.getByRole("menuitem", { name: "Math", exact: true }).click();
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
