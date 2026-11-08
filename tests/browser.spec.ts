import { evidencePath } from "./evidence.mjs";
import { test, expect } from "@playwright/test";
test("complete Phase 0 workflow", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto("/");
  const a = page.getByRole("region", { name: "Chat A", exact: true });
  const b = page.getByRole("region", { name: "Chat B", exact: true });
  await a.getByLabel("Message prose").fill("The error is ");
  await a.getByRole("button", { name: "Insert equation" }).click();
  await a.getByLabel("Message prose").last().fill(" at this parameter.");
  await a.getByRole("button", { name: "Send in Chat A" }).click();
  const original = a.locator("article");
  await expect(original.locator(".run")).toHaveCount(3);
  await original.getByRole("button", { name: "Select message" }).click();
  await expect(page.getByLabel("ChatGPT text preview")).toHaveValue(
    String.raw`The error is \(\frac{1}{2}\) at this parameter.`,
  );
  await original.getByRole("button", { name: "Transfer to Chat B" }).click();
  const transferred = b.locator("article");
  await expect(transferred.locator(".run")).toHaveCount(3);
  // Real keyboard edit inside MathLive, rather than assigning its stored value.
  await transferred
    .locator("math-field")
    .evaluate((mf: HTMLElement) => mf.focus());
  await expect(transferred.locator("math-field")).toBeFocused();
  await page.keyboard.press("Control+a");
  await page.keyboard.type("3/4");
  await transferred.getByRole("button", { name: "Inspect equation" }).click();
  await expect(page.getByLabel("Exact stored LaTeX source")).toHaveValue(
    String.raw`\frac34`,
  );
  await expect(original.locator("math-field")).toHaveJSProperty(
    "value",
    String.raw`\frac{1}{2}`,
  );
  await transferred.getByLabel("Equation display mode").selectOption("display");
  await expect(page.locator("pre")).toContainText('"mode": "display"');
  await transferred.getByRole("button", { name: "Select message" }).click();
  await page.evaluate(() =>
    Object.defineProperty(navigator, "clipboard", {
      value: { writeText: () => Promise.reject(Error("denied")) },
      configurable: true,
    }),
  );
  await page
    .getByRole("button", { name: "Copy for ChatGPT", exact: true })
    .click();
  await expect(page.locator("p[role=status]")).toContainText(
    "Clipboard unavailable",
  );
  expect(await page.getByLabel("ChatGPT text preview").inputValue()).toContain(
    String.raw`\[`,
  );
  await page.evaluate(() =>
    Object.defineProperty(navigator, "clipboard", {
      value: {
        writeText: async (text: string) => {
          (window as any).__copied = text;
        },
      },
      configurable: true,
    }),
  );
  await page
    .getByRole("button", { name: "Copy for ChatGPT", exact: true })
    .click();
  await expect(page.locator("p[role=status]")).toContainText("Copied text");
  expect(await page.evaluate(() => (window as any).__copied)).toBe(
    await page.getByLabel("ChatGPT text preview").inputValue(),
  );
  const dl = page.waitForEvent("download");
  await page.getByRole("button", { name: "Export .eqtxt" }).click();
  const download = await dl;
  const path = (await download.path())!;
  const fs = await import("node:fs/promises");
  const before = JSON.parse(await fs.readFile(path, "utf8"));
  await page.getByLabel("Import .eqtxt session").setInputFiles(path);
  await expect(page.locator("p[role=status]")).toContainText(
    "imported successfully",
  );
  const dl2 = page.waitForEvent("download");
  await page.getByRole("button", { name: "Export .eqtxt" }).click();
  const after = JSON.parse(
    await fs.readFile((await (await dl2).path())!, "utf8"),
  );
  expect(after).toEqual(before);
  await fs.writeFile(evidencePath("regression-session.eqtxt"), JSON.stringify(after,null,2));
  for (const [content, error] of [
    ["{", "Malformed JSON"],
    [
      JSON.stringify({ format: "mathbridge", version: 99 }),
      "Unsupported schema version",
    ],
  ]) {
    await page.getByLabel("Import .eqtxt session").setInputFiles({
      name: "bad.eqtxt",
      mimeType: "application/json",
      buffer: Buffer.from(content),
    });
    await expect(page.locator("p[role=status]")).toContainText(error);
  }
  await expect(a.locator("article")).toHaveCount(1);
  await expect(b.locator("article")).toHaveCount(1);
  await page.screenshot({ path: evidencePath("regression-desktop.png"), fullPage: true });
  await page.setViewportSize({ width: 390, height: 844 });
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
  await page.screenshot({ path: evidencePath("regression-mobile.png"), fullPage: true });
  expect(errors).toEqual([]);
});

test("corpus renders locally without source normalization", async ({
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
  const { corpus } = await import("./fixtures");
  const { emptySession, message, mathRun, textRun } =
    await import("../src/model");
  const s = emptySession();
  const m = message();
  m.blocks[0].runs = [
    { ...textRun(), text: "Corpus: " },
    ...corpus.map(mathRun),
    { ...textRun(), text: " end." },
  ];
  s.chats.A.push(m);
  await page.getByLabel("Import .eqtxt session").setInputFiles({
    name: "corpus.eqtxt",
    mimeType: "application/json",
    buffer: Buffer.from(JSON.stringify(s)),
  });
  await expect(page.locator("p[role=status]")).toContainText(
    "imported successfully",
  );
  const fields = page.locator("article math-field");
  await expect(fields).toHaveCount(4);
  for (let i = 0; i < 4; i++) {
    await page
      .locator("article")
      .getByRole("button", { name: "Inspect equation" })
      .nth(i)
      .click();
    expect(JSON.parse(await page.locator("pre").innerText()).source).toBe(
      corpus[i],
    );
    await expect(page.getByLabel("Exact stored LaTeX source")).toHaveValue(
      corpus[i],
    );
    await expect(fields.nth(i)).toBeVisible();
  }
  await page.screenshot({ path: evidencePath("regression-corpus.png"), fullPage: true });
  expect(remote).toEqual([]);
});
