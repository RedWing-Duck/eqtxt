import { test, expect } from "@playwright/test";
import { existsSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { evidencePath } from "./evidence.mjs";
import { decodeDocx, inspectDocx } from "../src/documents";
test.use({
  headless: true,
  permissions: ["clipboard-read", "clipboard-write"],
});
const fixture = join(
  process.cwd(),
  "tests/fixtures/stage3-9/synthetic-fraction.docx",
);
test("Interop imports synthetic OMML DOCX, preserves layout intent, edits native math and exports independent DOCX", async ({
  page,
}) => {
  test.skip(
    !existsSync(fixture),
    "synthetic-fraction.docx was excluded from the import snapshot and was not regenerated",
  );
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto("/interop");
  await page.getByLabel("Open document").setInputFiles(fixture);
  await expect(page.getByLabel("Recognition report")).toContainText(
    '"equations": 1',
  );
  await expect(
    page.getByRole("button", { name: "Prepare export", exact: true }),
  ).toBeDisabled();
  const original = await page
    .locator(".document-preview")
    .evaluate((e) => (e as any).document);
  const source = await page.getByLabel("Current LaTeX source").inputValue();
  await page.getByLabel("Equation layout").selectOption("display");
  await expect(page.getByLabel("Current LaTeX source")).toHaveValue(source);
  expect(
    await page
      .locator(".document-preview")
      .evaluate(
        (e) => (e as any).document.chats.A[0].blocks[0].runs[1].metadata,
      ),
  ).toEqual(original.chats.A[0].blocks[0].runs[1].metadata);
  await page
    .getByRole("button", { name: "Use recovered document", exact: true })
    .click();
  const mf = page.locator(".document-preview math-field");
  await mf.evaluate((e: HTMLElement) => e.focus());
  await expect(mf).toBeFocused();
  await page.keyboard.press("Control+a");
  await page.keyboard.type("3/4");
  await expect(page.getByLabel("Current LaTeX source")).toHaveValue(
    String.raw`\frac34`,
  );
  await page.getByLabel("Export format").selectOption("docx");
  await page
    .getByRole("button", { name: "Prepare export", exact: true })
    .click();
  await expect(page.getByLabel("Export preview")).toHaveValue(/native OMML/);
  const downloadPromise = page.waitForEvent("download");
  await page
    .getByRole("button", { name: "Download export", exact: true })
    .click();
  const download = await downloadPromise;
  const path = evidencePath("browser-edited.docx");
  await download.saveAs(path);
  const bytes = new Uint8Array(await readFile(path)),
    doc = decodeDocx(bytes);
  const runs = doc.chats.A.flatMap((m) => m.blocks.flatMap((b) => b.runs));
  const math = runs.filter((r) => r.kind === "math");
  expect(math).toHaveLength(1);
  expect(math[0].source).toBe(String.raw`\frac{3}{4}`);
  expect(math[0].mode).toBe("display");
  const xml = new TextDecoder().decode(
    inspectDocx(bytes).parts.get("word/document.xml"),
  );
  expect(xml).toContain("<m:f>");
  expect(xml).toContain("<m:oMathPara>");
  expect(xml).not.toContain("<w:drawing");
  expect(xml).not.toContain("\\frac");
  await page.getByLabel("Open document").setInputFiles(path);
  await expect(page.getByLabel("Current LaTeX source")).toHaveValue(
    String.raw`\frac{3}{4}`,
  );
  await expect(page.getByLabel("Equation layout")).toHaveValue("display");
  await page.screenshot({
    path: evidencePath("interop-desktop.png"),
    fullPage: true,
  });
  await page.setViewportSize({ width: 390, height: 844 });
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
  await page.screenshot({
    path: evidencePath("interop-mobile.png"),
    fullPage: true,
  });
  expect(errors).toEqual([]);
});
test("Interop reuses explicit source codecs, reports parse versus reconstruction, and retains a good preview on bad documents", async ({
  page,
}) => {
  await page.goto("/interop");
  for (const [name, mime, input] of [
    [
      "test.mml",
      "application/mathml+xml",
      "<math><mfrac><mn>1</mn><mn>2</mn></mfrac></math>",
    ],
    ["test.md", "text/plain", "Before $x^2$ after"],
    ["test.html", "text/html", "<p>Before <math><mi>x</mi></math> after</p>"],
    ["test.json", "application/json", '["Divide",1,2]'],
  ]) {
    await page
      .getByLabel("Open document")
      .setInputFiles({ name, mimeType: mime, buffer: Buffer.from(input) });
    await expect(page.getByLabel("Recognition report")).toContainText(
      '"equations": 1',
    );
    await expect(page.locator(".document-preview math-field")).toHaveCount(1);
  }
  const before = await page
    .locator(".document-preview")
    .evaluate((e) => (e as any).document);
  await page
    .getByLabel("Open document")
    .setInputFiles({
      name: "bad.docx",
      mimeType: "application/octet-stream",
      buffer: Buffer.from("not zip"),
    });
  await expect(page.locator("p[role=status]")).toContainText(
    /ZIP|DOCX|document/i,
  );
  expect(
    await page
      .locator(".document-preview")
      .evaluate((e) => (e as any).document),
  ).toEqual(before);
  await page
    .getByLabel("External source")
    .fill("The cost is $5 and x^2 is prose.");
  await page
    .getByRole("button", { name: "Inspect source", exact: true })
    .click();
  await expect(page.getByLabel("Recognition report")).toContainText(
    '"reconstructed": false',
  );
  await expect(page.locator(".document-preview math-field")).toHaveCount(0);
});
test("chat does not initialize document codecs; exposed rich MathML clipboard is recognized before plain fallback", async ({
  page,
}) => {
  const requests: string[] = [];
  page.on("request", (r) => requests.push(r.url()));
  await page.goto("/chat");
  await expect(page.locator("#composer")).toBeVisible();
  expect(
    requests.some(
      (u) =>
        u.includes("/src/documents/") ||
        u.includes("/src/interop/") ||
        u.includes("fflate"),
    ),
  ).toBe(false);
  await page.goto("/interop");
  await page.evaluate(async () =>
    navigator.clipboard.write([
      new ClipboardItem({
        "text/html": new Blob(["<p>Rich <math><mi>x</mi></math></p>"], {
          type: "text/html",
        }),
        "text/plain": new Blob(["unrelated plain"], { type: "text/plain" }),
      }),
    ]),
  );
  await page
    .getByRole("button", { name: "Paste / Inspect", exact: true })
    .click();
  await expect(page.getByLabel("Recognition report")).toContainText(
    '"detected": "html"',
  );
  await expect(page.getByLabel("Recognition report")).toContainText(
    '"equations": 1',
  );
  await expect(page.getByLabel("Current LaTeX source")).toHaveValue("x");
});
