import { expect, test, type Page } from "@playwright/test";

test.use({ permissions: ["clipboard-read", "clipboard-write"], viewport: { width: 420, height: 360 } });

async function seed(page: Page) {
  await page.addInitScript(() => localStorage.removeItem("eqtxt-notepad-v1"));
  await page.goto("/notepad.html");
  const composer = page.locator("#composer");
  await composer.click();
  await page.keyboard.type("See ");
  await page.getByRole("button", { name: "Insert power" }).click();
  await page.keyboard.press("Escape");
  await page.keyboard.type(" later");
  return composer;
}

test("More math options stays inside a small window and can be reached from the keyboard", async ({ page }) => {
  await seed(page);
  const equation = page.locator(".composer-math");
  await equation.evaluate((node) => node.scrollIntoView({ block: "end", inline: "nearest" }));
  await equation.click({ button: "right" });
  const documentMenu = page.locator("[data-menu='document']");
  await expect(documentMenu).toBeVisible();
  await page.getByRole("menuitem", { name: "More math options", exact: true }).click();
  const math = page.locator("[data-menu='math']");
  await math.getByRole("menuitem", { name: "More mathematical tools" }).click();
  const viewport = page.viewportSize()!;
  const panel = await math.boundingBox();
  expect(panel).toBeTruthy();
  expect(panel!.x).toBeGreaterThanOrEqual(0);
  expect(panel!.y).toBeGreaterThanOrEqual(0);
  expect(panel!.x + panel!.width).toBeLessThanOrEqual(viewport.width + 1);
  expect(panel!.y + panel!.height).toBeLessThanOrEqual(viewport.height + 1);

  const items = math.getByRole("menuitem");
  const count = await items.count();
  expect(count).toBeGreaterThan(8);
  await items.first().focus();
  for (let i = 0; i < count; i++) {
    const box = await items.nth(i).boundingBox();
    expect(box, `item ${i} before focus`).toBeTruthy();
    await items.nth(i).focus();
    const visible = await items.nth(i).boundingBox();
    expect(visible!.y).toBeGreaterThanOrEqual(-1);
    expect(visible!.y + visible!.height).toBeLessThanOrEqual(viewport.height + 1);
    expect(visible!.x).toBeGreaterThanOrEqual(-1);
    expect(visible!.x + visible!.width).toBeLessThanOrEqual(viewport.width + 1);
  }
  await items.first().focus();
  await page.keyboard.press("End");
  const last = await items.nth(count - 1).boundingBox();
  expect(last!.y + last!.height).toBeLessThanOrEqual(viewport.height + 1);
});
