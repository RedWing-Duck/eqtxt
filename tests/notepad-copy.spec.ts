import { expect, test, type Page } from "@playwright/test";

test.use({
  permissions: ["clipboard-read", "clipboard-write"],
});

test("a paragraph selection copies every word and inline equation", async ({
  page,
}) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.addInitScript(() => localStorage.removeItem("eqtxt-notepad-v1"));
  await page.goto("/notepad.html");
  await expect(page.locator(".brand")).toHaveText("EQtxt");
  const composer = page.locator("#composer");
  await composer.click();
  await page.keyboard.type("The result is ");
  await choose(page, String.raw`\frac{5}{6}`);
  await page.getByRole("button", { name: "Insert equation" }).click();
  await page.getByRole("button", { name: "Text →" }).click();
  await page.keyboard.type(" for this example, and ");
  await choose(page, "x^2");
  await page.getByRole("button", { name: "Insert equation" }).click();
  await page.getByRole("button", { name: "Text →" }).click();
  await page.keyboard.type(" grows faster.");

  const sources = await page.locator("#composer math-field").evaluateAll((fields) =>
    fields.map((field) => (field as { value: string }).value),
  );
  expect(sources).toEqual([String.raw`\frac{5}{6}`, "x^2"]);
  const nested = await page.locator("#composer .composer-math").evaluateAll((hosts) =>
    hosts.filter((host) => host.parentElement?.classList.contains("composer-paragraph") === false)
      .length,
  );
  expect(nested).toBe(0);
  const expected = `The result is \\(${sources[0]}\\) for this example, and \\(${sources[1]}\\) grows faster.`;

  const first = page.locator("#composer [data-text-id]").first();
  const last = page.locator("#composer [data-text-id]").last();
  const start = await first.boundingBox();
  const end = await last.boundingBox();
  if (!start || !end) throw new Error("The paragraph has no text to drag across.");
  await page.mouse.move(start.x + 2, start.y + start.height / 2);
  await page.mouse.down();
  await page.mouse.move(end.x + end.width + 16, end.y + end.height / 2, {
    steps: 30,
  });
  await page.mouse.up();
  await expect(page.locator("#composer .composer-math.in-selection")).toHaveCount(2);

  await page.keyboard.press("Control+c");
  const dragged = await readClipboard(page);
  expect(dragged.plain).toBe(expected);
  expect(dragged.html).not.toContain("MATH-FIELD");
  expect(dragged.html).not.toContain("<math-field");
  expect(dragged.html).toContain("data-mathbridge-clipboard");
  expect(onceInOrder(dragged.plain, [
    "The result is ",
    sources[0],
    " for this example, and ",
    sources[1],
    " grows faster.",
  ])).toBe(true);

  await last.click();
  await page.keyboard.press("Control+a");
  await expect(page.locator("#composer .composer-math.in-selection")).toHaveCount(2);
  await page.keyboard.press("Control+c");
  const all = await readClipboard(page);
  expect(all.plain).toBe(expected);
  expect(all.html).toContain(sources[0]);
  expect(all.html).toContain(sources[1]);
  expect(all.html).not.toContain("<math-field");

  await page.keyboard.press("Control+End");
  await page.keyboard.press("Control+v");
  await expect(page.locator("#composer math-field")).toHaveCount(4);
  const visible = await composer.innerText();
  expect(visible.match(/The result is/g)).toHaveLength(2);
  expect(visible.match(/for this example, and/g)).toHaveLength(2);
  expect(visible.match(/grows faster/g)).toHaveLength(2);
  expect(errors).toEqual([]);
});

async function choose(page: Page, latex: string) {
  await page.locator(".template-select").evaluate((select, value) => {
    const list = select as HTMLSelectElement;
    let option = [...list.options].find((item) => item.value === value);
    if (!option) {
      option = new Option(value, value);
      list.add(option);
    }
    list.value = value;
  }, latex);
}

async function readClipboard(page: Page) {
  return page.evaluate(async () => {
    const items = await navigator.clipboard.read();
    const item = items[0];
    const plain = item ? await (await item.getType("text/plain")).text() : "";
    const html = item ? await (await item.getType("text/html")).text() : "";
    return { plain, html };
  });
}

function onceInOrder(text: string, parts: string[]) {
  let cursor = 0;
  for (const part of parts) {
    const at = text.indexOf(part, cursor);
    if (at < 0) return false;
    const again = text.indexOf(part, at + part.length);
    if (again >= 0) return false;
    cursor = at + part.length;
  }
  return true;
}
