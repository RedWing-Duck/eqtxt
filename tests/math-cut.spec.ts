import { expect, test, type Page } from "@playwright/test";

test.use({ permissions: ["clipboard-read", "clipboard-write"] });

async function notepad(page: Page) {
  await page.addInitScript(() => localStorage.removeItem("eqtxt-notepad-v1"));
  await page.goto("/notepad.html");
  const composer = page.locator("#composer");
  await composer.click();
  await page.keyboard.type("See ");
  await page.getByRole("button", { name: "Insert power" }).click();
  await expect(page.locator("math-field")).toBeVisible();
  return composer;
}

async function selectEquation(page: Page) {
  await page.locator("math-field").evaluate((node) => {
    const field = node as {
      focus: () => void;
      executeCommand: (command: string) => void;
    };
    field.focus();
    field.executeCommand("selectAll");
  });
}

async function clipboard(page: Page) {
  return page.evaluate(async () => {
    let last: unknown;
    for (let attempt = 0; attempt < 6; attempt++) {
      try {
        const [item] = await navigator.clipboard.read();
        const plain = item.types.includes("text/plain")
          ? await (await item.getType("text/plain")).text()
          : "";
        return { types: [...item.types], plain };
      } catch (error) {
        last = error;
      }
    }
    throw last instanceof Error ? last : new Error(String(last));
  });
}

function sources(page: Page) {
  return page.locator("#composer").evaluate((node) => {
    const composer = node as {
      document: { blocks: Array<{ runs: Array<{ kind: string; text?: string; source?: string }> }> };
    };
    return composer.document.blocks.flatMap((block) =>
      block.runs.map((run) => (run.kind === "text" ? run.text ?? "" : run.source ?? "")),
    );
  });
}

test("Ctrl+X cuts a selected equation as plain LaTeX and typing still works", async ({ page }) => {
  const composer = await notepad(page);
  await selectEquation(page);
  await page.keyboard.press("Control+x");
  await expect.poll(() => clipboard(page).then((item) => item.plain)).toContain("x^2");
  const copied = await clipboard(page);
  expect(copied.types).not.toContain("text/html");
  expect(copied.types).toContain("text/plain");
  await expect(page.locator("math-field")).toHaveCount(0);
  await page.keyboard.type("Z");
  await expect.poll(() => sources(page)).toContain("See Z");
  await composer.click();
});

test("Ctrl+C keeps the equation and caret-only or prose Ctrl+X does not remove it", async ({ page }) => {
  await notepad(page);
  await selectEquation(page);
  await page.keyboard.press("Control+c");
  await expect.poll(() => clipboard(page).then((item) => item.plain)).toContain("x^2");
  await expect(page.locator("math-field")).toHaveCount(1);

  await page.locator("math-field").evaluate((node) => {
    const field = node as { focus: () => void; executeCommand: (command: string) => void };
    field.focus();
    field.executeCommand("moveToMathfieldEnd");
  });
  await page.keyboard.press("Control+x");
  await expect(page.locator("math-field")).toHaveCount(1);

  await page.locator("#composer").evaluate((node) => {
    const walker = document.createTreeWalker(node, NodeFilter.SHOW_TEXT);
    let text: Text | null = null;
    for (let current = walker.nextNode(); current; current = walker.nextNode()) {
      if ((current.textContent ?? "").includes("See") && !current.parentElement?.closest("math-field")) {
        text = current as Text;
        break;
      }
    }
    if (!text) throw new Error(`missing prose: ${node.innerHTML}`);
    const range = document.createRange();
    range.setStart(text, 0);
    range.setEnd(text, Math.min(3, text.textContent?.length ?? 0));
    const selection = getSelection();
    selection?.removeAllRanges();
    selection?.addRange(range);
    (node as HTMLElement).focus();
  });
  await page.keyboard.press("Control+x");
  await expect(page.locator("math-field")).toHaveCount(1);
  await expect.poll(() => clipboard(page).then((item) => item.plain)).toContain("See");
});

test("ribbon Cut, menu Cut, and the keyboard cut icon remove the equation without html", async ({ page }) => {
  const composer = await notepad(page);
  await selectEquation(page);
  await page.getByRole("button", { name: "Cut", exact: true }).click();
  await expect.poll(() => clipboard(page).then((item) => item.plain)).toContain("x^2");
  expect((await clipboard(page)).types).not.toContain("text/html");
  await expect(page.locator("math-field")).toHaveCount(0);

  await page.getByRole("button", { name: "Insert power" }).click();
  await selectEquation(page);
  await page.locator("math-field").click({ button: "right" });
  await page.getByRole("menuitem", { name: "Cut", exact: true }).click();
  await expect.poll(() => clipboard(page).then((item) => item.plain)).toContain("x^2");
  expect((await clipboard(page)).types).not.toContain("text/html");
  await expect(page.locator("math-field")).toHaveCount(0);

  await page.getByRole("button", { name: "Insert power" }).click();
  await page.locator(".composer-math").click({ button: "right" });
  await page.getByRole("menuitem", { name: "Math", exact: true }).click();
  await page.getByRole("menuitem", { name: "Show math keyboard" }).click();
  await expect(page.locator(".ML__keyboard")).toBeVisible();
  await selectEquation(page);
  await page.keyboard.press("Control+c");
  await expect(page.locator("math-field")).toHaveCount(1);
  await page.keyboard.press("Control+x");
  await expect.poll(() => clipboard(page).then((item) => item.plain)).toContain("x^2");
  expect((await clipboard(page)).types).not.toContain("text/html");
  await expect(page.locator("math-field")).toHaveCount(0);
  await page.keyboard.type("Q");
  await expect.poll(() => sources(page)).toContain("See Q");

  await page.getByRole("button", { name: "Insert power" }).click();
  await page.locator(".composer-math").click({ button: "right" });
  await page.getByRole("menuitem", { name: "Math", exact: true }).click();
  await page.getByRole("menuitem", { name: "Show math keyboard" }).click();
  await selectEquation(page);
  const cutKey = page.locator(".MLK__layer.is-visible [data-command*='cutToClipboard']");
  await expect(cutKey).toBeVisible();
  await cutKey.click();
  await expect.poll(() => clipboard(page).then((item) => item.plain)).toContain("x^2");
  expect((await clipboard(page)).types).not.toContain("text/html");
  await expect(page.locator("math-field")).toHaveCount(0);
  await composer.click();
});

test("a mixed prose and equation selection can be cut and Delete still edits math", async ({ page }) => {
  await notepad(page);
  await page.locator("#composer").evaluate((node) => {
    const host = node.querySelector(".composer-math");
    const walker = document.createTreeWalker(node, NodeFilter.SHOW_TEXT);
    let text: Text | null = null;
    for (let current = walker.nextNode(); current; current = walker.nextNode()) {
      if ((current.textContent ?? "").includes("See") && !current.parentElement?.closest("math-field")) {
        text = current as Text;
        break;
      }
    }
    if (!host || !text) throw new Error(`missing selection endpoints: ${node.innerHTML}`);
    const range = document.createRange();
    range.setStart(text, 0);
    range.setEndAfter(host);
    const selection = getSelection();
    selection?.removeAllRanges();
    selection?.addRange(range);
    (node as HTMLElement).focus();
  });
  await page.keyboard.press("Control+x");
  await expect(page.locator("math-field")).toHaveCount(0);
  await page.keyboard.type("ok");
  await expect.poll(() => sources(page)).toContain("ok");

  await page.getByRole("button", { name: "Insert power" }).click();
  await selectEquation(page);
  await page.keyboard.press("Delete");
  await page.keyboard.type("d");
  await expect.poll(() => sources(page).then((items) => items.join("|"))).toContain("d");
});

test("chat input Ctrl+X cuts a selected equation and still accepts typing", async ({ page }) => {
  await page.goto("/chat");
  await page.getByLabel("Equation structure").selectOption("x^2+y^2");
  await page.getByRole("button", { name: "Insert equation" }).click();
  await selectEquation(page);
  await page.keyboard.press("Control+x");
  await expect.poll(() => clipboard(page).then((item) => item.plain)).toContain("x^2");
  expect((await clipboard(page)).types).not.toContain("text/html");
  await expect(page.locator("math-field")).toHaveCount(0);
  await page.keyboard.type("Hi");
  await expect.poll(() => sources(page)).toContain("Hi");
});
