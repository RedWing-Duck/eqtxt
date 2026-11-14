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

async function beside(page: Page, index: number, side: "before" | "after") {
  return page.evaluate(
    ({ index, side }) => {
      const host = document.querySelectorAll(".composer-math")[index];
      const selection = getSelection();
      if (!host || !selection?.isCollapsed || !selection.rangeCount || !selection.anchorNode)
        return false;
      const probe = document.createRange();
      if (side === "after") probe.setStartAfter(host);
      else probe.setStartBefore(host);
      if (
        selection.anchorNode === probe.startContainer &&
        selection.anchorOffset === probe.startOffset
      )
        return true;
      let neighbor = side === "after" ? host.nextSibling : host.previousSibling;
      while (
        neighbor &&
        ((neighbor instanceof HTMLElement && neighbor.dataset.placeholder) ||
          (neighbor instanceof Text && !neighbor.data.replace(/[\u200b\ufeff]/g, "").length) ||
          (neighbor instanceof HTMLElement &&
            neighbor.dataset.textId &&
            !(neighbor.textContent ?? "").replace(/[\u200b\ufeff]/g, "").length))
      ) {
        neighbor = side === "after" ? neighbor.nextSibling : neighbor.previousSibling;
      }
      if (
        !neighbor ||
        (selection.anchorNode !== neighbor &&
          !(neighbor instanceof Element && neighbor.contains(selection.anchorNode)))
      )
        return false;
      const gap = document.createRange();
      if (side === "after") {
        gap.setStart(neighbor, 0);
        gap.setEnd(selection.anchorNode, selection.anchorOffset);
      } else if (neighbor instanceof Text) {
        gap.setStart(selection.anchorNode, selection.anchorOffset);
        gap.setEnd(neighbor, neighbor.length);
      } else {
        gap.setStart(selection.anchorNode, selection.anchorOffset);
        gap.setEnd(neighbor, neighbor.childNodes.length);
      }
      return !gap.toString().replace(/[\u200b\ufeff]/g, "").length;
    },
    { index, side },
  );
}

async function marker(page: Page) {
  await page.evaluate(
    () =>
      new Promise<void>((resolve) => {
        requestAnimationFrame(() => requestAnimationFrame(() => resolve()));
      }),
  );
  await page.keyboard.type("Q");
  return snapshot(page);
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
  expect(outOfFraction.where).toBe("outside");
  expect(await beside(page, 0, "after")).toBe(true);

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
  expect(afterMatrix.where).toBe("outside");
  expect(await beside(page, 1, "after")).toBe(true);
});

test("leaving an equation puts the caret on the exit side", async ({ page }) => {
  const composer = page.locator("#composer");
  const setFraction = async (source: string) => {
    await page.getByRole("button", { name: "Insert fraction" }).click();
    await page.locator("math-field").last().evaluate((node, source) => {
      (node as { value: string }).value = source;
      node.dispatchEvent(new Event("input", { bubbles: true }));
    }, source);
  };
  const around = (runs: string[], source: string) => {
    const index = runs.indexOf(source);
    return {
      before: runs.slice(0, index).join(""),
      after: runs.slice(index + 1).join(""),
    };
  };

  await seed(page);
  await caretBeside(page, 0, "after");
  await press(page, "ArrowLeft");
  await press(page, "ArrowRight");
  const midRight = await marker(page);
  expect(around(midRight.runs, fraction).before).toBe("See ");
  expect(around(midRight.runs, fraction).after.startsWith("Q")).toBe(true);

  await page.addInitScript(() => localStorage.removeItem("eqtxt-notepad-v1"));
  await page.goto("/notepad.html");
  await composer.click();
  await page.keyboard.type("See ");
  await setFraction(fraction);
  await page.keyboard.press("Escape");
  await page.keyboard.type(" and");
  await caretBeside(page, 0, "before");
  await press(page, "ArrowRight");
  await press(page, "ArrowLeft");
  const midLeft = await marker(page);
  expect(around(midLeft.runs, fraction).before.endsWith("Q")).toBe(true);
  expect(around(midLeft.runs, fraction).before.startsWith("See")).toBe(true);
  expect(around(midLeft.runs, fraction).after.startsWith(" and")).toBe(true);

  await page.goto("/notepad.html");
  await composer.click();
  await page.keyboard.type("End ");
  await setFraction(fraction);
  await page.keyboard.press("Escape");
  await caretBeside(page, 0, "after");
  await press(page, "ArrowLeft");
  await press(page, "ArrowRight");
  const atEnd = await marker(page);
  expect(around(atEnd.runs, fraction).before).toBe("End ");
  expect(around(atEnd.runs, fraction).after).toBe("Q");

  await page.goto("/notepad.html");
  await composer.click();
  await setFraction(fraction);
  await page.keyboard.press("Escape");
  await page.keyboard.type(" tail");
  await caretBeside(page, 0, "before");
  await press(page, "ArrowRight");
  await press(page, "ArrowLeft");
  const atStart = await marker(page);
  expect(around(atStart.runs, fraction).before).toBe("Q");
  expect(around(atStart.runs, fraction).after.startsWith(" tail")).toBe(true);

  await page.goto("/notepad.html");
  await composer.click();
  await setFraction(String.raw`\frac{1}{2}`);
  await page.keyboard.press("Escape");
  await setFraction(String.raw`\frac{3}{4}`);
  const firstField = page.locator("math-field").nth(0);
  await firstField.evaluate((node) => {
    const field = node as HTMLElement & { position: number; lastOffset: number };
    field.focus();
    field.position = field.lastOffset;
  });
  await firstField.press("ArrowRight");
  const between = await marker(page);
  const first = between.runs.indexOf(String.raw`\frac{1}{2}`);
  const second = between.runs.indexOf(String.raw`\frac{3}{4}`);
  expect(first).toBeGreaterThanOrEqual(0);
  expect(second).toBeGreaterThan(first);
  expect(between.runs.slice(first + 1, second).join("")).toBe("Q");
  const secondField = page.locator("math-field").nth(1);
  await secondField.evaluate((node) => {
    const field = node as HTMLElement & { position: number };
    field.focus();
    field.position = 0;
  });
  await secondField.press("ArrowLeft");
  await page.keyboard.type("L");
  const beforeSecond = await snapshot(page);
  const left = beforeSecond.runs.indexOf(String.raw`\frac{1}{2}`);
  const right = beforeSecond.runs.indexOf(String.raw`\frac{3}{4}`);
  expect(beforeSecond.runs.slice(left + 1, right).join("")).toBe("QL");

  await page.goto("/notepad.html");
  await composer.click();
  await page.keyboard.type("Keep ");
  await setFraction(fraction);
  await caretBeside(page, 0, "after");
  await press(page, "ArrowLeft");
  await page.keyboard.press("Escape");
  const escaped = await marker(page);
  expect(around(escaped.runs, fraction).before).toBe("Keep ");
  expect(around(escaped.runs, fraction).after).toBe("Q");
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

test("backspace through 1234 over abcd does not leave a digit", async ({ page }) => {
  await page.addInitScript(() => localStorage.removeItem("eqtxt-notepad-v1"));
  const composer = page.locator("#composer");
  const fill = async (before: string) => {
    await page.goto("/notepad.html");
    await composer.click();
    if (before) await page.keyboard.type(before);
    await page.getByRole("button", { name: "Insert fraction" }).click();
    const field = page.locator("math-field").last();
    await field.evaluate((node) => {
      const math = node as { value: string };
      math.value = String.raw`\frac{1234}{abcd}`;
      node.dispatchEvent(new Event("input", { bubbles: true }));
    });
    await field.press("Escape");
    await page.keyboard.type("hello");
  };
  const erase = async () => {
    for (let i = 0; i < 40; i += 1) {
      if ((await page.locator("math-field").count()) === 0) return;
      await page.keyboard.press("Backspace");
    }
  };
  await fill("");
  await erase();
  await expect(page.locator("math-field")).toHaveCount(0);
  await expect(composer).not.toContainText("4");

  await fill("Keep ");
  await erase();
  await expect(page.locator("math-field")).toHaveCount(0);
  await expect(composer).not.toContainText("4");
  const kept = (await snapshot(page)).runs.join("");
  expect(kept).not.toMatch(/\d/);
  expect(kept.startsWith("Keep") || kept === "").toBe(true);
});
