import { chromium, expect, test } from "@playwright/test";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const extension = fileURLToPath(new URL("../versions/2-browser-extension/dist/", import.meta.url));

test.beforeAll(() => {
  execFileSync("npm", ["run", "build:extension"], { stdio: "inherit" });
});

test("inserts a math draft into either host input and cancels with Escape", async ({ baseURL, launchOptions }, testInfo) => {
  const context = await chromium.launchPersistentContext(testInfo.outputPath("profile"), {
    channel: "chromium",
    ignoreDefaultArgs: ["--disable-extensions"],
    headless: true,
    env: launchOptions.env,
    args: [`--disable-extensions-except=${extension}`, `--load-extension=${extension}`],
  });
  try {
    const page = context.pages()[0];
    await page.goto(new URL("/tests/fixtures/extension.html", baseURL).href);
    await expect(page.getByRole("textbox", { name: "Editable chat" })).toBeVisible();
    const launcher = page.getByRole("button", { name: "fx", exact: true });
    const dialog = page.getByRole("dialog", { name: "EQtxt" });
    const expected = "Solve $x+1$";

    for (const name of ["Editable chat", "Textarea chat"]) {
      const input = page.getByRole("textbox", { name });
      await input.focus();
      await expect(launcher).toBeVisible();
      await launcher.click();
      await expect(dialog.locator(".composer")).toBeFocused();
      await page.keyboard.type("Solve ");
      await page.keyboard.press("Control+m");
      await page.keyboard.type("x+1");
      await dialog.getByRole("button", { name: "Insert draft" }).click();
      await expect(dialog).toBeHidden();
      if (name === "Textarea chat") await expect(input).toHaveValue(expected);
      else await expect(input).toHaveText(expected);
      await expect(page.getByLabel("Last input")).toHaveText(expected);
    }

    const textarea = page.getByRole("textbox", { name: "Textarea chat" });
    await launcher.click();
    await page.keyboard.type("Discard this");
    await page.keyboard.press("Control+m");
    await page.keyboard.type("y");
    await page.keyboard.press("Escape");
    await expect(dialog).toBeHidden();
    await expect(textarea).toBeFocused();
    await expect(textarea).toHaveValue(expected);
  } finally {
    await context.close();
  }
});
