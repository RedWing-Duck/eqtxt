import { test, expect } from "@playwright/test";
import { evidencePath } from "./evidence.mjs";

test.use({ headless: true });

test("edited equation stays coherent and a missing key does not invent a reply", async ({
  page,
}) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto("/chat");
  await expect(page.locator("#exchange-badge")).toHaveText("No API key");
  await expect(page.getByLabel("Equation structure")).toBeVisible();
  await expect(page.getByLabel("Equation placement")).toBeVisible();
  await expect(page.getByRole("button", { name: "Insert equation" })).toBeVisible();
  await expect(page.locator(".touch-math-tools")).toHaveCount(1);
  await page.getByRole("button", { name: "Insert equation" }).click();
  const field = page.locator("#composer math-field");
  await expect(field).toBeFocused();
  await page.keyboard.press("Control+a");
  await page.keyboard.type("3/4");
  await expect.poll(() => field.evaluate((element: any) => element.value)).toContain("frac");
  const edited = await field.evaluate((element: any) => element.value as string);
  await page.getByRole("button", { name: "Send message" }).click();
  await expect(page.locator("article")).toHaveCount(1);
  await expect(page.locator('[data-author="assistant"]')).toHaveCount(0);
  const sent = await page.locator("article").evaluate((element: any) => {
    const run = element.document.blocks[0].runs.find((item: any) => item.kind === "math");
    return run.source as string;
  });
  expect(sent).toBe(edited);
  const equation = page.locator("article .sent-equation");
  await expect(equation).toHaveCount(1);
  await expect(equation).not.toHaveText("[Equation unavailable]");
  await expect(equation).toHaveAttribute("aria-label", /.+/);
  await expect(page.locator("#exchange-note")).toContainText("OPENAI_API_KEY");
  await expect(page.locator("#exchange-note")).toContainText("No provider request was sent");
  await expect(page.locator("#exchange-note")).toHaveAttribute("data-live", "false");
  await page.getByRole("button", { name: "Insert equation" }).click();
  await page.keyboard.press("Control+a");
  await page.keyboard.type("x^2");
  await expect
    .poll(() =>
      page.locator("#composer").evaluate((element: any) => {
        const run = element.document.blocks
          .flatMap((block: any) => block.runs)
          .find((item: any) => item.kind === "math");
        return run?.source as string;
      }),
    )
    .toContain("x");
  expect(
    await page.locator("article").evaluate((element: any) => {
      const run = element.document.blocks[0].runs.find((item: any) => item.kind === "math");
      return run.source as string;
    }),
  ).toBe(sent);
  await page.locator("#composer math-field").click({ button: "right" });
  await expect(
    page.getByRole("menuitem", { name: "Insert fraction", exact: true }),
  ).toBeVisible();
  await page.keyboard.press("Escape");
  await page.screenshot({ path: evidencePath("math-exchange-non-live.png") });
  expect(errors).toEqual([]);
});
