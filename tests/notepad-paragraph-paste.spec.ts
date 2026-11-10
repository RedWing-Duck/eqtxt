import { expect, test } from "@playwright/test";

test.use({
  permissions: ["clipboard-read", "clipboard-write"],
});

test("pasting a paragraph starts a new line and does not take the caret's marks", async ({
  page,
}) => {
  await page.addInitScript(() => localStorage.removeItem("eqtxt-notepad-v1"));
  await page.goto("/notepad.html");
  const composer = page.locator("#composer");
  await composer.click();
  await page.keyboard.type("The result is plain.");
  await page.evaluate(() => {
    const walker = document.createTreeWalker(
      document.querySelector("#composer")!,
      NodeFilter.SHOW_TEXT,
    );
    let node = walker.nextNode();
    while (node) {
      const text = node.textContent ?? "";
      const at = text.indexOf("result");
      if (at >= 0) {
        const range = document.createRange();
        range.setStart(node, at);
        range.setEnd(node, at + "result".length);
        const selection = getSelection();
        selection?.removeAllRanges();
        selection?.addRange(range);
        break;
      }
      node = walker.nextNode();
    }
  });
  await page.getByRole("button", { name: "Bold", exact: true }).click();
  await page.keyboard.press("Control+a");
  await page.keyboard.press("Control+c");
  await page.keyboard.press("Backspace");
  await page.keyboard.type("End.");
  await page.keyboard.press("Control+a");
  await page.keyboard.press("Control+i");
  await page.keyboard.press("Control+u");
  await page.keyboard.press("Control+End");
  await page.keyboard.press("Control+v");

  const blocks = await composer.evaluate((node) => {
    const document = (
      node as {
        document: {
          blocks: Array<{
            runs: Array<{ kind: string; text?: string; style?: { bold?: boolean; italic?: boolean; underline?: boolean } }>;
          }>;
        };
      }
    ).document;
    return document.blocks.map((block) =>
      block.runs
        .filter((run) => run.kind === "text")
        .map((run) => ({ text: run.text ?? "", style: run.style ?? {} })),
    );
  });
  expect(blocks).toHaveLength(2);
  expect(blocks[0].map((run) => run.text).join("")).toBe("End.");
  expect(blocks[0].every((run) => run.style.italic && run.style.underline)).toBe(true);
  const pasted = blocks[1];
  expect(pasted.map((run) => run.text).join("")).toBe("The result is plain.");
  const result = pasted.find((run) => run.text === "result");
  expect(result?.style.bold).toBe(true);
  expect(result?.style.italic).toBeFalsy();
  expect(result?.style.underline).toBeFalsy();
  for (const run of pasted) {
    if (run.text === "result") continue;
    expect(run.style.italic).toBeFalsy();
    expect(run.style.underline).toBeFalsy();
    expect(run.style.bold).toBeFalsy();
  }

  await page.keyboard.press("Control+a");
  await page.keyboard.press("Backspace");
  await page.keyboard.type("End.");
  await page.keyboard.press("Control+a");
  await page.keyboard.press("Control+i");
  await page.keyboard.press("Control+End");
  await page.evaluate(async () => {
    await navigator.clipboard.writeText("hello world");
  });
  await page.keyboard.press("Control+v");
  const plainBlocks = await composer.evaluate((node) => {
    const document = (
      node as {
        document: {
          blocks: Array<{ runs: Array<{ kind: string; text?: string; style?: { italic?: boolean } }> }>;
        };
      }
    ).document;
    return document.blocks.map((block) =>
      block.runs
        .filter((run) => run.kind === "text")
        .map((run) => ({ text: run.text ?? "", italic: !!run.style?.italic })),
    );
  });
  expect(plainBlocks).toHaveLength(2);
  expect(plainBlocks[1].map((run) => run.text).join("")).toBe("hello world");
  expect(plainBlocks[1].every((run) => !run.italic)).toBe(true);
});
