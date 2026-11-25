import { expect, test } from "@playwright/test";
import { spawnSync } from "node:child_process";
import { pathToFileURL } from "node:url";
import { join } from "node:path";

test.use({
  launchOptions: {
    executablePath: process.env.MATHBRIDGE_CHROMIUM || "/usr/bin/google-chrome",
    args: ["--allow-file-access-from-files"],
  },
  permissions: ["clipboard-read", "clipboard-write"],
});

const multi = [
  "$$",
  "\\boxed{",
  "\\displaystyle",
  "\\lim_{\\mathrm{FUTURE} \\to \\infty}",
  "\\frac{",
  "\\displaystyle \\int_{\\mathrm{WELCOME}}^{\\mathrm{TO}}",
  "\\sqrt{\\frac{x^2 + \\mathrm{THE}}{x + 1}} \\, dx",
  "}{",
  "\\displaystyle \\sum_{n=1}^{\\infty} \\frac{1}{n^2}",
  "}",
  "}",
  "$$",
].join("\n");

const blank = multi.replaceAll("\n", "\n\n");
const one =
  "$$\\boxed{\\displaystyle\\lim_{\\mathrm{FUTURE}\\to\\infty}\\frac{\\displaystyle\\int_{\\mathrm{WELCOME}}^{\\mathrm{TO}}\\sqrt{\\frac{x^2+\\mathrm{THE}}{x+1}}\\,dx}{\\displaystyle\\sum_{n=1}^{\\infty}\\frac{1}{n^2}}}$$";

test.beforeAll(() => {
  const built = spawnSync("npm", ["run", "build:notepad"], { cwd: process.cwd(), stdio: "inherit" });
  if (built.status !== 0) throw new Error("vite build of the packaged pages failed");
});

test("both welcome formulas render as one boxed display equation", async ({ page }) => {
  await page.addInitScript((text) => {
    (window as unknown as { __eqtxtChatStub?: () => string }).__eqtxtChatStub = () => text;
  }, ["Multiline.", multi, "Blank lines.", blank, "One line.", one].join("\n\n"));
  await page.setViewportSize({ width: 1100, height: 1100 });
  await page.goto(pathToFileURL(join(process.cwd(), "dist-notepad/codex-chat.html")).href);
  await page.locator("#composer").click();
  await page.keyboard.type("Show it.");
  await page.getByRole("button", { name: "Send" }).click();
  const fields = page.locator(".turn.assistant math-field");
  await expect(fields).toHaveCount(3);
  const layout = await fields.evaluateAll((nodes) =>
    nodes.map((node) => {
      const field = node as HTMLElement & { value: string };
      const root = node.shadowRoot!;
      const host = node.getBoundingClientRect();
      const lines = [...root.querySelectorAll(".ML__frac-line, .ML__sqrt-line")].map((line) => {
        const box = line.getBoundingClientRect();
        return { kind: line.className.includes("sqrt") ? "sqrt" : "frac", y: box.y - host.y, w: box.width };
      });
      const sqrt = lines.find((line) => line.kind === "sqrt")!;
      const inner = lines.filter((line) => line.kind === "frac").sort((a, b) => b.w - a.w);
      return {
        value: field.value,
        errors: root.querySelectorAll(".ML__error").length,
        fix: !!root.querySelector("[data-eqtxt-layout]"),
        sqrt: sqrt.y,
        main: inner[0].y,
        inner: inner[1].y,
      };
    }),
  );
  for (const item of layout) {
    expect(item.errors).toBe(0);
    expect(item.fix).toBe(true);
    expect(item.value).toContain("\\boxed{");
    expect(item.value).toContain("\\mathrm{FUTURE}");
    expect(item.value).toContain("\\mathrm{WELCOME}");
    expect(item.value).toContain("\\mathrm{TO}");
    expect(item.value).toContain("\\mathrm{THE}");
    expect(item.sqrt).toBeLessThan(item.inner);
    expect(item.inner).toBeLessThan(item.main);
  }
  await page.screenshot({
    path: "/cursor/stores/self/artifacts/eqtxt-welcome-chat-reply-after.png",
    fullPage: true,
  });

  await page.evaluate((text) => navigator.clipboard.writeText(text), one);
  await page.locator("#composer").click();
  await page.keyboard.press("Control+v");
  await expect(page.locator("#composer math-field")).toHaveCount(1);
  expect(
    await page.locator("#composer math-field").evaluate((node) => (node as HTMLElement & { value: string }).value),
  ).toContain("\\boxed{");
  await page.screenshot({
    path: "/cursor/stores/self/artifacts/eqtxt-welcome-chat-input-after.png",
    fullPage: true,
  });

  await page.goto(pathToFileURL(join(process.cwd(), "dist-notepad/notepad.html")).href);
  await page.locator("#composer").click();
  await page.evaluate((text) => navigator.clipboard.writeText(text), `${multi}\n\n${one}`);
  await page.keyboard.press("Control+v");
  await expect(page.locator("#composer math-field")).toHaveCount(2);
  await page.screenshot({
    path: "/cursor/stores/self/artifacts/eqtxt-welcome-notepad-after.png",
    fullPage: true,
  });
});
