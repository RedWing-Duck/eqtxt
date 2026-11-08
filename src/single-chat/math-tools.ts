import type { MathfieldElement } from "mathlive";
type MenuItem = MathfieldElement["menuItems"][number];

/** Open the native menu without depending on a just-edited caret's pending layout. */
export function showMathTools(
  mf: MathfieldElement,
  modifiers = { alt: false, control: false, shift: false, meta: false },
) {
  const bounds = mf.getBoundingClientRect();
  mf.showMenu({ location: { x: bounds.left, y: bounds.bottom }, modifiers });
}

/** Chat-only customization of MathLive's own accessible menu and insertion engine. */
export function configureMathTools(
  mf: MathfieldElement,
  copyEquation: () => void,
) {
  mf.setAttribute(
    "aria-description",
    "Right-click or press Shift+F10 for mathematical tools. On touch, select an equation and tap Math tools.",
  );
  mf.title =
    "Right-click for mathematical tools · Shift+F10 · Math tools on touch";
  // 0.111.4 does not wire Shift+F10 consistently through its keyboard sink.
  // Scope the bridge to this field and invoke its existing menu command.
  mf.addEventListener(
    "keydown",
    (event) => {
      if (event.isComposing) return;
      if (
        event.key === "ContextMenu" ||
        event.code === "ContextMenu" ||
        (event.shiftKey && event.key === "F10")
      ) {
        event.preventDefault();
        event.stopPropagation();
        showMathTools(mf, {
          alt: event.altKey,
          control: event.ctrlKey,
          shift: event.shiftKey,
          meta: event.metaKey,
        });
      }
    },
    true,
  );
  // menuItems is available only after mount in MathLive 0.111.4.
  mf.addEventListener("mount", () => {
    const defaults = mf.menuItems;
    const insert = (id: string, label: string, latex: string): MenuItem => ({
      id,
      label,
      onMenuSelect: () =>
        mf.executeCommand(["insert", latex, { selectionMode: "placeholder" }]),
    });
    const matrix = defaults.find(
      (item) => "id" in item && item.id === "insert-matrix",
    );
    mf.menuItems = [
      insert("mb-fraction", "Insert fraction", String.raw`\frac{#0}{#?}`),
      insert("mb-root", "Insert square root", String.raw`\sqrt{#0}`),
      {
        id: "mb-exponent",
        label: "Insert exponent",
        onMenuSelect: () => mf.executeCommand("moveToSuperscript"),
      },
      {
        id: "mb-subscript",
        label: "Insert subscript",
        onMenuSelect: () => mf.executeCommand("moveToSubscript"),
      },
      ...(matrix ? [matrix] : []),
      { type: "divider" },
      {
        id: "mb-keyboard",
        label: () =>
          window.mathVirtualKeyboard.visible
            ? "Hide math keyboard"
            : "Show math keyboard",
        onMenuSelect: () => mf.executeCommand("toggleVirtualKeyboard"),
      },
      { id: "mb-copy", label: "Copy equation", onMenuSelect: copyEquation },
      { type: "divider" },
      {
        label: "More mathematical tools",
        submenu: defaults.filter((item) => item !== matrix),
      },
    ];
  });
}
