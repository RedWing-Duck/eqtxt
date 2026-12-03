(() => {
  const launcher = document.createElement("button");
  launcher.type = "button";
  launcher.className = "eqtxt-extension-launcher";
  launcher.textContent = "fx";
  launcher.title = "Open EQtxt";
  launcher.setAttribute("aria-haspopup", "dialog");
  launcher.hidden = true;
  document.body.append(launcher);

  const siteSelector = eqtxtInputSelectors[location.hostname];
  let target;
  let panel;

  function findInput(element) {
    if (!(element instanceof HTMLElement)) return;
    const input = (siteSelector && element.closest(siteSelector)) ||
      element.closest(eqtxtInputSelectors.fallback);
    if (input instanceof HTMLTextAreaElement) {
      return input.disabled || input.readOnly ? undefined : input;
    }
    if (element.isContentEditable && input?.isContentEditable) {
      let editable = input;
      while (editable.parentElement?.isContentEditable) editable = editable.parentElement;
      return editable;
    }
  }

  function positionLauncher() {
    const rect = target?.isConnected && target.getBoundingClientRect();
    launcher.hidden = Boolean(panel) || !rect || rect.bottom <= 0 ||
      rect.top >= innerHeight || rect.right <= 0 || rect.left >= innerWidth;
    if (launcher.hidden) return;
    launcher.style.left = `${Math.max(4, Math.min(innerWidth - 36, rect.right - 34))}px`;
    launcher.style.top = `${Math.max(4, rect.top >= 36 ? rect.top - 34 : rect.top + 4)}px`;
  }

  function updateTarget() {
    if (panel || document.activeElement === launcher) return;
    target = findInput(document.activeElement);
    positionLauncher();
  }

  function insertText(input, text, selection) {
    if (!input.isConnected || !text || findInput(input) !== input) return;
    input.focus();
    if (input instanceof HTMLTextAreaElement) {
      const start = Math.min(selection.start, input.value.length);
      const end = Math.min(selection.end, input.value.length);
      const value = input.value.slice(0, start) + text + input.value.slice(end);
      // Bypass framework-installed setters so the native input event reports a change.
      Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value").set.call(input, value);
      input.setSelectionRange(start + text.length, start + text.length);
    } else {
      const current = window.getSelection();
      if (!current) return;
      const range = selection.range;
      const insertion = range && input.contains(range.commonAncestorContainer)
        ? range
        : document.createRange();
      if (insertion !== range) {
        insertion.selectNodeContents(input);
        insertion.collapse(false);
      }
      current.removeAllRanges();
      current.addRange(insertion);
      // Chromium emits the input event itself after a successful editing command.
      if (document.execCommand("insertText", false, text)) return;
      insertion.deleteContents();
      const node = document.createTextNode(text);
      insertion.insertNode(node);
      current.collapse(node, node.length);
    }
    input.dispatchEvent(new InputEvent("input", {
      bubbles: true, composed: true, inputType: "insertText", data: text,
    }));
  }

  function openEditor() {
    const input = target;
    if (panel || !input?.isConnected || findInput(input) !== input) return;
    const current = window.getSelection();
    const selection = input instanceof HTMLTextAreaElement
      ? { start: input.selectionStart, end: input.selectionEnd }
      : { range: current?.rangeCount ? current.getRangeAt(0).cloneRange() : undefined };

    const dialog = document.createElement("dialog");
    dialog.className = "eqtxt-extension-panel";
    dialog.setAttribute("aria-label", "EQtxt");
    const card = document.createElement("div");
    card.className = "composer-card";
    const field = document.createElement("div");
    card.append(field);

    const controls = document.createElement("div");
    controls.className = "eqtxt-extension-controls";
    const cancel = document.createElement("button");
    cancel.type = "button";
    cancel.textContent = "Cancel";
    const confirm = document.createElement("button");
    confirm.type = "button";
    confirm.textContent = "Insert draft";
    controls.append(cancel, confirm);
    dialog.append(card, controls);
    document.body.append(dialog);

    const editor = Eqtxt.attachEqtxt(field, {
      variant: "chat",
      fontsDirectory: document.documentElement.dataset.eqtxtExtensionFonts,
    });

    // The renderer mounts its fixed caret on the body. Keep it in the modal's top layer.
    const caret = document.body.lastElementChild;
    if (caret?.matches("[data-math-caret]")) dialog.append(caret);

    function finish(text) {
      editor.destroy();
      dialog.close();
      dialog.remove();
      panel = undefined;
      if (input.isConnected) input.focus();
      insertText(input, text, selection);
      updateTarget();
    }

    cancel.addEventListener("click", () => finish(""));
    confirm.addEventListener("click", () => finish(editor.getDraft().text));
    dialog.addEventListener("cancel", (event) => {
      event.preventDefault();
      finish("");
    });
    // Handle Escape before MathLive can consume it inside a formula.
    dialog.addEventListener("keydown", (event) => {
      if (event.key !== "Escape") return;
      event.preventDefault();
      event.stopPropagation();
      finish("");
    }, true);

    panel = dialog;
    positionLauncher();
    dialog.showModal();
    editor.focus();
  }

  launcher.addEventListener("mousedown", (event) => event.preventDefault());
  launcher.addEventListener("click", openEditor);
  document.addEventListener("focusin", updateTarget);
  document.addEventListener("focusout", () => queueMicrotask(updateTarget));
  window.addEventListener("scroll", positionLauncher, { capture: true, passive: true });
  window.addEventListener("resize", positionLauncher);
  updateTarget();
})();
