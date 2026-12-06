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

test("foreign HTML with a link and an image uses the plain-text copy", async ({ page }) => {
  const composer = await openFresh(page);
  const plain = "See $E=mc^2$ and $\\frac{a}{b}$.";
  const html =
    '<p>See <a href="https://example.com">$E=mc^2$</a> and <img src="https://example.com/x.png" alt="ratio">.</p>';
  await page.evaluate(
    async ({ plain, html }) => {
      await navigator.clipboard.write([
        new ClipboardItem({
          "text/html": new Blob([html], { type: "text/html" }),
          "text/plain": new Blob([plain], { type: "text/plain" }),
        }),
      ]);
    },
    { plain, html },
  );
  await composer.click();
  await page.keyboard.press("Control+v");
  await expect.poll(() => sources(page)).toEqual([
    ["See ", "inline:E=mc^2", " and ", "inline:\\frac{a}{b}", "."],
  ]);
  await expect(page.locator("p.chat-status")).toContainText("Pasted text");
  await expect(composer.locator("a, img")).toHaveCount(0);
});

test("a KaTeX annotation becomes an equation and the rendered glyphs do not", async ({ page }) => {
  const composer = await openFresh(page);
  const html = [
    "<p>Energy ",
    '<span class="katex">',
    '<span class="katex-mathml"><math><semantics><mrow><mi>E</mi><mo>=</mo><mi>m</mi><msup><mi>c</mi><mn>2</mn></msup></mrow>',
    '<annotation encoding="application/x-tex">E=mc^2</annotation>',
    "</semantics></math></span>",
    '<span class="katex-html" aria-hidden="true">E=mc2</span>',
    "</span> today.</p>",
  ].join("");
  await page.evaluate(
    async (html) => {
      await navigator.clipboard.write([
        new ClipboardItem({
          "text/html": new Blob([html], { type: "text/html" }),
          "text/plain": new Blob(["Energy E=mc2 today."], { type: "text/plain" }),
        }),
      ]);
    },
    html,
  );
  await composer.click();
  await page.keyboard.press("Control+v");
  await expect.poll(() => sources(page)).toEqual([["Energy ", "inline:E=mc^2", " today."]]);
  await expect(composer.locator("math-field")).toHaveCount(1);
});

test("a data-latex attribute is preferred over the visible fraction glyphs", async ({ page }) => {
  const composer = await openFresh(page);
  await page.evaluate(async () => {
    const html = '<p>Ratio <span data-latex="\\frac{a}{b}">a/b</span>.</p>';
    await navigator.clipboard.write([
      new ClipboardItem({
        "text/html": new Blob([html], { type: "text/html" }),
        "text/plain": new Blob(["Ratio a/b."], { type: "text/plain" }),
      }),
    ]);
  });
  await composer.click();
  await page.keyboard.press("Control+v");
  await expect.poll(() => sources(page)).toEqual([["Ratio ", "inline:\\frac{a}{b}", "."]]);
});

test("HTML that has no usable text and no plain flavor reports a paste failure", async ({ page }) => {
  const composer = await openFresh(page);
  await page.evaluate(async () => {
    await navigator.clipboard.write([
      new ClipboardItem({
        "text/html": new Blob(
          ['<img src="https://example.com/x.png" alt="">'],
          { type: "text/html" },
        ),
      }),
    ]);
  });
  await composer.click();
  await page.keyboard.press("Control+v");
  await expect(page.locator("p.chat-status")).toContainText("Paste failed");
  await expect.poll(() => sources(page)).toEqual([[""]]);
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

for (const [name, display] of [["dollar", "$$x^2$$"], ["bracket", String.raw`\[x^2\]`]]) {
  test(`HTML paste keeps one paragraph break after a ${name} display`, async ({ page }) => {
    for (const count of [2, 3, 4]) {
      for (const title of ["", ' title="data-mathbridge-clipboard"']) {
        const composer = await openFresh(page);
        // The marker in a title exercises safe HTML extraction without a native carrier.
        const html = `<p>Before</p><p>${display}</p>${"<br>".repeat(count - 1)}<p${title}>After</p>`;
        await composer.evaluate((node, html) => {
          const data = new DataTransfer();
          data.setData("text/html", html);
          data.setData("text/plain", "unused fallback");
          node.dispatchEvent(new KeyboardEvent("keydown", { key: "v", ctrlKey: true, bubbles: true }));
          node.dispatchEvent(new ClipboardEvent("paste", { clipboardData: data, bubbles: true }));
        }, html);
        await expect.poll(() => sources(page)).toEqual([["Before"], ["display:x^2"], ["After"]]);
        await expect(composer.locator(".composer-math.display + br[data-placeholder]"))
          .toHaveCSS("display", "none");
      }
    }
  });
}

test("a ChatGPT paste with stripped display brackets becomes two equations", async ({ page }) => {
  const composer = await openFresh(page);
  const rawFirst = String.raw`\mathcal L_{\rm kin}=\frac12\partial_\mu\varphi\partial^\mu\varphi`;
  const rawSecond = [
    String.raw`\mathcal L_{\rm kin}=`,
    String.raw`-\frac{a_0^2}{8\pi G}`,
    String.raw`\mathcal F\left(\frac{(\partial\varphi)^2}{a_0^2}\right)`,
  ].join("\n");
  const first = rawFirst.replaceAll(String.raw`_{\rm kin}`, String.raw`_{\mathrm{kin}}`);
  const second = rawSecond.replaceAll(String.raw`_{\rm kin}`, String.raw`_{\mathrm{kin}}`);
  const text = [
    "Original:",
    "[",
    rawFirst,
    "]",
    "Proposed replacement:",
    "[",
    ...rawSecond.split("\n"),
    "]",
    "With weak-field behavior:",
  ].join("\n");
  const html = `<p>Original:</p><p><a href="https://example.com">[</a></p><p>${rawFirst}</p><p>]</p>`;
  await page.evaluate(
    async ({ text, html }) => {
      await navigator.clipboard.write([
        new ClipboardItem({
          "text/html": new Blob([html], { type: "text/html" }),
          "text/plain": new Blob([text], { type: "text/plain" }),
        }),
      ]);
    },
    { text, html },
  );
  await composer.click();
  await page.keyboard.press("Control+v");
  await expect.poll(() => sources(page)).toEqual([
    ["Original:"],
    [`display:${first}`],
    ["Proposed replacement:"],
    [`display:${second}`],
    ["With weak-field behavior:"],
  ]);
  await expect(composer.locator("math-field")).toHaveCount(2);
  await expect(composer.locator("a")).toHaveCount(0);
});
