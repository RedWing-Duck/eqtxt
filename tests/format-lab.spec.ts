import { test, expect } from "@playwright/test";
import { evidencePath } from "./evidence.mjs";
test.use({
  headless: true,
  permissions: ["clipboard-read", "clipboard-write"],
});
test("Format Lab mixed-message HTML round trip, explicit commit and independent mathematical edit", async ({
  page,
}) => {
  const errors: string[] = [];
  const requests: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("request", (r) => requests.push(r.url()));
  await page.goto("/");
  expect(requests.some((url) => url.includes("cortex"))).toBe(false);
  const a = page.getByRole("region", { name: "Chat A", exact: true });
  const b = page.getByRole("region", { name: "Chat B", exact: true });
  await a.getByLabel("Message prose").fill("Before ");
  await a.getByRole("button", { name: "Insert equation" }).click();
  await a.getByLabel("Message prose").last().fill(" after");
  await a.getByRole("button", { name: "Send in Chat A" }).click();
  await a
    .locator("article")
    .getByRole("button", { name: "Select message" })
    .click();
  await page.getByRole("button", { name: "Open Format Lab" }).click();
  const lab = page.getByRole("region", { name: "Format Lab", exact: true });
  await expect(lab.getByLabel("Format Lab format")).toBeVisible({
    timeout: 15000,
  });
  expect(requests.some((url) => url.includes("cortex"))).toBe(false);
  await lab.getByLabel("Format Lab format").selectOption("html");
  await lab
    .getByRole("button", { name: "Export selected", exact: true })
    .click();
  const html = await lab.getByLabel("Format output").inputValue();
  expect(html).toContain("<math xmlns=");
  expect(html).toContain("data-mathbridge-session");
  const downloadPromise = page.waitForEvent("download");
  await lab.getByRole("button", { name: "Download format output" }).click();
  expect((await downloadPromise).suggestedFilename()).toBe("mathbridge.html");
  await lab.getByLabel("Format input", { exact: true }).fill(html);
  await lab
    .getByRole("button", { name: "Preview import", exact: true })
    .click();
  await expect(
    lab.getByLabel("Format import preview").locator("math-field"),
  ).toHaveCount(1);
  await expect(b.locator("article")).toHaveCount(0);
  await lab.getByRole("button", { name: "Inspect recovered equation" }).click();
  await expect(lab.getByLabel("Recovered source")).toHaveValue(
    String.raw`\frac{1}{2}`,
  );
  await lab.getByLabel("Format import chat").selectOption("B");
  await lab
    .getByRole("button", { name: "Import into chat", exact: true })
    .click();
  await expect(b.locator("article .run")).toHaveCount(3);
  const mf = b.locator("article math-field");
  await mf.evaluate((e: HTMLElement) => e.focus());
  await expect(mf).toBeFocused();
  await page.keyboard.press("Control+a");
  await page.keyboard.type("3/4");
  await b
    .locator("article")
    .getByRole("button", { name: "Inspect equation" })
    .click();
  await expect(page.getByLabel("Exact stored LaTeX source")).toHaveValue(
    String.raw`\frac34`,
  );
  await a
    .locator("article")
    .getByRole("button", { name: "Inspect equation" })
    .click();
  await expect(page.getByLabel("Exact stored LaTeX source")).toHaveValue(
    String.raw`\frac{1}{2}`,
  );
  await expect(
    a.locator("article").getByLabel("Message prose").first(),
  ).toHaveValue("Before ");
  await page.screenshot({
    path: evidencePath("format-lab-desktop.png"),
    fullPage: true,
  });
  await page.setViewportSize({ width: 390, height: 844 });
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
  await page.screenshot({
    path: evidencePath("format-lab-mobile.png"),
    fullPage: true,
  });
  expect(errors).toEqual([]);
});

test("Format Lab exposes all imports, source previews, safe failures and stale-preview protection", async ({
  page,
}) => {
  const remote: string[] = [];
  page.on("request", (r) => {
    if (
      !r.url().startsWith("http://127.0.0.1:5173") &&
      !r.url().startsWith("data:")
    )
      remote.push(r.url());
  });
  await page.goto("/");
  await page.getByRole("button", { name: "Open Format Lab" }).click();
  const lab = page.getByRole("region", { name: "Format Lab", exact: true });
  for (const [format, input, source] of [
    [
      "mathml",
      '<math xmlns="http://www.w3.org/1998/Math/MathML"><mfrac><mn>1</mn><mn>2</mn></mfrac></math>',
      String.raw`\frac{1}{2}`,
    ],
    ["mathjson", '["Divide",1,2]', String.raw`\frac{1}{2}`],
    ["markdown", String.raw`Before $x^2$ after`, "x^2"],
  ]) {
    await lab.getByLabel("Format Lab format").selectOption(format);
    await lab.getByLabel("Format input", { exact: true }).fill(input);
    await lab
      .getByRole("button", { name: "Preview import", exact: true })
      .click();
    await expect(
      lab.getByRole("button", { name: "Import into chat", exact: true }),
    ).toBeEnabled({ timeout: 30000 });
    await lab
      .getByRole("button", { name: "Inspect recovered equation" })
      .click();
    await expect(lab.getByLabel("Recovered source")).toHaveValue(source);
    if (format === "mathjson")
      expect(
        await page.evaluate(
          () => (customElements.get("math-field") as any).computeEngine,
        ),
      ).toBeNull();
    await lab.getByLabel("Format input", { exact: true }).fill("changed");
    await expect(
      lab.getByRole("button", { name: "Import into chat", exact: true }),
    ).toBeDisabled();
  }
  await lab.getByLabel("Format Lab format").selectOption("html");
  await lab.getByLabel("Upload format input").setInputFiles({
    name: "unsafe.html",
    mimeType: "text/html",
    buffer: Buffer.from(
      '<img src="https://invalid.invalid/x" onerror="alert(1)">',
    ),
  });
  await expect(lab.getByLabel("Format input", { exact: true })).toHaveValue(
    /<img/,
  );
  await lab
    .getByRole("button", { name: "Preview import", exact: true })
    .click();
  await expect(lab.getByLabel("Format conversion report")).toContainText(
    "UNSAFE_HTML",
  );
  await expect(
    lab.getByRole("button", { name: "Import into chat", exact: true }),
  ).toBeDisabled();
  await expect(page.locator("article")).toHaveCount(0);
  expect(remote).toEqual([]);
});
test("controlled HTML export renders with native MathML and no external resources", async ({
  page,
  context,
}) => {
  await page.goto("/");
  const a = page.getByRole("region", { name: "Chat A", exact: true });
  await a.getByLabel("Message prose").fill("Before ");
  await a.getByRole("button", { name: "Insert equation" }).click();
  await a.getByLabel("Message prose").last().fill(" after");
  await a.getByRole("button", { name: "Send in Chat A" }).click();
  await a
    .locator("article")
    .getByRole("button", { name: "Select message" })
    .click();
  await page.getByRole("button", { name: "Open Format Lab" }).click();
  const lab = page.getByRole("region", { name: "Format Lab", exact: true });
  await expect(lab.getByLabel("Format Lab format")).toBeVisible({
    timeout: 15000,
  });
  await lab
    .getByRole("button", { name: "Export selected", exact: true })
    .click();
  await expect(lab.getByLabel("Format conversion report")).toContainText(
    "UNSUPPORTED_CONVERSION",
  );
  await lab.getByLabel("Format Lab format").selectOption("html");
  await lab
    .getByRole("button", { name: "Export selected", exact: true })
    .click();
  const html = await lab.getByLabel("Format output").inputValue();
  const viewer = await context.newPage();
  const requests: string[] = [];
  viewer.on("request", (r) => requests.push(r.url()));
  // Only our controlled encoder output is mounted; external imported HTML is never mounted.
  await viewer.setContent(html);
  await expect(viewer.locator("math mfrac")).toBeVisible();
  await viewer.screenshot({
    path: evidencePath("exported-html-native.png"),
    fullPage: true,
  });
  expect(requests).toEqual([]);
  await viewer.close();
});
