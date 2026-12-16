import { expect, test, type Page } from "@playwright/test";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import type { MathfieldElement } from "mathlive";

const fixture = (extension: "md" | "typ") =>
  fileURLToPath(new URL(`./fixtures/notepad/equations.${extension}`, import.meta.url));

async function openFile(page: Page, extension: "md" | "typ") {
  const chooser = page.waitForEvent("filechooser");
  await page.getByRole("button", { name: "Open Word, Markdown, or Typst document", exact: true }).click();
  await (await chooser).setFiles(fixture(extension));
  await expect(page.locator(".chat-status")).toContainText(`Opened equations.${extension}.`);
}

async function downloadBytes(page: Page, format: "md" | "typ" | "txt") {
  const pending = page.waitForEvent("download");
  await page.getByRole("combobox", { name: "Save as" }).selectOption(format);
  const file = await pending;
  expect(file.suggestedFilename()).toBe(`document.${format}`);
  return readFile((await file.path())!);
}

async function download(page: Page, format: "md" | "typ" | "txt") {
  return (await downloadBytes(page, format)).toString("utf8");
}

test.beforeEach(async ({ page }) => {
  await page.goto("/notepad.html");
});

test("open Markdown, edit its math and export current LaTeX to Markdown", async ({ page }) => {
  await openFile(page, "md");
  const equation = page.locator("#composer math-field").first();
  await expect(equation).toHaveJSProperty("value", String.raw`\frac{2}{3}`);
  await equation.click();
  await equation.press("Control+a");
  await equation.press("x");
  await equation.press("Escape");
  await expect(equation).toHaveJSProperty("value", "x");

  const markdown = await download(page, "md");
  expect(markdown).toContain("# Markdown notes");
  expect(markdown).toContain(String.raw`\(x\)`);
  expect(markdown).toContain(String.raw`\sum_{i=1}^{n} i`);
  expect(markdown).not.toContain(String.raw`\frac{2}{3}`);
  expect(await download(page, "txt")).toBe(markdown);
});

test("open Typst as rendered math and save it as Typst", async ({ page }) => {
  await openFile(page, "typ");
  await expect(page.getByRole("heading", { name: "Typst notes" })).toBeVisible();
  const equations = page.locator("#composer math-field");
  await expect(equations).toHaveCount(2);
  await expect(equations.first()).toBeVisible();
  expect(await equations.first().evaluate((field: MathfieldElement) =>
    field.getValue("latex"),
  )).toContain(String.raw`\frac{\alpha}{\beta}`);
  await expect(equations.first().locator(".ML__frac-line")).toBeVisible();

  const typst = await download(page, "typ");
  expect(typst).toContain("= Typst notes");
  expect(typst).toContain("$frac(alpha, beta)$");
  expect(typst).toContain("$ sum_(i = 1)^n sqrt(x_i^2)");
  expect(typst).toContain(String.raw`An unsupported call \$unknown(x)\$ stays literal`);
});

test("a Typst literal is escaped on save and survives an edit, save and reopen round trip", async ({ page }) => {
  await openFile(page, "typ");
  const composer = page.locator("#composer");
  const equations = composer.locator("math-field");
  const literal = composer.getByText("An unsupported call $unknown(x)$ stays literal.");
  await expect(equations).toHaveCount(2);
  await expect(literal).toBeVisible();
  const display = equations.last();
  const original = await display.evaluate((field: MathfieldElement) => field.value);
  expect(original).toContain("x_{i}");
  const edited = original.replace("x_{i}", "x_{j}");
  await display.evaluate((field: MathfieldElement, latex) => {
    field.value = latex;
    field.dispatchEvent(new Event("input", { bubbles: true }));
  }, edited);
  await expect(display).toHaveJSProperty("value", edited);

  const bytes = await downloadBytes(page, "typ");
  const typst = bytes.toString("utf8");
  expect(typst).toContain("$ sum_(i = 1)^n sqrt(x_j^2)");
  expect(typst).toContain(String.raw`An unsupported call \$unknown(x)\$ stays literal`);

  const chooser = page.waitForEvent("filechooser");
  await page.getByRole("button", { name: "Open Word, Markdown, or Typst document", exact: true }).click();
  await (await chooser).setFiles({
    name: "document.typ",
    mimeType: "text/plain",
    buffer: bytes,
  });
  await expect(page.locator(".chat-status")).toContainText("Opened document.typ.");
  await expect(equations).toHaveCount(2);
  await expect(display).toHaveJSProperty("value", edited);
  await expect(literal).toBeVisible();
  expect(await downloadBytes(page, "typ")).toEqual(bytes);
});

for (const format of ["md", "typ"] as const) {
  test(`save text gives the original ${format} source after autosave and reload`, async ({ page }) => {
    await openFile(page, format);
    await expect.poll(() => page.evaluate(() => {
      const stored = localStorage.getItem("eqtxt-notepad-v1");
      return stored && JSON.parse(stored).source?.format;
    })).toBe(format);
    await page.reload();
    await expect(page.locator(".chat-status")).toContainText("Restored the local document.");
    expect(await download(page, "txt")).toBe(await readFile(fixture(format), "utf8"));
  });
}

test("a browser Word round trip saves text as dollar-delimited LaTeX", async ({ page }) => {
  await page.locator("#composer").click();
  await page.keyboard.type("Area ");
  await page.getByRole("button", { name: "Insert power" }).click();
  const pending = page.waitForEvent("download");
  await page.getByRole("button", { name: "Save Word document" }).click();
  const wordFile = await pending;
  expect(wordFile.suggestedFilename()).toBe("document.docx");

  await openFile(page, "md");
  const chooser = page.waitForEvent("filechooser");
  await page.getByRole("button", { name: "Open Word, Markdown, or Typst document", exact: true }).click();
  await (await chooser).setFiles({
    name: wordFile.suggestedFilename(),
    mimeType: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    buffer: await readFile((await wordFile.path())!),
  });
  await expect(page.locator(".chat-status")).toContainText("Opened document.docx.");
  expect(await download(page, "txt")).toMatch(/^Area\s*\$x\^\{?2\}?\$\s*$/);
});

test("print to PDF opens a clean view with rendered math", async ({ page }) => {
  await openFile(page, "typ");
  await page.evaluate(() => {
    window.print = () => document.body.setAttribute("data-print-requested", "true");
  });
  await page.getByRole("combobox", { name: "Save as" }).selectOption("pdf");
  await expect(page.locator("body")).toHaveAttribute("data-print-requested", "true");

  const preview = page.getByRole("dialog", { name: "Print preview" });
  await expect(preview.getByRole("heading", { name: "Typst notes" })).toBeVisible();
  await expect(preview.getByText("The fraction", { exact: false })).toBeVisible();
  await expect(preview.getByRole("math")).toHaveCount(2);
  await expect(preview.locator(".ML__frac-line")).toBeVisible();
  await expect(preview.locator("math-field")).toHaveCount(0);

  await page.emulateMedia({ media: "print" });
  await expect(page.locator(".notepad-frame")).toBeHidden();
  await expect(preview.getByRole("button", { name: "Close print preview" })).toBeHidden();
  await expect(preview.getByRole("math").last()).toBeVisible();
});

for (const event of ["pagehide", "beforeunload"]) {
  test(`notepad saves the latest edit immediately on ${event}`, async ({ page }) => {
    await page.locator("#composer").click();
    await page.clock.install();
    await page.clock.pauseAt(new Date(Date.now() + 1000));
    await page.keyboard.insertText("last edit");
    const [before, after] = await page.evaluate((event) => {
      const read = () => localStorage.getItem("eqtxt-notepad-v1");
      const before = read();
      window.dispatchEvent(new Event(event));
      return [before, read()];
    }, event);
    expect(before ?? "").not.toContain("last edit");
    expect(after).toContain("last edit");
  });
}

test("ribbon heading follows the caret and reopens in Markdown and DOCX", async ({ page }) => {
  const editor = page.locator("#composer");
  await page.locator('input[type="file"]').setInputFiles({
    name: "body.md", mimeType: "text/markdown", buffer: Buffer.from("Body\n\nSection"),
  });
  await editor.getByText("Section").click();
  const heading = page.getByRole("combobox", { name: "Heading" });
  await heading.selectOption("3");
  await expect(editor.getByRole("heading", { level: 3 })).toHaveText("Section");
  await editor.getByText("Body").click();
  await expect(heading).toHaveValue("0");
  await editor.getByText("Section").click();
  await expect(heading).toHaveValue("3");
  const md = await downloadBytes(page, "md");
  const pending = page.waitForEvent("download");
  await page.getByRole("button", { name: "Save Word document" }).click();
  const docx = await readFile((await (await pending).path())!);
  for (const [ext, buffer] of [["md", md], ["docx", docx]] as const) {
    await heading.selectOption("0");
    await expect(editor.getByRole("heading")).toHaveCount(0);
    await page.locator('input[type="file"]').setInputFiles({
      name: "section." + ext, mimeType: "application/octet-stream", buffer,
    });
    await expect(editor.getByRole("heading", { level: 3 })).toHaveText("Section");
    await editor.getByText("Section").click();
    await expect(heading).toHaveValue("3");
  }
});

test("link clicks place the caret, edits retain links and Clear formatting removes all marks", async ({ page }) => {
  const url = page.url();
  await page.locator('input[type="file"]').setInputFiles({
    name: "links.md", mimeType: "text/markdown",
    buffer: Buffer.from("Before [***label***](https://example.org) after"),
  });
  const link = page.locator("#composer").getByRole("link");
  await link.click();
  await expect(page).toHaveURL(url);
  expect(await link.evaluate(node => node.contains(getSelection()?.anchorNode ?? null))).toBe(true);
  await page.keyboard.type("x");
  await expect(link).toContainText("x");
  expect(await download(page, "md")).toContain("](https://example.org)");
  await link.click();
  await page.getByRole("button", { name: "Clear formatting" }).click();
  await expect(link).toHaveCount(0);
  const text = (await page.locator("#composer").innerText()).trimEnd();
  expect(await download(page, "md")).toBe(text);
  expect(await download(page, "txt")).toBe(text);
});

async function wordBytes(page: Page) {
  const pending = page.waitForEvent("download");
  await page.getByRole("button", { name: "Save Word document" }).click();
  return readFile((await (await pending).path())!);
}
async function reopen(page: Page, name: string, buffer: Buffer) {
  await page.locator('input[type="file"]').setInputFiles({
    name, mimeType: "application/octet-stream", buffer,
  });
  await expect(page.locator(".chat-status")).toContainText("Opened " + name);
}

test("ribbon lists reopen with indentation in Markdown and DOCX", async ({ page }) => {
  await reopen(page, "body.md", Buffer.from("One\n\nTwo"));
  const editor = page.locator("#composer");
  await editor.click();
  await page.keyboard.press("Control+a");
  await page.getByRole("button", { name: "Number list" }).click();
  await editor.getByText("Two").click();
  await page.keyboard.press("Home");
  await page.keyboard.press("Tab");
  const md = await downloadBytes(page, "md");
  const docx = await wordBytes(page);
  for (const [name, bytes] of [["items.md", md], ["items.docx", docx]] as const) {
    await reopen(page, name, bytes);
    await expect(editor.locator('[data-list="number"]')).toHaveCount(2);
    await expect(editor.locator("[data-list]").last()).toHaveAttribute("data-level", "1");
  }
});

test("ribbon fonts, size, color and highlight survive Word save and clear together", async ({ page }) => {
  await reopen(page, "type.md", Buffer.from("Sample"));
  const editor = page.locator("#composer");
  await editor.click();
  await page.keyboard.press("Control+a");
  const family = page.getByLabel("Font family");
  const size = page.getByLabel("Font size");
  await family.selectOption("Georgia");
  await size.selectOption("14");
  for (const [button, swatch] of [["Text color", "red"], ["Highlight", "yellow"]]) {
    await page.getByRole("button", { name: button, exact: true }).click();
    await page.getByRole("button", { name: button + " " + swatch, exact: true }).click();
  }
  await reopen(page, "type.docx", await wordBytes(page));
  const sample = editor.getByText("Sample");
  await sample.click();
  await expect(family).toHaveValue("Georgia");
  await expect(size).toHaveValue("14");
  await expect(sample).toHaveCSS("color", "rgb(255, 0, 0)");
  await expect(sample).toHaveCSS("background-color", "rgb(255, 255, 0)");
  await page.getByRole("button", { name: "Clear formatting" }).click();
  await expect(editor.locator("[data-color],[data-highlight],[data-font-family],[data-font-size-pt]")).toHaveCount(0);
});

test("ribbon code and literal dollar math reopen in Markdown", async ({ page }) => {
  await reopen(page, "example.md", Buffer.from("item\n\nliteral"));
  const editor = page.locator("#composer");
  await editor.getByText("item").dblclick();
  await page.getByRole("button", { name: "Inline code" }).click();
  await editor.getByText("literal").click();
  await page.getByRole("button", { name: "Code block" }).click();
  await page.keyboard.press("End");
  await page.keyboard.press("Enter");
  await page.keyboard.type("$x$");
  await reopen(page, "literal.md", await downloadBytes(page, "md"));
  await expect(editor.locator("[data-code]")).toHaveText("item");
  expect(await editor.locator("[data-code-block]").textContent()).toBe("literal\n$x$");
  await expect(editor.locator("math-field")).toHaveCount(0);
  await editor.getByText("item").click();
  await page.getByRole("button", { name: "Clear formatting" }).click();
  await expect(editor.locator("[data-code]")).toHaveCount(0);
});

test("Link applies only to selected text and reopens in Markdown and DOCX", async ({ page }) => {
  await reopen(page, "plain.md", Buffer.from("Before label after"));
  const editor = page.locator("#composer");
  await editor.getByText("Before label after").evaluate(span => {
    const text = span.firstChild!;
    getSelection()!.setBaseAndExtent(text, 7, text, 12);
  });
  await page.getByRole("button", { name: "Link", exact: true }).click();
  await page.getByLabel("URL").fill("https://example.org/new");
  await page.getByRole("button", { name: "Apply" }).click();
  const md = await downloadBytes(page, "md");
  expect(md.toString()).toBe("Before [label](https://example.org/new) after");
  const docx = await wordBytes(page);
  for (const [name, bytes] of [["linked.md", md], ["linked.docx", docx]] as const) {
    await reopen(page, name, bytes);
    const link = editor.getByRole("link");
    await expect(link).toHaveText("label");
    await expect(link).toHaveAttribute("data-href", "https://example.org/new");
  }
});

test("Link rejects javascript, edits the entire run and removes only href", async ({ page }) => {
  await reopen(page, "old.md", Buffer.from("[**label**](http://example.org)"));
  const editor = page.locator("#composer");
  const link = editor.getByRole("link");
  const button = page.getByRole("button", { name: "Link", exact: true });
  const dialog = page.getByRole("dialog", { name: "Link" });
  await link.click();
  await button.click();
  const url = dialog.getByLabel("URL");
  await expect(url).toHaveValue("http://example.org");
  await url.fill("javascript:alert(1)");
  await dialog.getByText("Apply").click();
  await expect(dialog.getByRole("alert")).toContainText("https:");
  await expect(link).toHaveAttribute("data-href", "http://example.org");
  await url.fill("mailto:user@example.org");
  await dialog.getByText("Apply").click();
  await expect(link).toHaveText("label");
  await expect(link).toHaveAttribute("data-href", "mailto:user@example.org");
  await link.click();
  await button.click();
  await url.fill("https://cancel.example");
  await dialog.getByText("Cancel").click();
  await expect(link).toHaveAttribute("data-href", "mailto:user@example.org");
  await link.click();
  await button.click();
  await dialog.getByText("Remove").click();
  await expect(link).toHaveCount(0);
  expect(await download(page, "md")).toBe("**label**");
});
