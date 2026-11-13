import { expect, test } from "@playwright/test";

test.use({ permissions: ["clipboard-read", "clipboard-write"] });

const sample = [
  "Einstein wrote $E=mc^2$ in 1905.",
  "A ratio is $\\frac{a}{b}$.",
  "",
  "$$",
  "\\int_0^1 x^2\\,dx = \\frac13",
  "$$",
  "That is the whole note.",
].join("\n");

async function openFresh(page: import("@playwright/test").Page) {
  await page.addInitScript(() => localStorage.removeItem("eqtxt-notepad-v1"));
  await page.goto("/notepad.html");
  return page.locator("#composer");
}

function sources(page: import("@playwright/test").Page) {
  return page.locator("#composer").evaluate((node) => {
    const composer = node as {
      document: {
        blocks: Array<{
          runs: Array<{ kind: string; text?: string; source?: string; mode?: string }>;
        }>;
      };
    };
    return composer.document.blocks.map((block) =>
      block.runs.map((run) =>
        run.kind === "text" ? run.text ?? "" : `${run.mode}:${run.source ?? ""}`,
      ),
    );
  });
}

test("opening the page does not import the clipboard", async ({ page }) => {
  const composer = await openFresh(page);
  await page.evaluate(() => navigator.clipboard.writeText("sentinel-launch"));
  await page.reload();
  await expect(composer).not.toContainText("sentinel-launch");
  await expect.poll(() => sources(page)).toEqual([[""]]);
  await composer.click();
  await page.keyboard.press("Control+v");
  await expect(composer).toContainText("sentinel-launch");
});

test("a pasted Gemini-style note becomes prose and editable equations", async ({ page }) => {
  const composer = await openFresh(page);
  await page.evaluate((text) => navigator.clipboard.writeText(text), sample);
  await composer.click();
  await page.keyboard.press("Control+v");
  await expect.poll(() => sources(page)).toEqual([
    ["Einstein wrote ", "inline:E=mc^2", " in 1905."],
    ["A ratio is ", "inline:\\frac{a}{b}", "."],
    ["display:\\int_0^1 x^2\\,dx = \\frac13"],
    ["That is the whole note."],
  ]);
  await expect(composer.locator("math-field")).toHaveCount(3);
});

test("HTML from a web copy converts dollar math and leaves our own format alone", async ({ page }) => {
  const composer = await openFresh(page);
  await page.evaluate(async () => {
    await navigator.clipboard.write([
      new ClipboardItem({
        "text/html": new Blob(["<p>Energy $E=mc^2$ today.</p>"], { type: "text/html" }),
        "text/plain": new Blob(["ignored $z$"], { type: "text/plain" }),
      }),
    ]);
  });
  await composer.click();
  await page.keyboard.press("Control+v");
  await expect.poll(() => sources(page)).toEqual([["Energy ", "inline:E=mc^2", " today."]]);
});
