import { expect, test, type Page } from "@playwright/test";

test.use({ permissions: ["clipboard-read", "clipboard-write"] });

const reply = ["Subtract $y$ from both sides.", "$$", String.raw`\frac{a}{b}`, "$$"].join("\n");

async function openChat(page: Page) {
  await page.addInitScript((stub) => {
    (window as unknown as { __eqtxtChatStub?: () => string }).__eqtxtChatStub = () => stub;
  }, reply);
  await page.setViewportSize({ width: 1100, height: 800 });
  await page.goto("/versions/3-chat/index.html");
}

test("a sent equation bubble hugs the formula", async ({ page }) => {
  await openChat(page);
  const composer = page.locator("#composer");
  await composer.click();
  await page.evaluate(() => navigator.clipboard.writeText("$$\n\\frac{a}{b}\n$$"));
  await page.keyboard.press("Control+v");
  await page.getByRole("button", { name: "Send" }).click();
  const bubble = page.locator(".turn.user .bubble");
  await expect(bubble.locator("math-field")).toHaveCount(1);
  const gap = await bubble.evaluate((node) => {
    const math = node.querySelector("math-field")!;
    const bubbleBox = node.getBoundingClientRect();
    const mathBox = math.getBoundingClientRect();
    return bubbleBox.bottom - mathBox.bottom;
  });
  expect(gap).toBeLessThanOrEqual(16);
  expect(gap).toBeGreaterThan(4);
  await bubble.screenshot({ path: "/cursor/stores/self/artifacts/eqtxt-polish-bubble-after.png" });
});

test("an inline variable sits on the prose baseline", async ({ page }) => {
  await openChat(page);
  const composer = page.locator("#composer");
  await composer.click();
  await page.keyboard.type("Hi");
  await page.getByRole("button", { name: "Send" }).click();
  await expect(page.locator(".turn.assistant")).toBeVisible();
  const delta = await page.locator(".turn.assistant").evaluate((turn) => {
    const text = [...turn.querySelectorAll("span")].find((node) => node.textContent?.includes("Subtract"));
    const glyph = [...(turn.querySelector("math-field")?.shadowRoot?.querySelectorAll("span") ?? [])].find(
      (node) => node.childElementCount === 0 && node.textContent === "y",
    );
    if (!text || !glyph) return null;
    const probe = document.createElement("span");
    probe.textContent = "y";
    probe.style.font = getComputedStyle(text).font;
    text.append(probe);
    const offset = glyph.getBoundingClientRect().bottom - probe.getBoundingClientRect().bottom;
    probe.remove();
    return offset;
  });
  expect(delta).not.toBeNull();
  expect(Math.abs(delta!)).toBeLessThanOrEqual(1);
  await page.locator(".turn.assistant .bubble").first().screenshot({
    path: "/cursor/stores/self/artifacts/eqtxt-polish-inline-after.png",
  });
});

test("an empty fraction denominator does not cover the numerator", async ({ page }) => {
  await openChat(page);
  const composer = page.locator("#composer");
  await composer.click();
  await page.evaluate(() => navigator.clipboard.writeText(String.raw`$\frac{1}{\placeholder{}}$`));
  await page.keyboard.press("Control+v");
  const field = composer.locator("math-field");
  await expect(field).toHaveCount(1);
  await field.click();
  const boxes = await field.evaluate((node) => {
    const root = node.shadowRoot!;
    const line = root.querySelector(".ML__frac-line")!.getBoundingClientRect();
    const placeholders = [...root.querySelectorAll("span")].filter((item) =>
      item.className.includes("placeholder") || item.childElementCount === 0 && /[▢□◻◼■]/.test(item.textContent || ""),
    ).map((item) => {
      const box = item.getBoundingClientRect();
      return {
        top: box.top,
        bottom: box.bottom,
        h: box.height,
        c: item.className,
        p: item.parentElement?.className ?? "",
        t: item.textContent,
      };
    });
    const numeral = [...root.querySelectorAll("span")].find(
      (item) => item.childElementCount === 0 && item.textContent === "1",
    )?.getBoundingClientRect();
    return {
      lineTop: line.top,
      lineBottom: line.bottom,
      placeholders,
      numeralBottom: numeral?.bottom ?? null,
    };
  });
  await field.screenshot({ path: "/cursor/stores/self/artifacts/eqtxt-polish-fraction-after.png" });
  expect(boxes.placeholders.length).toBeGreaterThan(0);
  for (const placeholder of boxes.placeholders) {
    expect(placeholder.top).toBeGreaterThanOrEqual(boxes.lineBottom + 3);
    expect(placeholder.bottom).toBeGreaterThan(boxes.lineBottom + 8);
  }
  if (boxes.numeralBottom !== null) expect(boxes.numeralBottom).toBeLessThanOrEqual(boxes.lineTop + 2);
});

const fractionReply =
  "Subtract $y$ from both sides and rearrange to get $\\frac{3x}{4} = 6 - y$. Multiply by $\\frac{4}{3}$ to get $x = \\frac{4}{3}(6 - y) = 8 - \\frac{4y}{3}$.";

test("rendered denominators stay inside the math field", async ({ page }) => {
  await page.addInitScript((stub) => {
    (window as unknown as { __eqtxtChatStub?: () => string }).__eqtxtChatStub = () => stub;
  }, fractionReply);
  await page.setViewportSize({ width: 1100, height: 800 });
  await page.goto("/versions/3-chat/index.html");
  const composer = page.locator("#composer");
  await composer.click();
  await page.evaluate(() => navigator.clipboard.writeText(String.raw`Solve for x, $y=6-\frac{3x}{4}$`));
  await page.keyboard.press("Control+v");
  await page.getByRole("button", { name: "Send" }).click();
  await expect(page.locator(".turn.assistant math-field").first()).toBeVisible();
  const fields = page.locator(".turn math-field");
  await expect.poll(() => fields.count()).toBeGreaterThan(1);
  const clipped = await fields.evaluateAll((nodes) =>
    nodes.map((node) => {
      const host = node.getBoundingClientRect();
      const root = node.shadowRoot;
      const style = getComputedStyle(node);
      const denoms = !root
        ? []
        : [...root.querySelectorAll(".ML__frac-line")].flatMap((line) => {
            const bar = line.getBoundingClientRect();
            return [...root.querySelectorAll("span")]
              .filter((item) => item.childElementCount === 0 && /^[0-9xy]$/.test(item.textContent || ""))
              .map((item) => {
                const box = item.getBoundingClientRect();
                return { text: item.textContent || "", top: box.top, bottom: box.bottom, height: box.height, mid: (box.top + box.bottom) / 2 };
              })
              .filter((glyph) => glyph.mid > bar.bottom);
          });
      return {
        overflow: style.overflow,
        hostBottom: host.bottom,
        hostTop: host.top,
        slot: node.hasAttribute("data-eqtxt-denom-slot"),
        readOnly: (node as { readOnly?: boolean }).readOnly === true,
        denoms,
      };
    }),
  );
  const glyphs = clipped.flatMap((field) => field.denoms);
  expect(glyphs.some((glyph) => glyph.text === "4")).toBe(true);
  expect(glyphs.some((glyph) => glyph.text === "3")).toBe(true);
  for (const field of clipped) {
    expect(field.readOnly).toBe(true);
    expect(field.slot).toBe(false);
    expect(field.overflow).toBe("visible");
    if (field.denoms.length === 0) continue;
    for (const glyph of field.denoms) {
      expect(glyph.height).toBeGreaterThan(8);
      expect(glyph.top).toBeGreaterThanOrEqual(field.hostTop - 0.5);
      expect(glyph.bottom).toBeLessThanOrEqual(field.hostBottom + 0.5);
    }
  }
});
