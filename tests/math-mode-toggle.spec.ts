import { expect, test, type Page } from "@playwright/test";

type Gap = {
  caret: { left: number; right: number; width: number; height: number };
  previous: { text: string; gap: number } | null;
  next: { text: string; gap: number } | null;
};

async function caretGaps(page: Page): Promise<Gap> {
  return page.evaluate(() => {
    const svg = document.querySelector(".math-caret svg");
    if (!(svg instanceof SVGElement)) throw new Error("missing caret");
    const box = svg.getBoundingClientRect();
    const glyphs: { text: string; left: number; right: number }[] = [];
    const add = (text: string, rect: DOMRect) => {
      const ink = text.replace(/\s/g, "");
      if (ink.length !== 1 || rect.width < 0.4 || rect.width > 48) return;
      glyphs.push({ text: ink, left: rect.left, right: rect.right });
    };
    for (const field of document.querySelectorAll("math-field")) {
      const root = field.shadowRoot;
      if (!root) continue;
      for (const el of root.querySelectorAll("span")) {
        if (el.childElementCount) continue;
        add((el.textContent ?? "").trim(), el.getBoundingClientRect());
      }
    }
    const composer = document.querySelector("#composer");
    if (composer) {
      const walker = document.createTreeWalker(composer, NodeFilter.SHOW_TEXT);
      let node = walker.nextNode();
      while (node) {
        const text = node.textContent ?? "";
        for (let i = 0; i < text.length; i += 1) {
          if (/\s/.test(text[i])) continue;
          const range = document.createRange();
          range.setStart(node, i);
          range.setEnd(node, i + 1);
          const rect = range.getClientRects()[0];
          if (rect) add(text[i], rect);
        }
        node = walker.nextNode();
      }
    }
    const previous = glyphs
      .filter((glyph) => glyph.right <= box.left + 0.25)
      .sort((a, b) => b.right - a.right)[0];
    const next = glyphs
      .filter((glyph) => glyph.left >= box.right - 0.25)
      .sort((a, b) => a.left - b.left)[0];
    return {
      caret: { left: box.left, right: box.right, width: box.width, height: box.height },
      previous: previous ? { text: previous.text, gap: box.left - previous.right } : null,
      next: next ? { text: next.text, gap: next.left - box.right } : null,
    };
  });
}

async function open(page: Page, path: "/notepad.html" | "/versions/3-chat/index.html") {
  await page.addInitScript(() => localStorage.removeItem("eqtxt-notepad-v1"));
  await page.goto(path);
  await page.locator("#composer").click();
}

test("Math on the menu types x^2+1 on the line, then prose continues", async ({ page }) => {
  await open(page, "/notepad.html");
  await page.keyboard.type("See ");
  await page.locator("#composer").click({ button: "right" });
  const item = page.getByRole("menuitem", { name: "Math", exact: true });
  await expect(item).toHaveAttribute("aria-checked", "false");
  await item.click();
  const field = page.locator("math-field");
  await expect(field).toBeFocused();
  await page.keyboard.type("x^2+1");
  await expect
    .poll(() => field.evaluate((node) => (node as { value: string }).value))
    .toMatch(/x(\^\{2\}|\^2)\+1/);
  const caret = page.locator(".math-caret");
  await expect(caret).toBeVisible();
  await expect(page.locator(".math-gutter-toggle")).toHaveCount(0);
  const endGap = await caretGaps(page);
  expect(endGap.previous?.text, JSON.stringify(endGap)).toBe("1");
  expect(endGap.previous?.gap ?? 0).toBeGreaterThanOrEqual(1);
  await page.keyboard.press("Escape");
  await expect(page.locator("#composer")).not.toHaveClass(/math-mode/);
  await expect(caret).toBeHidden();
  await page.keyboard.type("then");
  const paragraph = page.locator(".composer-paragraph").last();
  await expect(paragraph.locator("math-field")).toHaveCount(1);
  await expect(paragraph).toContainText("See");
  await expect(paragraph).toContainText("then");
  expect(await field.evaluate((node) => (node as { value: string }).value)).not.toContain("then");
});

test("Ctrl+M on and off with nothing typed leaves no field", async ({ page }) => {
  await open(page, "/notepad.html");
  await page.keyboard.press("Control+m");
  await expect(page.locator("math-field")).toHaveCount(1);
  await expect(page.locator("#composer")).toHaveClass(/math-mode/);
  await expect(page.locator(".math-gutter-toggle")).toHaveCount(0);
  await expect(page.locator(".math-caret")).toBeVisible();
  await page.keyboard.press("Control+m");
  await expect(page.locator("math-field")).toHaveCount(0);
  await expect(page.locator("#composer")).not.toHaveClass(/math-mode/);
  await expect(page.locator(".math-caret")).toBeHidden();
});

test("the document Math item is highlighted and the chat button toggles", async ({ page }) => {
  await open(page, "/notepad.html");
  await page.keyboard.press("Control+m");
  await page.locator("#composer").click({ button: "right" });
  const item = page.getByRole("menuitem", { name: "Math", exact: true });
  await expect(item).toHaveClass(/math-mode-on/);
  await expect(item).toHaveAttribute("aria-checked", "true");
  await item.click();
  await expect(page.locator("math-field")).toHaveCount(0);
  await expect(page.locator(".math-gutter-toggle")).toHaveCount(0);
});

test("math mode follows the caret onto the next inline formula", async ({ page }) => {
  await open(page, "/notepad.html");
  await page.keyboard.type("Hello ");
  await page.keyboard.press("Control+m");
  await page.keyboard.type("x");
  await page.keyboard.press("ArrowRight");
  await page.keyboard.type("y");
  await expect(page.locator("#composer")).toHaveClass(/math-mode/);
  await expect(page.locator(".math-gutter-toggle")).toHaveCount(0);
  const values = await page.locator("math-field").evaluateAll((nodes) =>
    nodes.map((node) => (node as { value: string }).value),
  );
  expect(values).toEqual(["x", "y"]);
  await expect(page.locator(".composer-paragraph")).toHaveCount(1);
});

test("chat composer toggles math on the same line", async ({ page }) => {
  await open(page, "/versions/3-chat/index.html");
  await page.keyboard.press("Control+m");
  await page.keyboard.type("x^2+1");
  const field = page.locator("#composer math-field");
  await expect
    .poll(() => field.evaluate((node) => (node as { value: string }).value))
    .toMatch(/x(\^\{2\}|\^2)\+1/);
  await expect(page.locator(".math-caret")).toBeVisible();
  const button = page.locator(".math-gutter-toggle");
  await expect(button).toHaveAttribute("aria-pressed", "true");
  const buttonBox = await button.boundingBox();
  const composer = await page.locator("#composer").boundingBox();
  expect(buttonBox && composer && buttonBox.x).toBeGreaterThanOrEqual(composer.x - 1);
  expect(buttonBox && composer && buttonBox.x).toBeLessThan(composer.x + 28);
  await page.keyboard.press("Escape");
  await expect(button).toHaveAttribute("aria-pressed", "false");
  await page.keyboard.type(" next");
  await expect(page.locator("#composer")).toContainText("next");
  await expect(field).toHaveCount(1);
});

test("the caret keeps a pixel of clearance beside wide glyphs and a superscript", async ({ page }) => {
  await open(page, "/notepad.html");
  await page.keyboard.press("Control+m");
  await page.keyboard.type("Wm");
  await page.keyboard.press("ArrowLeft");
  await expect
    .poll(async () => {
      const gap = await caretGaps(page);
      if (gap.previous?.text !== "W" || gap.next?.text !== "m") return 0;
      return Math.min(gap.previous.gap, gap.next.gap);
    })
    .toBeGreaterThanOrEqual(1);
  const between = await caretGaps(page);
  expect(between.previous?.gap ?? 0, JSON.stringify(between)).toBeGreaterThanOrEqual(1);
  expect(between.next?.gap ?? 0, JSON.stringify(between)).toBeGreaterThanOrEqual(1);
  await page.keyboard.press("Escape");
  await page.keyboard.press("Control+m");
  await page.keyboard.type("x^2+");
  let script = await caretGaps(page);
  for (let i = 0; i < 8 && !(script.previous?.text === "2" && script.next); i += 1) {
    await page.keyboard.press(script.next?.text === "2" ? "ArrowRight" : "ArrowLeft");
    await page.waitForTimeout(40);
    script = await caretGaps(page);
  }
  expect(script.previous?.text, JSON.stringify(script)).toBe("2");
  expect(script.previous?.gap ?? 0, JSON.stringify(script)).toBeGreaterThanOrEqual(1);
  expect(script.next?.gap ?? 0, JSON.stringify(script)).toBeGreaterThanOrEqual(1);
});

test("a prose caret keeps a pixel of clearance", async ({ page }) => {
  await open(page, "/notepad.html");
  await page.keyboard.type("Wm");
  await page.keyboard.press("ArrowLeft");
  await page.keyboard.press("Control+m");
  await page.keyboard.press("ArrowRight");
  await expect(page.locator("#composer")).toHaveClass(/math-mode/);
  await expect(page.locator("math-field")).toHaveCount(0);
  await expect.poll(async () => caretGaps(page), { timeout: 2000 }).toMatchObject({
    previous: { text: "W" },
    next: { text: "m" },
  });
  const prose = await caretGaps(page);
  expect(prose.previous?.gap ?? 0, JSON.stringify(prose)).toBeGreaterThanOrEqual(1);
  expect(prose.next?.gap ?? 0, JSON.stringify(prose)).toBeGreaterThanOrEqual(1);
});
