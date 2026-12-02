import { expect, test, type Page } from "@playwright/test";

type Snap = {
  runs: string[];
  fields: string[];
  empty: number;
  where: "inside" | "outside";
  edge: string;
};

async function open(page: Page, path: "/notepad.html" | "/versions/3-chat/index.html") {
  await page.addInitScript(() => localStorage.removeItem("eqtxt-notepad-v1"));
  await page.goto(path);
  await page.locator("#composer").click();
}

async function snap(page: Page): Promise<Snap> {
  return page.evaluate(() => {
    const composer = document.querySelector("#composer") as {
      document: { blocks: Array<{ runs: Array<{ kind: string; text?: string; source?: string }> }> };
    };
    const runs = composer.document.blocks.flatMap((block) =>
      block.runs
        .map((run) => (run.kind === "text" ? (run.text ?? "") : (run.source ?? "")))
        .filter((run) => run.replace(/[\u200b\ufeff]/g, "").length || run.includes("\\")),
    );
    const fields = [...document.querySelectorAll("math-field")].map(
      (node) => (node as { value?: string }).value ?? "",
    );
    const empty = fields.filter(
      (value) => !value.replace(/\\placeholder\{\}/g, "").replace(/\s/g, "").length,
    ).length;
    const active = document.activeElement;
    if (active instanceof HTMLElement && active.tagName === "MATH-FIELD") {
      const field = active as unknown as { position: number; lastOffset: number };
      const edge =
        field.position === 0 ? "start" : field.position === field.lastOffset ? "end" : "interior";
      return { runs, fields, empty, where: "inside" as const, edge };
    }
    return { runs, fields, empty, where: "outside" as const, edge: "text" };
  });
}

async function caretAfter(page: Page, index: number) {
  await page.evaluate((index) => {
    const math = document.querySelectorAll(".composer-math")[index];
    if (!math) throw new Error("missing math");
    const sibling = math.nextSibling;
    const text = sibling?.firstChild ?? sibling;
    if (!text) throw new Error("missing text after math");
    const range = document.createRange();
    const raw = text.textContent ?? "";
    const marker = raw.match(/^[\u200b\ufeff]*/)?.[0].length ?? 0;
    range.setStart(text, Math.min(marker, raw.length));
    range.collapse(true);
    const selection = getSelection();
    selection?.removeAllRanges();
    selection?.addRange(range);
    document.querySelector<HTMLElement>("#composer")?.focus();
  }, index);
}

async function setMath(page: Page, index: number, source: string) {
  await page.locator("math-field").nth(index).evaluate((node, source) => {
    const field = node as { value: string };
    field.value = source;
    node.dispatchEvent(new Event("input", { bubbles: true }));
  }, source);
  await page.keyboard.press("Escape");
}

function letters(snap: Snap) {
  return snap.runs.join("").replace(/[\u200b\ufeff]/g, "");
}

test("backspace from text after x^2 keeps ab and cd", async ({ page }) => {
  await open(page, "/notepad.html");
  await page.keyboard.type("ab");
  await page.getByRole("button", { name: "Insert power" }).click();
  await page.keyboard.press("Escape");
  await page.keyboard.type("cd");
  await caretAfter(page, 0);
  const once = await page.keyboard.press("Backspace").then(() => snap(page));
  expect(once.where).toBe("inside");
  expect(once.empty).toBe(0);
  expect(letters(once)).toContain("ab");
  expect(letters(once)).toContain("cd");
  expect(once.fields.some((value) => value.includes("x"))).toBe(true);

  const twice = await page.keyboard.press("Backspace").then(() => snap(page));
  expect(twice.empty).toBe(0);
  expect(letters(twice)).toContain("ab");
  expect(letters(twice)).toContain("cd");

  const thrice = await page.keyboard.press("Backspace").then(() => snap(page));
  expect(thrice.empty).toBe(0);
  expect(letters(thrice)).toContain("ab");
  expect(letters(thrice)).toContain("cd");
});

test("backspace into a fraction, root, and sine does not drop neighbours", async ({ page }) => {
  await open(page, "/notepad.html");
  for (const source of [String.raw`\frac{1}{2}`, String.raw`\sqrt{x}`, String.raw`\sin(x)`]) {
    await page.keyboard.press("Control+a");
    await page.keyboard.press("Backspace");
    await page.keyboard.type("ab");
    await page.getByRole("button", { name: "Insert power" }).click();
    await setMath(page, 0, source);
    await page.keyboard.type("cd");
    await caretAfter(page, 0);
    await page.keyboard.press("Backspace");
    const once = await snap(page);
    expect(letters(once), source).toContain("ab");
    expect(letters(once), source).toContain("cd");
    expect(once.empty, source).toBe(0);
    expect(once.where, source).toBe("inside");
  }
});

test("backspace at the end of a line enters the formula", async ({ page }) => {
  await open(page, "/notepad.html");
  await page.keyboard.type("ab");
  await page.getByRole("button", { name: "Insert power" }).click();
  await page.keyboard.press("Escape");
  await caretAfter(page, 0);
  await page.keyboard.press("Backspace");
  const end = await snap(page);
  expect(end.where).toBe("inside");
  expect(end.empty).toBe(0);
  expect(letters(end)).toContain("ab");
  expect(end.fields[0]).toMatch(/x/);
});

test("backspace at the start of a paragraph enters the formula", async ({ page }) => {
  await open(page, "/notepad.html");
  await page.getByRole("button", { name: "Insert power" }).click();
  await page.keyboard.press("Escape");
  await page.keyboard.type("cd");
  await caretAfter(page, 0);
  await page.keyboard.press("Backspace");
  const start = await snap(page);
  expect(start.where).toBe("inside");
  expect(start.empty).toBe(0);
  expect(letters(start)).toContain("cd");
  expect(start.fields[0]).toMatch(/x/);
});

test("backspace between two math boxes enters the left formula", async ({ page }) => {
  await open(page, "/notepad.html");
  await page.getByRole("button", { name: "Insert power" }).click();
  await setMath(page, 0, "x^2");
  await page.getByRole("button", { name: "Insert power" }).click();
  await setMath(page, 1, String.raw`\sin(x)`);
  await page.evaluate(() => {
    const math = document.querySelectorAll(".composer-math")[1];
    const range = document.createRange();
    const text = math.previousSibling?.firstChild ?? math.previousSibling;
    if (!text) throw new Error("missing gap");
    const raw = text.textContent ?? "";
    const marker = raw.match(/^[\u200b\ufeff]*/)?.[0].length ?? 0;
    range.setStart(text, marker);
    range.collapse(true);
    const selection = getSelection();
    selection?.removeAllRanges();
    selection?.addRange(range);
    document.querySelector<HTMLElement>("#composer")?.focus();
  });
  await page.keyboard.press("Backspace");
  const once = await snap(page);
  expect(once.empty).toBe(0);
  expect(once.where).toBe("inside");
  expect(once.fields.some((value) => value.includes("x"))).toBe(true);
  expect(once.fields.some((value) => value.includes("sin"))).toBe(true);
});

test("backspace at the left edge of a formula does not eat the following text", async ({ page }) => {
  await open(page, "/notepad.html");
  await page.keyboard.type("ab");
  await page.getByRole("button", { name: "Insert power" }).click();
  await setMath(page, 0, "x^2");
  await page.keyboard.type("cd");
  const field = page.locator("math-field");
  await field.focus();
  await field.evaluate((node) => {
    (node as { position: number }).position = 0;
  });
  await field.press("Backspace");
  const once = await snap(page);
  expect(once.empty).toBe(0);
  expect(letters(once)).toContain("ab");
  expect(letters(once)).toContain("cd");
  expect(once.fields[0]).toMatch(/x/);
  expect(once.where).toBe("outside");
});

test("backspace on a one-character formula removes the box and keeps both words", async ({ page }) => {
  await open(page, "/notepad.html");
  await page.keyboard.type("ab");
  await page.getByRole("button", { name: "Insert power" }).click();
  await setMath(page, 0, "x");
  await page.keyboard.type("cd");
  const field = page.locator("math-field");
  await field.focus();
  await field.evaluate((node) => {
    (node as { position: number }).position = 0;
  });
  await field.press("Backspace");
  const once = await snap(page);
  expect(once.empty).toBe(0);
  expect(once.fields).toEqual([]);
  expect(letters(once)).toContain("ab");
  expect(letters(once)).toContain("cd");
});

test("repeated backspace never leaves an empty field or drops a letter early", async ({ page }) => {
  await open(page, "/notepad.html");
  await page.keyboard.type("ab");
  await page.getByRole("button", { name: "Insert power" }).click();
  await page.keyboard.press("Escape");
  await page.keyboard.type("cd");
  await caretAfter(page, 0);
  const seen: string[] = [];
  for (let i = 0; i < 6; i += 1) {
    await page.keyboard.press("Backspace");
    const step = await snap(page);
    seen.push(`${step.where}:${step.runs.join("|")}`);
    expect(step.empty, seen.join("\n")).toBe(0);
    if (step.fields.length) {
      expect(letters(step), seen.join("\n")).toContain("ab");
      expect(letters(step), seen.join("\n")).toContain("cd");
    }
  }
});

test("undo after backspace does not restore an empty formula", async ({ page }) => {
  await open(page, "/notepad.html");
  await page.keyboard.type("ab");
  await page.getByRole("button", { name: "Insert power" }).click();
  await page.keyboard.press("Escape");
  await page.keyboard.type("cd");
  await caretAfter(page, 0);
  await page.keyboard.press("Backspace");
  await page.keyboard.press("Control+z");
  const undone = await snap(page);
  expect(undone.empty).toBe(0);
  expect(letters(undone)).toContain("ab");
  expect(letters(undone)).toContain("cd");
});

test("chat composer backspace after inline math keeps the surrounding words", async ({ page }) => {
  await open(page, "/versions/3-chat/index.html");
  await page.keyboard.type("ab");
  await page.locator("#composer").click({ button: "right" });
  await page.getByRole("menuitem", { name: "Math", exact: true }).click();
  await expect(page.locator("math-field")).toHaveCount(1);
  await setMath(page, 0, "x^2");
  await page.keyboard.type("cd");
  await caretAfter(page, 0);
  await page.keyboard.press("Backspace");
  const once = await snap(page);
  expect(once.where).toBe("inside");
  expect(once.empty).toBe(0);
  expect(letters(once)).toContain("ab");
  expect(letters(once)).toContain("cd");
  await page.keyboard.press("Backspace");
  const twice = await snap(page);
  expect(twice.empty).toBe(0);
  expect(letters(twice)).toContain("ab");
  expect(letters(twice)).toContain("cd");
});
