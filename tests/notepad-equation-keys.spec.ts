import { expect, test, type Page } from "@playwright/test";

test.use({ permissions: ["clipboard-read", "clipboard-write"] });

const fraction = String.raw`\frac{5}{6}`;
const matrix = String.raw`\begin{bmatrix}1&2\\3&4\end{bmatrix}`;

async function seed(page: Page) {
  await page.addInitScript(() => localStorage.removeItem("eqtxt-notepad-v1"));
  await page.goto("/notepad.html");
  const composer = page.locator("#composer");
  await composer.click();
  await page.keyboard.type("See ");
  await page.getByRole("button", { name: "Insert fraction" }).click();
  await page.locator("math-field").evaluate((node) => {
    (node as { value: string }).value = String.raw`\frac{5}{6}`;
    node.dispatchEvent(new Event("input", { bubbles: true }));
  });
  await page.keyboard.press("Escape");
  await page.keyboard.type(" and ");
  await page.getByRole("button", { name: "Insert matrix" }).click();
  await page.locator("math-field").nth(1).evaluate((node) => {
    (node as { value: string }).value = String.raw`\begin{bmatrix}1&2\\3&4\end{bmatrix}`;
    node.dispatchEvent(new Event("input", { bubbles: true }));
  });
  await page.keyboard.press("Escape");
  await page.keyboard.type(" done");
}

async function caretBeside(page: Page, index: number, side: "before" | "after") {
  await page.evaluate(
    ({ index, side }) => {
      const math = document.querySelectorAll(".composer-math")[index];
      const sibling = side === "before" ? math.previousSibling : math.nextSibling;
      const text = sibling?.firstChild ?? sibling;
      if (!text) throw new Error("missing neighbour");
      const range = document.createRange();
      const offset = side === "before" ? (text.textContent ?? "").length : 0;
      range.setStart(text, offset);
      range.collapse(true);
      const selection = getSelection();
      selection?.removeAllRanges();
      selection?.addRange(range);
      document.querySelector<HTMLElement>("#composer")?.focus();
    },
    { index, side },
  );
}

async function snapshot(page: Page) {
  return page.evaluate(() => {
    const composer = document.querySelector("#composer") as {
      document: { blocks: Array<{ runs: Array<{ kind: string; text?: string; source?: string }> }> };
    };
    const runs = composer.document.blocks.flatMap((block) =>
      block.runs.map((run) => (run.kind === "text" ? (run.text ?? "") : (run.source ?? ""))),
    );
    const active = document.activeElement;
    if (active instanceof HTMLElement && active.tagName === "MATH-FIELD") {
      const field = active as unknown as { position: number; lastOffset: number };
      const index = [...document.querySelectorAll("math-field")].indexOf(active);
      const edge =
        field.position === 0 ? "start" : field.position === field.lastOffset ? "end" : "interior";
      return { runs, where: "inside" as const, index, edge, position: field.position };
    }
    const selection = getSelection();
    return {
      runs,
      where: "outside" as const,
      index: -1,
      edge: "text",
      position: selection?.anchorOffset ?? -1,
    };
  });
}

async function press(page: Page, key: string) {
  const before = JSON.stringify(await snapshot(page));
  await page.keyboard.press(key);
  await expect
    .poll(async () => JSON.stringify(await snapshot(page)) !== before, { timeout: 2000 })
    .toBe(true);
  await page.evaluate(
    () =>
      new Promise<void>((resolve) => {
        requestAnimationFrame(() => requestAnimationFrame(() => resolve()));
      }),
  );
  await page.waitForTimeout(80);
  return snapshot(page);
}

test("backspace and delete enter an equation before they edit it", async ({ page }) => {
  await seed(page);
  await caretBeside(page, 0, "after");
  const entered = await press(page, "Backspace");
  expect(entered.runs).toEqual(["See ", fraction, " and ", matrix, " done"]);
  expect(entered.index).toBe(0);
  expect(entered.edge).toBe("interior");
  const edited = await press(page, "Backspace");
  expect(edited.runs[0]).toBe("See ");
  expect(edited.runs[1]).toContain("\\frac");
  expect(edited.runs[1]).not.toContain("6");
  expect(edited.runs[2]).toBe(" and ");
  expect(edited.index).toBe(0);

  await caretBeside(page, 0, "before");
  const atStart = await press(page, "Delete");
  expect(atStart.index).toBe(0);
  expect(atStart.edge).toBe("start");
  expect(atStart.runs[1]).toContain("\\frac");
  const afterDelete = await press(page, "Delete");
  expect(afterDelete.runs.filter((run) => run.includes("\\frac"))).toHaveLength(1);
  expect(afterDelete.index).toBe(0);

  await caretBeside(page, 1, "after");
  const matrixEnd = await press(page, "Backspace");
  expect(matrixEnd.index).toBe(1);
  expect(matrixEnd.edge).toBe("interior");
  expect(matrixEnd.runs[3]).toContain("bmatrix");
  expect(matrixEnd.runs[3]).toContain("4");
  const matrixEdited = await press(page, "Backspace");
  expect(matrixEdited.runs[3]).toContain("bmatrix");
  expect(matrixEdited.runs[3]).not.toContain("4");
  expect(matrixEdited.runs[4]).toBe(" done");

  await caretBeside(page, 1, "before");
  const matrixStart = await press(page, "Delete");
  expect(matrixStart.index).toBe(1);
  expect(matrixStart.edge).toBe("start");
  expect(matrixStart.runs[3]).toContain("bmatrix");
  const matrixNext = await press(page, "Delete");
  expect(matrixNext.runs.filter((run) => run.includes("bmatrix"))).toHaveLength(1);
});

test("arrow keys enter and leave both sides of a fraction and a matrix", async ({ page }) => {
  await seed(page);
  await caretBeside(page, 0, "after");
  const intoFraction = await press(page, "ArrowLeft");
  expect(intoFraction.runs).toEqual(["See ", fraction, " and ", matrix, " done"]);
  expect(intoFraction.index).toBe(0);
  expect(intoFraction.edge).toBe("interior");
  const outOfFraction = await press(page, "ArrowRight");
  expect(outOfFraction.runs).toEqual(["See ", fraction, " and ", matrix, " done"]);
  expect(outOfFraction.position).toBe(0);

  await caretBeside(page, 0, "before");
  const fractionStart = await press(page, "ArrowRight");
  expect(fractionStart.index).toBe(0);
  expect(fractionStart.edge).toBe("start");
  const beforeFraction = await press(page, "ArrowLeft");
  expect(beforeFraction.runs[0]).toBe("See ");
  expect(beforeFraction.runs[1]).toBe(fraction);

  await caretBeside(page, 1, "before");
  const matrixStart = await press(page, "ArrowRight");
  expect(matrixStart.index).toBe(1);
  expect(matrixStart.edge).toBe("start");
  expect(matrixStart.runs[3]).toBe(matrix);
  const beforeMatrix = await press(page, "ArrowLeft");
  expect(beforeMatrix.runs[2]).toBe(" and ");
  expect(beforeMatrix.runs[3]).toBe(matrix);

  await caretBeside(page, 1, "after");
  const matrixEnd = await press(page, "ArrowLeft");
  expect(matrixEnd.index).toBe(1);
  expect(matrixEnd.edge).toBe("interior");
  expect(matrixEnd.runs[3]).toBe(matrix);
  const afterMatrix = await press(page, "ArrowRight");
  expect(afterMatrix.runs[3]).toBe(matrix);
  expect(afterMatrix.runs[4]).toBe(" done");
  expect(afterMatrix.position).toBe(0);
});

test("a focused equation has no highlight border", async ({ page }) => {
  await seed(page);
  await caretBeside(page, 0, "after");
  await press(page, "ArrowLeft");
  const focused = await page.locator("math-field").first().evaluate((node) => {
    const style = getComputedStyle(node);
    return { outlineStyle: style.outlineStyle, boxShadow: style.boxShadow, background: style.backgroundColor };
  });
  expect(focused.outlineStyle).toBe("none");
  expect(focused.boxShadow).toBe("none");
  expect(focused.background).toBe("rgba(0, 0, 0, 0)");
  await page.keyboard.press("Escape");
  const resting = await page.locator("math-field").first().evaluate((node) => {
    const style = getComputedStyle(node);
    return { outlineStyle: style.outlineStyle, boxShadow: style.boxShadow };
  });
  expect(resting.outlineStyle).toBe("none");
  expect(resting.boxShadow).toBe("none");
});
