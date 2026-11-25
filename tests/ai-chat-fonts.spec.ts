import { expect, test } from "@playwright/test";
import { spawnSync } from "node:child_process";
import { pathToFileURL } from "node:url";
import { join } from "node:path";

test.use({
  launchOptions: {
    executablePath: process.env.MATHBRIDGE_CHROMIUM || "/usr/bin/google-chrome",
    args: ["--allow-file-access-from-files"],
  },
});

const reply = [
  String.raw`For $a \neq b$, the quadratic formula gives`,
  "$$",
  String.raw`x = \frac{-b \pm \sqrt{b^2-4ac}}{2a}`,
  "$$",
].join("\n");

test.beforeAll(() => {
  const built = spawnSync("npm", ["run", "build:notepad"], {
    cwd: process.cwd(),
    stdio: "inherit",
  });
  if (built.status !== 0) throw new Error("vite build of the packaged pages failed");
});

test("the built chat page loads KaTeX fonts and renders a not-equal sign", async ({ page }) => {
  await page.addInitScript((text) => {
    (window as unknown as { __eqtxtChatStub?: (user: string) => string }).__eqtxtChatStub = () => text;
  }, reply);
  const pageUrl = pathToFileURL(join(process.cwd(), "dist-notepad/codex-chat.html")).href;
  await page.setViewportSize({ width: 1100, height: 760 });
  await page.goto(pageUrl);
  const composer = page.locator("#composer");
  await composer.click();
  await page.keyboard.type("Solve it.");
  await page.getByRole("button", { name: "Send" }).click();
  const assistant = page.locator(".turn.assistant");
  await expect(assistant).toBeVisible();

  const fonts = await page.waitForFunction(() => {
    const faces = [...document.fonts];
    const named = (family: string) =>
      faces.filter((face) => face.family.replace(/["']/g, "") === family);
    const main = named("KaTeX_Main");
    const math = named("KaTeX_Math");
    if (!main.length || !math.length) return null;
    if (!main.every((face) => face.status === "loaded")) return null;
    if (!math.every((face) => face.status === "loaded")) return null;
    return { main: main.length, math: math.length };
  });
  expect(await fonts.jsonValue()).toEqual({ main: expect.any(Number), math: expect.any(Number) });

  const rendered = await assistant.locator("math-field").evaluateAll((nodes) => {
    const text = nodes.map((node) => node.shadowRoot?.textContent ?? "").join("\n");
    const directory = (
      customElements.get("math-field") as { fontsDirectory?: string } | undefined
    )?.fontsDirectory;
    return {
      directory,
      href: window.location.href,
      neq: text.includes("\uE020"),
      pm: text.includes("\u00B1"),
      sqrt: text.includes("\u221A"),
    };
  });
  expect(rendered.directory).toBe(new URL("./fonts/", rendered.href).href);
  expect(rendered.neq).toBe(true);
  expect(rendered.pm).toBe(true);
  expect(rendered.sqrt).toBe(true);
  await expect(assistant.locator("math-field").first()).toHaveJSProperty("readOnly", true);

  await page.screenshot({
    path: "/cursor/stores/self/artifacts/eqtxt-codex-chat-fonts.png",
  });
});
