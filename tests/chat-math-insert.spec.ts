import { expect, test } from "@playwright/test";

test("right-click Math in the chat input inserts an empty equation ready to type", async ({ page }) => {
  await page.goto("/versions/3-chat/index.html");
  const composer = page.locator("#composer");
  await composer.click();
  await page.keyboard.type("See ");
  await composer.click({ button: "right" });
  await page.getByRole("menuitem", { name: "Math", exact: true }).click();
  await expect(page.locator("[data-menu='math']")).toBeHidden();
  const field = composer.locator("math-field");
  await expect(field).toHaveCount(1);
  await expect(field).toBeFocused();
  await page.keyboard.type("x");
  await expect.poll(() => field.evaluate((node) => (node as { value: string }).value)).toBe("x");
});
