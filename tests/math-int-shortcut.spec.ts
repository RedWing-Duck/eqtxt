import { expect, test, type Page } from "@playwright/test";

async function open(page: Page, path: "/notepad.html" | "/versions/3-chat/index.html") {
  await page.addInitScript(() => localStorage.removeItem("eqtxt-notepad-v1"));
  await page.goto(path);
  await page.locator("#composer").click();
}

async function insertMath(page: Page) {
  const mathOn = await page
    .locator("#composer")
    .evaluate((node) => node.classList.contains("math-mode"));
  if (mathOn) await page.keyboard.press("Control+m");
  await page.locator("#composer").click({ button: "right" });
  await page.getByRole("menuitem", { name: "Math", exact: true }).click();
  await expect(page.locator("math-field").last()).toBeFocused();
}

async function fieldState(page: Page) {
  return page.evaluate(() => {
    const fields = [...document.querySelectorAll("math-field")].map((node) => {
      const field = node as { value?: string };
      const root = (node as HTMLElement).shadowRoot;
      const glyphs = root
        ? [...root.querySelectorAll("span")]
            .filter((el) => el.childElementCount === 0 && (el.textContent ?? "").trim())
            .map((el) => el.textContent ?? "")
        : [];
      return { value: field.value ?? "", glyphs };
    });
    const prose = (document.querySelector("#composer")?.textContent ?? "").replace(/[\u200b\ufeff]/g, "");
    return { fields, prose };
  });
}

async function typeIntoAndErase(page: Page, prefix: string) {
  await insertMath(page);
  if (prefix) await page.keyboard.type(prefix);
  const steps: string[] = [];
  for (const key of ["i", "n", "t", "o"]) {
    await page.keyboard.type(key);
    const state = await fieldState(page);
    steps.push(`type ${key} ${state.fields.map((field) => field.value).join(" || ")}`);
  }
  for (let i = 1; i <= 8; i += 1) {
    await page.keyboard.press("Backspace");
    const state = await fieldState(page);
    steps.push(`bs ${i} ${state.fields.map((field) => field.value).join(" || ") || "(none)"}`);
    if (!state.fields.some((field) => field.value.includes("\\int"))) break;
  }
  return steps;
}

test("typing into makes an integral that backspace removes completely", async ({ page }) => {
  await open(page, "/notepad.html");
  const steps = await typeIntoAndErase(page, "");
  expect(steps[0]).toContain("i");
  expect(steps.some((step) => step.includes("\\int"))).toBe(true);
  const end = await fieldState(page);
  expect(end.fields, steps.join("\n")).toEqual([]);
  expect(end.prose).not.toContain("∫");
  expect(end.prose).not.toContain("▢");
});

test("x then into keeps the x and three empty repeats leave nothing", async ({ page }) => {
  await open(page, "/notepad.html");
  await insertMath(page);
  await page.keyboard.type("xinto");
  let state = await fieldState(page);
  for (let i = 0; i < 8 && state.fields.some((field) => field.value.includes("\\int")); i += 1) {
    await page.keyboard.press("Backspace");
    state = await fieldState(page);
  }
  expect(state.fields.map((field) => field.value)).toEqual(["x"]);
  expect(state.prose).not.toContain("∫");
  await page.keyboard.press("Escape");
  for (let round = 0; round < 3; round += 1) {
    const steps = await typeIntoAndErase(page, "");
    state = await fieldState(page);
    expect(state.fields.map((field) => field.value), steps.join("\n")).toEqual(["x"]);
  }
  expect(state.prose).not.toContain("∫");
});

test("chat composer backspace removes the into integral", async ({ page }) => {
  await open(page, "/versions/3-chat/index.html");
  const steps = await typeIntoAndErase(page, "");
  const end = await fieldState(page);
  expect(end.fields, steps.join("\n")).toEqual([]);
  expect(end.prose).not.toContain("∫");
});

test("a new sine after an erased into does not keep the integral", async ({ page }) => {
  await open(page, "/notepad.html");
  await typeIntoAndErase(page, "");
  await insertMath(page);
  await page.keyboard.type("sin");
  await page.keyboard.press("Escape");
  const state = await fieldState(page);
  expect(state.fields.map((field) => field.value).join(" ")).not.toContain("\\int");
  expect(state.fields.some((field) => field.value.includes("sin"))).toBe(true);
  expect(state.prose).not.toContain("∫");
});
