import { listMarker } from "../model/lists";
import { field, syncMathLayout } from "../editor";
import {
  id,
  message,
  mathRun,
  textRun,
  transfer,
  type Message,
  type MathRun,
  type Run,
} from "../sdk";
import {
  prepare,
  readPaste,
  readStructured,
  writeCopy,
  writeStructured,
  type Report,
} from "../clipboard/interop";
import { copyAsText, type CopyAsFormat } from "../clipboard/representations";
import { checkedMessage, hasContent } from "./document";
import { configureMathTools, showMathTools } from "./math-tools";
import {
  cleanStyle,
  paintStyle,
  sameStyle,
  styleFromElement,
  type TextStyle,
} from "./marks";
import { isParagraphPaste, spacesBesideMath } from "./spacing";
import type { MathfieldElement } from "mathlive";

const keyboardUpdateDeferred = Symbol.for("eqtxt.deferVirtualKeyboard");

/** Keep the math keyboard from rewriting itself inside a cut or input event. */
function deferVirtualKeyboardUpdates() {
  const keyboard = window.mathVirtualKeyboard as
    | (typeof window.mathVirtualKeyboard & { [keyboardUpdateDeferred]?: boolean })
    | undefined;
  if (!keyboard?.update || keyboard[keyboardUpdateDeferred]) return;
  const original = keyboard.update.bind(keyboard);
  let frame = 0;
  let latest: unknown;
  keyboard.update = ((mathfield: unknown) => {
    latest = mathfield;
    if (frame) return;
    frame = requestAnimationFrame(() => {
      frame = 0;
      const current = latest;
      latest = undefined;
      if (current === undefined) return;
      try {
        original(current as Parameters<typeof original>[0]);
      } catch {
        /* The field can be removed before the frame runs. */
      }
    });
  }) as typeof keyboard.update;
  keyboard[keyboardUpdateDeferred] = true;
}

export class Composer {
  private draft = message();
  private fields = new Map<HTMLElement, MathRun>();
  private saved?: Range;
  private undoStack: Message[] = [];
  private redoStack: Message[] = [];
  private lastMath?: HTMLElement;
  private menu?: HTMLDivElement;
  private composing = false;
  /** Set only by Ctrl/Cmd+V, Shift+Insert, or the Paste command. Startup must not paste. */
  private pasteArmed = false;
  /** Drops a stale caret repair when a newer exit or edit wins. */
  private caretTicket = 0;
  /** Ctrl+X already copied and deleted, so the following cut event must not run. */
  private suppressMathCutEvent = false;
  /** While on, typing at the caret enters inline math on that spot. */
  private mathMode = false;
  private gutter?: HTMLButtonElement;
  private caretMark?: HTMLDivElement;
  private proseSlot?: HTMLSpanElement;
  private caretQueued = 0;
  constructor(
    readonly root: HTMLDivElement,
    private changed: () => void,
    private notify: (s: string) => void,
    private clipboard: (r: Report) => void,
    private send: () => void,
  ) {
    root.contentEditable = this.reading ? "false" : "true";
    if (this.reading) {
      root.tabIndex = 0;
      root.setAttribute("role", "document");
      root.setAttribute("aria-label", "Message");
      root.setAttribute("aria-readonly", "true");
      root.spellcheck = false;
    } else {
      root.setAttribute("role", "textbox");
      root.setAttribute("aria-label", "Message composer");
      root.setAttribute("aria-multiline", "true");
      root.spellcheck = true;
    }
    deferVirtualKeyboardUpdates();
    this.render();
    Object.defineProperty(root, "document", { get: () => this.document });
    document.addEventListener("selectionchange", () => {
      const s = window.getSelection();
      if (
        s?.rangeCount &&
        (s.anchorNode === root || root.contains(s.anchorNode)) &&
        (this.reading || !this.mathTarget(s.anchorNode))
      )
        this.saved = s.getRangeAt(0).cloneRange();
    });
    root.addEventListener("click", (event) => {
      if (event.target instanceof Element && event.target.closest("[data-href]"))
        event.preventDefault();
    });
    root.addEventListener("compositionstart", () => {
      if (this.reading) return;
      this.composing = true;
    });
    root.addEventListener("compositionend", () => {
      if (this.reading) return;
      this.composing = false;
      this.capture();
    });
    root.addEventListener("input", () => {
      ++this.caretTicket;
      if (this.reading) return;
      this.capture();
    });
    root.addEventListener("keyup", (event) => {
      if (event.key === "v" || event.key === "V" || event.key === "Insert")
        this.pasteArmed = false;
    });
    root.addEventListener("keydown", (e) => {
      if (this.reading) {
        const key = e.key.toLowerCase();
        if ((e.ctrlKey || e.metaKey) && !e.altKey && !e.shiftKey && key === "a") {
          e.preventDefault();
          this.selectAll();
          return;
        }
        if ((e.ctrlKey || e.metaKey) && !e.altKey && !e.shiftKey && key === "c") return;
        e.preventDefault();
        return;
      }
      if (
        ((e.ctrlKey || e.metaKey) && !e.altKey && !e.shiftKey && e.key.toLowerCase() === "v") ||
        (e.shiftKey && !e.ctrlKey && !e.metaKey && !e.altKey && e.key === "Insert")
      )
        this.pasteArmed = true;
      if (this.mathTarget(e.target as Node)) return;
      if (e.key === "Escape" && this.mathMode && !this.menu) {
        e.preventDefault();
        this.exitMathMode();
        return;
      }
      if (this.inCodeBlock() && e.key === "Enter") {
        e.preventDefault();
        this.insertLiteral("\n");
        return;
      }
      if (this.mathMode && this.plainChar(e) && !this.inCodeBlock()) {
        this.openMathWithKey(e);
        return;
      }
      if (e.isComposing || this.composing || e.keyCode === 229) return;
      if ((e.ctrlKey || e.metaKey) && !e.altKey) {
        const key = e.key.toLowerCase();
        if (key === "z" || key === "y") {
          e.preventDefault();
          this.history(key === "y" || e.shiftKey);
          return;
        }
        if (!e.shiftKey && key === "b") {
          e.preventDefault();
          this.bold();
          return;
        }
        if (!e.shiftKey && key === "i") {
          e.preventDefault();
          this.italic();
          return;
        }
        if (!e.shiftKey && key === "u") {
          e.preventDefault();
          this.underline();
          return;
        }
        if (!e.shiftKey && key === "x") {
          e.preventDefault();
          this.cutSelection();
          return;
        }
      }
      if (e.key === "Tab" && getSelection()?.isCollapsed) {
        const [p] = this.currentParagraphs();
        if (p?.dataset.list) {
          const prefix = this.range().cloneRange();
          prefix.setStart(p, 0);
          if (!prefix.toString() && !prefix.cloneContents().querySelector("math-field")) {
            e.preventDefault();
            p.dataset.level = String(Math.max(0, Math.min(2, Number(p.dataset.level) + (e.shiftKey ? -1 : 1))));
            this.capture();
            return;
          }
        }
      }
      if (e.key === "Enter") {
        e.preventDefault();
        if (e.shiftKey || this.currentParagraphs()[0]?.dataset.list) this.paragraph();
        else this.send();
      }
    });
    root.addEventListener(
      "paste",
      (e) => {
        if (this.reading) {
          e.preventDefault();
          e.stopPropagation();
          return;
        }
        if (!e.clipboardData) return;
        // Notepad ignores unarmed paste so a launch-time clipboard event cannot import itself.
        // Chat still accepts a paste event, including the tests that dispatch one directly.
        if (this.root.dataset.notepad === "true" && !this.pasteArmed) {
          e.preventDefault();
          e.stopPropagation();
          return;
        }
        this.pasteArmed = false;
        // Ordinary numeric/prose paste inside an equation belongs to MathLive's own editor.
        if (
          this.mathTarget(e.target as Node) &&
          e.clipboardData.types.every((t) => t === "text/plain") &&
          !/\\[([]/.test(e.clipboardData.getData("text/plain"))
        )
          return;
        e.preventDefault();
        e.stopPropagation();
        try {
          if (this.inCodeBlock()) {
            this.insertLiteral(e.clipboardData.getData("text/plain"));
            return;
          }
          const result = readPaste(e.clipboardData);
          this.insert(result.message);
          this.clipboard(result.report);
          this.notify(
            result.report.nativeStructureRecovered
              ? "Pasted editable message."
              : "Pasted text. Only explicit mathematical delimiters are reconstructed.",
          );
        } catch (err) {
          this.notify(
            `Paste failed: ${err instanceof Error ? err.message : String(err)}`,
          );
        }
      },
      true,
    );
    root.addEventListener(
      "copy",
      (e) => {
        if (this.reading) return;
        const selection = getSelection();
        const host =
          this.mathTarget(e.target as Node) ??
          (selection ? this.mathTarget(selection.anchorNode) : undefined);
        if (host) {
          const run = this.selectedEquation(host);
          if (run) {
            try {
              this.clipboard(writeCopy(e, run));
              e.stopPropagation();
              this.notify("Copied selected equation.");
            } catch (err) {
              this.notify(`Copy failed: ${String(err)}`);
            }
            return;
          }
        }
        if (!selection?.rangeCount || selection.isCollapsed) return;
        if (
          !this.root.contains(selection.anchorNode) &&
          !this.root.contains(selection.focusNode)
        )
          return;
        const range = selection.getRangeAt(0);
        let picked: Message;
        try {
          picked = this.messageFromRange(range);
        } catch {
          return;
        }
        const includesMath = picked.blocks.some((block) =>
          block.runs.some((run) => run.kind === "math"),
        );
        const includesStyle = picked.blocks.some(
          (block) =>
            !!block.align ||
            block.runs.some((run) => run.kind === "text" && !!run.style),
        );
        if (!includesMath && !includesStyle) return;
        try {
          this.clipboard(writeCopy(e, picked));
          e.stopPropagation();
          this.notify("Copied the selection.");
        } catch (err) {
          this.notify(`Copy failed: ${String(err)}`);
        }
      },
      true,
    );
    root.addEventListener(
      "cut",
      (e) => {
        if (this.reading) {
          e.preventDefault();
          e.stopPropagation();
          return;
        }
        if (!e.clipboardData) return;
        if (this.mathTarget(e.target as Node)) return;
        const picked = this.selectedMessage();
        if (!picked) return;
        const includesMath = picked.blocks.some((block) =>
          block.runs.some((run) => run.kind === "math"),
        );
        if (!includesMath) return;
        try {
          this.clipboard(writeCopy(e, picked));
          getSelection()?.getRangeAt(0).deleteContents();
          this.capture();
          this.notify("Cut the selection.");
        } catch (err) {
          this.notify(`Cut failed: ${String(err)}`);
        }
      },
      true,
    );
    root.addEventListener(
      "contextmenu",
      (event) => {
        if (this.root.dataset.notepad !== "true") return;
        event.preventDefault();
        event.stopPropagation();
        if (this.reading) {
          const selection = getSelection();
          if (
            selection?.rangeCount &&
            !selection.isCollapsed &&
            selection.anchorNode &&
            this.root.contains(selection.anchorNode)
          )
            this.saved = selection.getRangeAt(0).cloneRange();
          if (this.saved && !this.saved.collapsed) {
            selection?.removeAllRanges();
            selection?.addRange(this.saved);
          }
          this.showReadingMenu(event.clientX, event.clientY);
          return;
        }
        const host = this.mathTarget(event.target as Node);
        const field = host?.querySelector("math-field") as MathfieldElement | null;
        if (!host && !this.pointInSelection(event.clientX, event.clientY))
          this.caretFromPoint(event.clientX, event.clientY);
        this.showDocumentMenu(event.clientX, event.clientY, field ?? undefined);
      },
      true,
    );
    document.addEventListener(
      "keydown",
      (event) => {
        if (this.reading) return;
        if (this.mathTarget(event.target as Node) || !this.plainMotion(event)) return;
        const anchor = getSelection()?.anchorNode;
        if (!anchor || !this.root.contains(anchor)) return;
        const touched = this.crossEquationEdge(event);
        if (!touched)
          this.edgeLog(
            `keydown ${event.key} sel=${this.describeSelection()} para=${this.describeParagraph(getSelection()?.anchorNode ?? null)} sibs=${this.describeSiblings(getSelection()?.anchorNode ?? null)}`,
          );
      },
      true,
    );
    document.addEventListener(
      "beforeinput",
      (event) => {
        const target = event.target as Node | null;
        if (!target || (target !== this.root && !this.root.contains(target))) return;
        if (this.reading) {
          event.preventDefault();
          return;
        }
        if (!event.inputType.startsWith("delete")) return;
        // MathLive owns a cut, a drag-delete, and any delete aimed at an open field.
        if (
          event.inputType === "deleteByCut" ||
          event.inputType === "deleteByDrag" ||
          this.mathTarget(target)
        )
          return;
        this.edgeLog(
          `beforeinput ${event.inputType} cancelable=${event.cancelable} target=${target.nodeName} ranges=${this.describeRanges(event)} sel=${this.describeSelection()}`,
        );
        const ranges =
          typeof event.getTargetRanges === "function" ? event.getTargetRanges() : [];
        let host: HTMLElement | undefined;
        for (const range of ranges) {
          host = this.widgetDeletion(range);
          if (host) break;
        }
        const inside = this.mathTarget(target) || this.mathTarget(document.activeElement);
        if (inside && !host) return;
        if (!host) {
          const side = event.inputType.includes("Forward") ? "after" : "before";
          host = this.equationTouching(side);
        }
        if (!host) return;
        event.preventDefault();
        this.edgeLog(`blocked ${event.inputType}`);
        const side = event.inputType.includes("Forward") ? "after" : "before";
        this.placeInEquation(host, side === "before" ? "end" : "start");
      },
      true,
    );
    document.addEventListener("selectionchange", () => {
      this.markSelection();
      this.trackCaret();
    });
    document.addEventListener(
      "pointerdown",
      (event) => {
        if (this.reading) return;
        const element = event.target instanceof Element ? event.target : null;
        const command = element?.closest("[data-command]")?.getAttribute("data-command") ?? "";
        if (!command.includes("cutToClipboard")) return;
        const field = this.activeMathField();
        if (!field || field.selectionIsCollapsed) return;
        event.preventDefault();
        event.stopPropagation();
        this.cutMathSelection(field);
      },
      true,
    );
    document.addEventListener("mousedown", (event) => {
      if (this.menu && !this.menu.contains(event.target as Node)) this.closeMenu();
    });
    document.addEventListener("keydown", (event) => {
      if (event.key === "Escape") this.closeMenu();
    });
    if (!this.reading) this.mountMathChrome();
    if (this.reading) {
      root.addEventListener("pointerup", () => {
        root.focus({ preventScroll: true });
      });
      document.addEventListener("copy", (event) => this.copyReading(event), true);
      document.addEventListener(
        "cut",
        (event) => {
          if (!this.ownsSelection()) return;
          event.preventDefault();
          event.stopPropagation();
        },
        true,
      );
    }
  }
  /** A transcript message: selectable, never editable. */
  private get reading() {
    return this.root.dataset.reading === "true";
  }
  get document(): Message {
    return checkedMessage(this.draft);
  }
  clear() {
    window.mathVirtualKeyboard.hide();
    this.draft = message();
    this.undoStack = [];
    this.redoStack = [];
    this.render();
    this.focusEnd();
    this.changed();
  }
  /** Replace the whole document without inventing an undo step back to the previous draft. */
  loadDocument(input: Message) {
    window.mathVirtualKeyboard.hide();
    this.undoStack = [];
    this.redoStack = [];
    this.draft = transfer(checkedMessage(input));
    this.render();
    if (!this.reading) this.focusEnd();
    this.changed();
  }
  private mathTarget(n: Node | null): HTMLElement | undefined {
    if (!(n instanceof Element)) n = n?.parentElement ?? null;
    return n instanceof Element
      ? (n.closest<HTMLElement>(".composer-math") ?? undefined)
      : undefined;
  }
  private selectedEquation(host: HTMLElement): MathRun | undefined {
    const mf = host.querySelector("math-field") as MathfieldElement;
    if (mf.selectionIsCollapsed) return;
    const source = mf.getValue(mf.selection);
    if (!source) return;
    const ranges = mf.selection.ranges;
    const whole =
      ranges.length === 1 &&
      Math.min(...ranges[0]) === 0 &&
      Math.max(...ranges[0]) === mf.lastOffset;
    const stored = this.fields.get(host)!;
    const run = whole ? structuredClone(stored) : mathRun(source);
    if (!whole) run.metadata.origin = "selection:mathlive";
    run.mode = stored.mode;
    return run;
  }
  private placeholder(p: HTMLElement) {
    if (!p.lastChild || !(p.lastChild instanceof HTMLBRElement)) {
      const br = document.createElement("br");
      br.dataset.placeholder = "true";
      p.append(br);
    }
  }
  private mathNode(run: MathRun): HTMLElement {
    const host = document.createElement("span");
    host.className = `composer-math ${run.mode}`;
    host.contentEditable = "false";
    host.dataset.mathId = run.id;
    this.fields.set(host, run);
    const mf = field(
      run,
      () => {
        if (!this.vacantMath(mf.getValue())) host.dataset.mathUsed = "true";
        this.capture();
      },
      () => {
        this.lastMath = host;
        const r = document.createRange();
        r.setStartAfter(host);
        this.saved = r;
      },
    );
    if (this.reading) {
      mf.readOnly = true;
      syncMathLayout(mf);
      host.append(mf);
      return host;
    }
    configureMathTools(mf, () => {
      void writeStructured(run)
        .then((report) => {
          this.clipboard(report);
          this.notify("Equation copied.");
        })
        .catch((error) =>
          this.notify(
            `Copy failed: ${String(error)} Use Ctrl+C on a selected equation.`,
          ),
        );
    });
    host.addEventListener(
      "keydown",
      (e) => {
        // MathLive can handle Ctrl+C internally without a DOM copy event.
        // Preserve EQtxt's rich representation for an explicit math selection.
        if (
          (e.ctrlKey || e.metaKey) &&
          !e.altKey &&
          !e.shiftKey &&
          !e.isComposing &&
          e.key.toLowerCase() === "c"
        ) {
          const selected = this.selectedEquation(host);
          if (
            selected &&
            typeof navigator.clipboard?.write === "function" &&
            typeof ClipboardItem !== "undefined"
          ) {
            e.preventDefault();
            e.stopImmediatePropagation();
            void writeStructured(selected)
              .then((report) => {
                this.clipboard(report);
                this.notify("Copied selected equation.");
              })
              .catch((error) =>
                this.notify(
                  `Copy failed: ${String(error)} Use the browser Copy menu for the selection.`,
                ),
              );
            return;
          }
        }
        if (
          (e.ctrlKey || e.metaKey) &&
          !e.altKey &&
          !e.shiftKey &&
          !e.isComposing &&
          e.key.toLowerCase() === "x" &&
          !mf.selectionIsCollapsed
        ) {
          e.preventDefault();
          e.stopImmediatePropagation();
          this.suppressMathCutEvent = true;
          this.cutMathSelection(mf);
          return;
        }
        if (e.key === "Escape") {
          if (this.menu) return;
          e.preventDefault();
          e.stopPropagation();
          if (this.mathMode) this.exitMathMode();
          else this.after(host);
          return;
        }
        if (
          this.root.dataset.notepad === "true" &&
          (e.key === "ContextMenu" ||
            e.code === "ContextMenu" ||
            (e.shiftKey && e.key === "F10"))
        ) {
          e.preventDefault();
          e.stopImmediatePropagation();
          const bounds = mf.getBoundingClientRect();
          this.showDocumentMenu(bounds.left, bounds.bottom, mf);
          return;
        }
        if (this.plainMotion(e) && this.editInsideEquation(mf, e)) return;
        if (this.plainMotion(e)) this.moveInsideEquation(host, mf, e);
      },
      true,
    );
    host.addEventListener(
      "cut",
      (event) => {
        if (this.suppressMathCutEvent) {
          event.preventDefault();
          event.stopPropagation();
          this.suppressMathCutEvent = false;
          return;
        }
        if (mf.selectionIsCollapsed || !event.clipboardData) return;
        const selected = this.selectedEquation(host);
        if (!selected) return;
        event.preventDefault();
        event.stopPropagation();
        event.clipboardData.setData("text/plain", this.equationClipboardText(selected));
        this.removeMathSelection(mf);
        this.notify("Cut the selection.");
      },
      true,
    );
    mf.addEventListener("move-out", (event: Event) => {
      const direction = (event as CustomEvent).detail.direction;
      if (["forward", "backward"].includes(direction)) {
        event.preventDefault();
        if (this.mathMode && this.vacantMath(mf.getValue())) {
          this.removeMathHost(host);
          return;
        }
        if (direction === "forward") this.after(host);
        else this.before(host);
      }
    });
    mf.addEventListener("selection-change", () => this.trackCaret());
    mf.addEventListener("input", () => this.trackCaret());
    host.append(mf);
    // An unfocused equation is one object in the paragraph selection. A click
    // still edits it; a drag keeps the surrounding words and the equation.
    host.addEventListener("pointerdown", (event) => {
      if (event.button !== 0 || mf.matches(":focus")) return;
      const startX = event.clientX;
      const startY = event.clientY;
      const finish = (up: PointerEvent) => {
        window.removeEventListener("pointerup", finish);
        if (Math.hypot(up.clientX - startX, up.clientY - startY) > 4) return;
        mf.focus();
      };
      window.addEventListener("pointerup", finish);
    });
    return host;
  }
  /** Include an inline equation that sits between the selection ends even when the browser skips it. */
  private covered(range: Range, node: Node): boolean {
    try {
      if (range.intersectsNode(node)) return true;
    } catch {
      return false;
    }
    const start = range.startContainer;
    const end = range.endContainer;
    if (start.contains(node) || end.contains(node)) return false;
    const afterStart = !!(
      start.compareDocumentPosition(node) & Node.DOCUMENT_POSITION_FOLLOWING
    );
    const beforeEnd = !!(
      end.compareDocumentPosition(node) & Node.DOCUMENT_POSITION_PRECEDING
    );
    return afterStart && beforeEnd;
  }
  private selectedText(node: Text, range: Range): string {
    const text = node.textContent ?? "";
    if (!text || !this.covered(range, node)) return "";
    let start = 0;
    let end = text.length;
    if (range.startContainer === node) start = range.startOffset;
    else if (range.startContainer === node.parentNode) {
      const index = Array.prototype.indexOf.call(node.parentNode.childNodes, node);
      if (range.startOffset > index) start = text.length;
    }
    if (range.endContainer === node) end = range.endOffset;
    else if (range.endContainer === node.parentNode) {
      const index = Array.prototype.indexOf.call(node.parentNode.childNodes, node);
      if (range.endOffset <= index) end = 0;
    }
    return end > start ? this.visibleText(text.slice(start, end)) : "";
  }
  private messageFromRange(range: Range): Message {
    const blocks: Message["blocks"] = [];
    const containers = [...this.root.childNodes];
    for (const container of containers.length ? containers : [this.root]) {
      const runs: Run[] = [];
      let pending = "";
      let pendingStyle: TextStyle | undefined;
      const flush = () => {
        if (!pending) return;
        const run = textRun();
        run.text = pending;
        const style = cleanStyle(pendingStyle);
        if (style) run.style = style;
        runs.push(run);
        pending = "";
        pendingStyle = undefined;
      };
      const addText = (text: string, style: TextStyle | undefined) => {
        if (!text) return;
        const cleaned = cleanStyle(style);
        if (pending && !sameStyle(pendingStyle, cleaned)) flush();
        if (!pending) pendingStyle = cleaned;
        pending += text;
      };
      const visit = (node: Node, inherited: TextStyle) => {
        if (node instanceof HTMLElement && (node.dataset.placeholder || node.dataset.caretSlot)) return;
        if (node instanceof HTMLElement && this.fields.has(node)) {
          if (!this.covered(range, node)) return;
          flush();
          const stored = this.fields.get(node)!;
          const copy = structuredClone(stored);
          const mf = node.querySelector("math-field") as MathfieldElement | null;
          if (mf) copy.source = mf.getValue();
          runs.push(copy);
          return;
        }
        if (node.nodeType === Node.TEXT_NODE) {
          addText(this.selectedText(node as Text, range), inherited);
          return;
        }
        if (node instanceof HTMLElement && node.tagName === "BR") {
          if (this.covered(range, node)) addText("\n", inherited);
          return;
        }
        if (!(node instanceof HTMLElement)) return;
        const next = styleFromElement(node, inherited);
        for (const child of node.childNodes) visit(child, next);
      };
      visit(container, {});
      flush();
      if (runs.length) {
        const block: Message["blocks"][number] = { id: id(), kind: "paragraph", runs };
        const align = this.blockAlign(container);
        if (align) block.align = align;
        if (container instanceof HTMLElement && container.dataset.codeBlock) block.codeBlock = true;
        const list = this.blockList(container);
        if (list) block.list = list;
        const heading = this.blockHeading(container);
        if (heading) block.heading = heading;
        blocks.push(block);
      }
    }
    if (!blocks.length) throw new Error("empty selection");
    const doc = message();
    doc.blocks = blocks;
    return checkedMessage(doc);
  }
  /** Keep an equation beside the surrounding words, not buried inside a text span. */
  private liftMath(host: HTMLElement) {
    const paragraph = host.closest<HTMLElement>(".composer-paragraph");
    if (!paragraph) return;
    while (host.parentElement && host.parentElement !== paragraph) {
      const parent = host.parentElement;
      const rest = parent.cloneNode(false) as HTMLElement;
      if (rest.dataset.textId) rest.dataset.textId = id();
      delete rest.dataset.blockId;
      while (host.nextSibling) rest.append(host.nextSibling);
      parent.after(host);
      if (rest.childNodes.length) host.after(rest);
      if (!parent.childNodes.length) parent.remove();
    }
  }
  private markSelection() {
    const selection = getSelection();
    const range =
      selection && selection.rangeCount && !selection.isCollapsed
        ? selection.getRangeAt(0)
        : undefined;
    const inside =
      !!range &&
      (!!selection?.anchorNode && this.root.contains(selection.anchorNode));
    for (const host of this.fields.keys()) {
      let on = false;
      if (inside && range) {
        try {
          on = this.covered(range, host);
        } catch {
          on = false;
        }
      }
      host.classList.toggle("in-selection", on);
    }
  }
  private blockList(node: Node): Message["blocks"][number]["list"] {
    if (!(node instanceof HTMLElement)) return;
    const kind = node.dataset.list;
    if (kind === "bullet" || kind === "number") return { kind, level: Number(node.dataset.level) };
  }
  private refreshLists() {
    const marker = listMarker();
    for (const p of this.root.querySelectorAll<HTMLElement>(":scope > .composer-paragraph")) {
      const list = this.blockList(p);
      const label = marker(list);
      if (list) {
        p.dataset.marker = label === "-" ? "•" : label;
        p.style.paddingInlineStart = (list.level + 1) * 2 + "em";
      } else if (p.dataset.marker) {
        delete p.dataset.marker;
        p.style.paddingInlineStart = "";
      }
    }
  }
  private blockHeading(container: Node): number | undefined {
    if (!(container instanceof HTMLElement)) return;
    const heading = Number(container.dataset.heading);
    if (Number.isInteger(heading) && heading >= 1 && heading <= 6) return heading;
  }

  private setHeading(p: HTMLElement, level?: number) {
    if (level) {
      p.dataset.heading = String(level);
      p.setAttribute("role", "heading");
      p.setAttribute("aria-level", String(level));
    } else {
      delete p.dataset.heading;
      p.removeAttribute("role");
      p.removeAttribute("aria-level");
    }
  }

  private paragraphNode(block: Message["blocks"][number]): HTMLDivElement {
    const p = document.createElement("div");
    p.className = "composer-paragraph";
    p.dataset.blockId = block.id;
    if (block.list) {
      p.dataset.list = block.list.kind;
      p.dataset.level = String(block.list.level);
    }
    if (block.codeBlock) p.dataset.codeBlock = "true";
    this.setHeading(p, block.heading);
    if (block.align === "center" || block.align === "right")
      p.style.textAlign = block.align;
    for (const run of block.runs) {
      if (run.kind === "math") p.append(this.mathNode(structuredClone(run)));
      else {
        const span = document.createElement("span");
        span.dataset.textId = run.id;
        span.textContent = run.text;
        paintStyle(span, run.style);
        p.append(span);
      }
    }
    const visible = block.runs.some(
      (run) => run.kind === "math" || (run.kind === "text" && run.text.length > 0),
    );
    if (!this.reading || !visible) this.placeholder(p);
    return p;
  }
  private render() {
    this.fields.clear();
    this.lastMath = undefined;
    this.saved = undefined;
    this.root.replaceChildren(
      ...this.draft.blocks.map((b) => this.paragraphNode(b)),
    );
    this.refreshLists();
  }
  private read(): Message {
    const old = new Map(
      this.draft.blocks.flatMap((b) => b.runs).map((r) => [r.id, r]),
    );
    const seen = new Set<string>();
    const unique = (value?: string) => {
      const key = value && !seen.has(value) ? value : id();
      seen.add(key);
      return key;
    };
    const blocks: Message["blocks"] = [];
    const containers = Array.from(this.root.childNodes);
    for (const container of containers.length ? containers : [this.root]) {
      const runs: Run[] = [];
      let pending = "",
        pendingId: string | undefined,
        pendingStyle: TextStyle | undefined;
      const flush = () => {
        if (!pending.length) {
          pending = "";
          pendingId = undefined;
          pendingStyle = undefined;
          return;
        }
        const run: Extract<Run, { kind: "text" }> = {
          id: unique(pendingId),
          kind: "text",
          text: pending,
        };
        const style = cleanStyle(pendingStyle);
        if (style) run.style = style;
        runs.push(run);
        pending = "";
        pendingId = undefined;
        pendingStyle = undefined;
      };
      const addText = (text: string, style: TextStyle | undefined, textId?: string) => {
        if (!text) return;
        const cleaned = cleanStyle(style);
        if (pending && !sameStyle(pendingStyle, cleaned)) flush();
        if (!pending) {
          pendingStyle = cleaned;
          pendingId = textId;
        }
        pending += text;
      };
      const visit = (node: Node, inherited: TextStyle) => {
        if (node instanceof HTMLElement && (node.dataset.placeholder || node.dataset.caretSlot)) return;
        if (node instanceof HTMLElement && this.fields.has(node)) {
          flush();
          const run = this.fields.get(node)!;
          runs.push({ ...structuredClone(run), id: unique(run.id) });
          return;
        }
        if (node.nodeType === Node.TEXT_NODE) {
          addText(this.visibleText(node.textContent ?? ""), inherited);
          return;
        }
        if (!(node instanceof HTMLElement)) return;
        if (node.tagName === "BR") {
          if (!node.dataset.placeholder) addText("\n", inherited);
          return;
        }
        const next = styleFromElement(node, inherited);
        const candidate = node.dataset.textId;
        const textId =
          candidate && old.get(candidate)?.kind === "text" ? candidate : undefined;
        if (
          textId &&
          node.childNodes.length === 1 &&
          node.firstChild?.nodeType === Node.TEXT_NODE
        ) {
          addText(this.visibleText(node.firstChild.textContent ?? ""), next, textId);
          return;
        }
        for (const child of node.childNodes) visit(child, next);
      };
      visit(container, {});
      flush();
      if (!runs.length) runs.push(textRun());
      const block: Message["blocks"][number] = {
        id: unique(
          container instanceof HTMLElement
            ? container.dataset.blockId
            : undefined,
        ),
        kind: "paragraph",
        runs,
      };
      const align = this.blockAlign(container);
      if (align) block.align = align;
      if (container instanceof HTMLElement && container.dataset.codeBlock) block.codeBlock = true;
      const list = this.blockList(container);
      if (list) block.list = list;
      const heading = this.blockHeading(container);
      if (heading) block.heading = heading;
      blocks.push(block);
    }
    return { id: this.draft.id, blocks };
  }
  private capture() {
    this.refreshLists();
    for (const host of this.fields.keys())
      if (!this.root.contains(host)) this.fields.delete(host);
    this.sweepEmptyMath();
    const next = this.read();
    this.edgeLog(
      `doc ${next.blocks
        .map((block) =>
          block.runs
            .map((run) => (run.kind === "text" ? JSON.stringify(run.text) : run.source))
            .join(","),
        )
        .join(" / ")}`,
    );
    if (JSON.stringify(next) === JSON.stringify(this.draft)) return;
    this.undoStack.push(structuredClone(this.draft));
    if (this.undoStack.length > 50) this.undoStack.shift();
    this.redoStack = [];
    this.draft = next;
    this.changed();
  }
  private history(redo: boolean) {
    const from = redo ? this.redoStack : this.undoStack;
    const to = redo ? this.undoStack : this.redoStack;
    const previous = from.pop();
    if (!previous) return;
    to.push(structuredClone(this.draft));
    this.draft = previous;
    this.render();
    this.focusEnd();
    this.changed();
  }
  private select(range: Range) {
    range.collapse(true);
    this.root.focus();
    const s = window.getSelection();
    s?.removeAllRanges();
    s?.addRange(range);
    this.saved = range.cloneRange();
  }
  private endRange(): Range {
    const range = document.createRange();
    const last = this.root.lastElementChild ?? this.root;
    range.selectNodeContents(last);
    if (last.lastChild instanceof HTMLBRElement) range.setEndBefore(last.lastChild);
    range.collapse(false);
    return range;
  }
  /** The live caret wins, including a click on the blank page, which means the end. */
  private range(): Range {
    const current = window.getSelection();
    const live = current?.rangeCount ? current.getRangeAt(0) : undefined;
    const usable = (range: Range) => {
      const node = range.startContainer;
      return (
        (node === this.root || this.root.contains(node)) &&
        !this.mathTarget(node)
      );
    };
    if (live && usable(live))
      return live.startContainer === this.root ? this.endRange() : live.cloneRange();
    if (this.saved?.startContainer.isConnected && usable(this.saved))
      return this.saved.startContainer === this.root
        ? this.endRange()
        : this.saved.cloneRange();
    return this.endRange();
  }
  focusEnd() {
    this.saved = undefined;
    const r = document.createRange();
    const last = this.root.lastElementChild ?? this.root;
    r.selectNodeContents(last);
    if (last.lastChild instanceof HTMLBRElement) r.setEndBefore(last.lastChild);
    r.collapse(false);
    this.select(r);
  }
  private edgeLog(message: string) {
    if (!(window as unknown as { __eqtxtEdgeDebug?: boolean }).__eqtxtEdgeDebug) return;
    (
      window as unknown as {
        webkit?: { messageHandlers?: { eqtxt?: { postMessage: (value: string) => void } } };
      }
    ).webkit?.messageHandlers?.eqtxt?.postMessage("log:" + message);
  }
  private describeSelection() {
    const selection = getSelection();
    if (!selection?.rangeCount) return "none";
    const node = selection.anchorNode;
    const text = (node?.textContent ?? "").slice(0, 16).replace(/\s/g, "·");
    const parent =
      node instanceof Element ? node.className : (node?.parentElement?.className ?? "");
    return `${selection.isCollapsed ? "collapsed" : "range"} ${node?.nodeName}:${selection.anchorOffset} "${text}" .${parent} active=${document.activeElement?.nodeName}`;
  }
  private describeSiblings(node: Node | null) {
    const current = node?.parentNode;
    if (!current) return "none";
    return [...current.childNodes]
      .map((child) => {
        const mark = child === node ? "*" : "";
        if (child instanceof HTMLElement && child.classList.contains("composer-math"))
          return mark + "MATH";
        return mark + JSON.stringify(child.textContent ?? "").slice(0, 12);
      })
      .join(",");
  }
  private describeParagraph(node: Node | null) {
    const element = node instanceof Element ? node : node?.parentElement;
    const paragraph = element?.closest(".composer-paragraph");
    if (!paragraph) return "none";
    return [...paragraph.childNodes]
      .map((child) => {
        if (child instanceof HTMLElement && child.classList.contains("composer-math"))
          return "MATH";
        if (child instanceof HTMLElement && child.dataset.placeholder) return "BR";
        return JSON.stringify(child.textContent ?? "");
      })
      .join(" | ");
  }
  private describeRanges(event: InputEvent) {
    if (typeof event.getTargetRanges !== "function") return "unsupported";
    return (
      event
        .getTargetRanges()
        .map(
          (range) =>
            `${range.startContainer.nodeName}:${range.startOffset}-${range.endContainer.nodeName}:${range.endOffset}`,
        )
        .join(" | ") || "empty"
    );
  }
  private plainMotion(event: KeyboardEvent) {
    return (
      !event.altKey &&
      !event.ctrlKey &&
      !event.metaKey &&
      !event.shiftKey &&
      !event.isComposing &&
      ["Backspace", "Delete", "ArrowLeft", "ArrowRight"].includes(event.key)
    );
  }
  /** A light-DOM range that would remove the math element, not edit inside it. */
  private widgetDeletion(range: AbstractRange): HTMLElement | undefined {
    if (!(range.startContainer instanceof Element)) return;
    if (range.startContainer !== range.endContainer) return;
    if (range.startContainer.getRootNode() instanceof ShadowRoot) return;
    const from = Math.min(range.startOffset, range.endOffset);
    const to = Math.max(range.startOffset, range.endOffset);
    for (let index = from; index < to; index += 1) {
      const child = range.startContainer.childNodes[index];
      if (!(child instanceof HTMLElement)) continue;
      if (child.classList.contains("composer-math")) return child;
      const nested = child.querySelector<HTMLElement>(".composer-math");
      if (nested) return nested;
    }
  }
  private mathOnlySelection(selection: Selection): HTMLElement | undefined {
    if (!selection.rangeCount || selection.isCollapsed) return;
    const range = selection.getRangeAt(0);
    return this.widgetDeletion(range);
  }
  /** The equation touching a collapsed text caret, with no character between them. */
  private equationTouching(side: "before" | "after"): HTMLElement | undefined {
    const selection = getSelection();
    if (!selection?.rangeCount) return;
    const node = selection.anchorNode;
    if (!node || !this.root.contains(node)) return;
    const selected = this.mathOnlySelection(selection);
    if (selected) return selected;
    if (!selection.isCollapsed) return;
    if (node instanceof HTMLElement && node.classList.contains("composer-math")) return node;
    const found = this.boundaryNode(node, selection.anchorOffset, side);
    if (!found) return;
    if (found instanceof HTMLElement && found.classList.contains("composer-math"))
      return found;
    return found instanceof Element
      ? (found.closest<HTMLElement>(".composer-math") ?? undefined)
      : undefined;
  }
  private boundaryNode(node: Node, offset: number, side: "before" | "after"): Node | undefined {
    if (node.nodeType === Node.TEXT_NODE) {
      const text = node.textContent ?? "";
      // A zero-width marker sits between the caret and the equation so the caret
      // can rest there. It is not a character the user typed. Treat that gap as
      // touching the equation, or Backspace deletes the marker and a neighbour.
      const gap = side === "before" ? text.slice(0, offset) : text.slice(offset);
      if (this.visibleText(gap).length) return;
      return this.adjacentNode(node, side);
    }
    if (!(node instanceof Element)) return;
    const index = side === "before" ? offset - 1 : offset;
    const direct = this.skipFillers(node.childNodes[index] ?? null, side);
    if (direct) return this.edgeLeaf(direct, side === "before" ? "end" : "start");
    return this.adjacentNode(node, side);
  }
  private skipFillers(node: Node | null, side: "before" | "after"): Node | null {
    while (node) {
      if (node instanceof HTMLElement && node.dataset.placeholder) {
        node = side === "before" ? node.previousSibling : node.nextSibling;
        continue;
      }
      if (
        node.nodeType === Node.TEXT_NODE &&
        !(node.textContent ?? "").replace(/[\u200b\ufeff]/g, "").length
      ) {
        node = side === "before" ? node.previousSibling : node.nextSibling;
        continue;
      }
      return node;
    }
    return null;
  }
  private adjacentNode(node: Node, side: "before" | "after"): Node | undefined {
    let current: Node | null = node;
    while (current && current !== this.root) {
      const sibling = this.skipFillers(
        side === "before" ? current.previousSibling : current.nextSibling,
        side,
      );
      if (sibling) return this.edgeLeaf(sibling, side === "before" ? "end" : "start");
      current = current.parentNode;
    }
  }
  private edgeLeaf(node: Node, edge: "start" | "end"): Node {
    let current = node;
    while (
      current instanceof HTMLElement &&
      !current.classList.contains("composer-math") &&
      current.childNodes.length
    ) {
      const next = this.skipFillers(
        edge === "end" ? current.lastChild : current.firstChild,
        edge === "end" ? "before" : "after",
      );
      if (!next || next === current) break;
      current = next;
    }
    return current;
  }
  private crossEquationEdge(event: KeyboardEvent) {
    const side = event.key === "Backspace" || event.key === "ArrowLeft" ? "before" : "after";
    const host = this.equationTouching(side);
    if (!host) return false;
    event.preventDefault();
    event.stopImmediatePropagation();
    const edge = side === "before" ? "end" : "start";
    const editing = this.root.getAttribute("contenteditable") ?? "true";
    this.root.contentEditable = "false";
    this.placeInEquation(host, edge);
    queueMicrotask(() => {
      this.root.contentEditable = editing;
      this.placeInEquation(host, edge);
      const latex = [...host.parentElement?.querySelectorAll("math-field") ?? []].map(
        (node) => (node as MathfieldElement).value,
      );
      this.edgeLog(
        `after ${event.key} ${this.describeSelection()} focus=${(host.querySelector("math-field") as HTMLElement | null)?.matches(":focus")} latex=${latex.join(" || ")}`,
      );
    });
    return true;
  }
  private placeInEquation(host: HTMLElement, edge: "start" | "end") {
    const mf = host.querySelector("math-field") as MathfieldElement | null;
    if (!mf) return;
    let tries = 0;
    const place = () => {
      if (!mf.isConnected || !mf.matches(":focus")) return;
      if (mf.lastOffset < 0 && tries++ < 20) {
        requestAnimationFrame(place);
        return;
      }
      if (edge === "start") {
        mf.position = 0;
        return;
      }
      mf.position = mf.lastOffset;
      const outer = mf.position;
      if (outer > 0) mf.executeCommand("moveToPreviousChar");
      if (mf.position === 0 && outer > 1) mf.position = outer;
    };
    mf.style.pointerEvents = "auto";
    const sink = mf.shadowRoot?.querySelector(".ML__keyboard-sink") as HTMLElement | null;
    if (!mf.matches(":focus")) {
      mf.addEventListener("focus", () => place(), { once: true });
      (sink ?? mf).focus();
    } else place();
  }
  /** Delete at the outer edge edits the first leaf instead of removing the formula. */
  private editInsideEquation(mf: MathfieldElement, event: KeyboardEvent) {
    if (!mf.selectionIsCollapsed) return false;
    if (event.key === "Delete" && mf.position === 0) {
      event.preventDefault();
      event.stopImmediatePropagation();
      const before = mf.getValue();
      mf.executeCommand("moveToNextChar");
      const landed = mf.position;
      mf.executeCommand("deleteForward");
      const after = mf.getValue();
      const wiped =
        !after.trim() ||
        (before.includes("\\begin") && !after.includes("\\begin")) ||
        (before.includes("\\frac") && !after.includes("\\frac"));
      if (wiped) {
        mf.value = before;
        mf.position = landed === mf.lastOffset ? 0 : landed;
        mf.dispatchEvent(new Event("input", { bubbles: true }));
      }
      return true;
    }
    if (event.key === "Backspace") {
      const prefix = this.remnantBeforeCaret(mf);
      if (prefix != null) {
        event.preventDefault();
        event.stopImmediatePropagation();
        mf.value = prefix;
        mf.position = mf.lastOffset;
        mf.dispatchEvent(new Event("input", { bubbles: true }));
        return true;
      }
    }
    if (event.key === "Backspace" && mf.position === mf.lastOffset && mf.lastOffset > 0) {
      event.preventDefault();
      event.stopImmediatePropagation();
      this.deleteBackFromEnd(mf);
      return true;
    }
    // At the left edge, leave the formula. A single plain character is the whole
    // formula, so the box goes with it. Do not also delete a text character.
    if (event.key === "Backspace" && mf.position === 0) {
      event.preventDefault();
      event.stopImmediatePropagation();
      const host = mf.closest<HTMLElement>(".composer-math");
      if (!host) return true;
      const value = mf.getValue();
      if (this.remnantMath(value) || (value.length === 1 && value !== "\\" && !value.startsWith("\\")))
        this.removeMathHost(host);
      else this.before(host);
      return true;
    }
    return false;
  }
  /**
   * Backspace at the end of the field deletes the last leaf.
   * A fraction, root, or matrix is stepped into instead of removed in one press.
   */
  private deleteBackFromEnd(mf: MathfieldElement) {
    const before = mf.getValue();
    mf.executeCommand("deleteBackward");
    const after = mf.getValue();
    const lostStructure = ["\\frac", "\\sqrt", "\\begin", "\\left"].some(
      (token) => before.includes(token) && !after.includes(token),
    );
    if (lostStructure) {
      mf.value = before;
      mf.position = mf.lastOffset;
      if (mf.lastOffset > 0) mf.executeCommand("moveToPreviousChar");
      mf.dispatchEvent(new Event("input", { bubbles: true }));
      return;
    }
    if (this.remnantMath(after)) {
      const host = mf.closest<HTMLElement>(".composer-math");
      if (host) this.removeMathHost(host);
      else mf.dispatchEvent(new Event("input", { bubbles: true }));
      return;
    }
    mf.dispatchEvent(new Event("input", { bubbles: true }));
  }
  private removeMathHost(host: HTMLElement) {
    const parent = host.parentNode;
    const previous = host.previousSibling;
    host.remove();
    this.fields.delete(host);
    const range = document.createRange();
    const text =
      previous instanceof Text
        ? previous
        : previous instanceof HTMLElement && previous.lastChild instanceof Text
          ? previous.lastChild
          : null;
    if (text) range.setStart(text, text.length);
    else if (parent) range.setStart(parent, 0);
    else return;
    range.collapse(true);
    this.select(range);
    this.capture();
  }
  /** Left and Right step through the formula, and leave at the inner edge. */
  private moveInsideEquation(host: HTMLElement, mf: MathfieldElement, event: KeyboardEvent) {
    if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
    if (!mf.selectionIsCollapsed) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    const toward = event.key === "ArrowRight" ? "forward" : "backward";
    // At the left edge MathLive would dispatch move-out synchronously.
    // Place the caret once, before the next printable key can arrive.
    if (toward === "backward" && mf.position === 0) {
      if (this.mathMode && this.vacantMath(mf.getValue())) this.removeMathHost(host);
      else this.before(host);
      return;
    }
    mf.executeCommand(toward === "forward" ? "moveToNextChar" : "moveToPreviousChar");
    if (document.activeElement !== mf) return; // move-out already handled the exit
    const leaveEmpty = this.mathMode && this.vacantMath(mf.getValue());
    if (toward === "forward" && mf.position === mf.lastOffset) {
      if (leaveEmpty) this.removeMathHost(host);
      else this.after(host);
    }
  }
  private visibleText(value: string) {
    return value.replace(/[\u200b\ufeff]/g, "");
  }
  /**
   * Nothing left to edit. A placeholder-only value is the caret inside a new
   * equation, so the sweep keeps that until the field has held a real atom.
   */
  private vacantMath(value: string) {
    return !value.replace(/\\placeholder\{\}/g, "").replace(/\s/g, "").length;
  }
  /** A big operator whose limits are gone, such as \\int^{\\placeholder{}}. */
  private remnantMath(value: string) {
    if (this.vacantMath(value)) return true;
    let core = value.replace(/\\placeholder\{\}/g, "");
    let previous = "";
    while (core !== previous) {
      previous = core;
      core = core.replace(/[\^_]\{\}/g, "").replace(/\{\}/g, "");
    }
    return /^\\(?:int|iint|iiint|oint|sum|prod|coprod)$/.test(core.replace(/\s/g, ""));
  }
  /**
   * Real atoms followed by a big operator that has only empty limit slots.
   * The prefix is the part worth keeping.
   */
  private trailingRemnant(value: string): string | null {
    const match = value.match(
      /^(.*?)(\\(?:int|iint|iiint|oint|sum|prod|coprod)(?:[_^]\{(?:\\placeholder\{\})?\})*)$/,
    );
    if (!match?.[1] || !this.remnantMath(match[2])) return null;
    return match[1];
  }
  /** The caret is still on the kept atoms, with an empty operator after it. */
  private remnantBeforeCaret(mf: MathfieldElement): string | null {
    const prefix = this.trailingRemnant(mf.getValue());
    if (prefix == null) return null;
    const head = mf.getValue(0, mf.position);
    return head === prefix ? prefix : null;
  }
  private sweeping = false;
  private sweepEmptyMath() {
    if (this.sweeping || this.reading) return;
    this.sweeping = true;
    try {
      for (const host of [...this.fields.keys()]) {
        if (!host.isConnected) {
          this.fields.delete(host);
          continue;
        }
        const mf = host.querySelector("math-field") as MathfieldElement | null;
        if (!mf || mf.matches(":focus")) continue;
        const value = mf.getValue();
        const prefix = this.trailingRemnant(value);
        if (prefix != null) {
          mf.value = prefix;
          host.dataset.mathUsed = "true";
          continue;
        }
        if (!this.remnantMath(value)) {
          if (!this.vacantMath(value)) host.dataset.mathUsed = "true";
          continue;
        }
        if (!host.dataset.mathUsed && this.vacantMath(value)) continue;
        this.edgeLog("sweep empty math");
        this.removeMathHost(host);
      }
    } finally {
      this.sweeping = false;
    }
  }
  /**
   * Text already beside the equation. A marker is added when that side has no text,
   * including between two equations and at the end of a paragraph.
   */
  private ensureCaretAnchor(host: HTMLElement, side: "before" | "after"): Text | null {
    const sibling = side === "after" ? host.nextSibling : host.previousSibling;
    const edgeText = (node: Node | null) => {
      if (!(node instanceof HTMLElement) || !node.dataset.textId || node.dataset.placeholder)
        return null;
      const child = side === "after" ? node.firstChild : node.lastChild;
      return child instanceof Text && child.length ? child : null;
    };
    const existing = edgeText(sibling);
    if (existing && this.visibleText(existing.data).length) return existing;
    if (sibling instanceof Text && this.visibleText(sibling.data).length) return sibling;
    if (existing?.data === "\u200b") return existing;
    const span = document.createElement("span");
    span.dataset.textId = id();
    const text = document.createTextNode("\u200b");
    span.append(text);
    if (side === "after") host.after(span);
    else host.before(span);
    return text;
  }
  private selectionBeside(host: HTMLElement, side: "before" | "after") {
    const selection = getSelection();
    if (!selection?.rangeCount || !host.parentNode) return false;
    const live = selection.getRangeAt(0);
    const marked =
      !live.collapsed &&
      live.startContainer === live.endContainer &&
      live.startContainer instanceof Text &&
      live.startContainer.data === "\u200b" &&
      live.startOffset === 0 &&
      live.endOffset === 1;
    if (marked || (live.collapsed && live.startContainer instanceof Text && live.startContainer.data.startsWith("\u200b") && live.startOffset === 0)) {
      const marker = live.startContainer;
      const neighbor = side === "after" ? host.nextSibling : host.previousSibling;
      return marker === neighbor || marker.parentNode === neighbor;
    }
    if (!selection.isCollapsed) return false;
    const node = selection.anchorNode;
    const offset = selection.anchorOffset;
    if (!node || !this.root.contains(node)) return false;
    const probe = document.createRange();
    if (side === "after") probe.setStartAfter(host);
    else probe.setStartBefore(host);
    if (node === probe.startContainer && offset === probe.startOffset) return true;
    const neighbor = side === "after" ? host.nextSibling : host.previousSibling;
    if (!neighbor || (node !== neighbor && !(neighbor instanceof Element && neighbor.contains(node))))
      return false;
    const gap = document.createRange();
    if (side === "after") {
      gap.setStart(neighbor, 0);
      gap.setEnd(node, offset);
    } else if (neighbor instanceof Text) {
      gap.setStart(node, offset);
      gap.setEnd(neighbor, neighbor.length);
    } else {
      gap.setStart(node, offset);
      gap.setEnd(neighbor, neighbor.childNodes.length);
    }
    return !this.visibleText(gap.toString()).length;
  }
  /** WebKit puts the caret at the start of the paragraph after a math field blurs. */
  private snappedToBlockStart(host: HTMLElement) {
    const selection = getSelection();
    const paragraph = host.closest(".composer-paragraph") ?? host.parentElement;
    if (!selection?.isCollapsed || !selection.anchorNode || !paragraph?.contains(selection.anchorNode))
      return false;
    const gap = document.createRange();
    gap.setStart(paragraph, 0);
    gap.setEnd(selection.anchorNode, selection.anchorOffset);
    if (gap.cloneContents().querySelector(".composer-math")) return false;
    return !this.visibleText(gap.toString()).length;
  }
  private placeBeside(host: HTMLElement, side: "before" | "after") {
    const mf = host.querySelector("math-field") as MathfieldElement | null;
    mf?.blur();
    window.mathVirtualKeyboard.hide();
    const anchor = this.ensureCaretAnchor(host, side);
    const ticket = ++this.caretTicket;
    const apply = () => {
      if (ticket !== this.caretTicket || !host.isConnected) return;
      if (anchor && !anchor.isConnected) return;
      if (this.mathTarget(document.activeElement)) return;
      if (document.activeElement !== this.root) this.root.focus();
      const selection = getSelection();
      if (!selection) return;
      const range = document.createRange();
      const marker = !!anchor && anchor.data === "\u200b";
      if (marker && anchor) {
        range.setStart(anchor, 0);
        range.collapse(true);
      } else if (side === "after") range.setStartAfter(host);
      else {
        range.setEndBefore(host);
        range.collapse(false);
      }
      selection.removeAllRanges();
      selection.addRange(range);
      if (!this.selectionBeside(host, side) && anchor && !marker) {
        const fallback = document.createRange();
        fallback.setStart(anchor, side === "after" ? 0 : anchor.length);
        fallback.collapse(true);
        selection.removeAllRanges();
        selection.addRange(fallback);
      }
      const placed = getSelection()?.getRangeAt(0);
      if (placed) this.saved = placed.cloneRange();
      this.edgeLog(`caret ${side} ${this.describeSelection()}`);
    };
    apply();
    // MathLive defers keyboard focus by 60 ms. A blur during that window
    // leaves hasFocus() true and can pull the next character into the field.
    if (mf?.hasFocus()) {
      const pending = new AbortController();
      const options = { once: true, signal: pending.signal };
      const cancel = () => pending.abort();
      document.addEventListener("pointerdown", cancel, { ...options, capture: true });
      this.root.addEventListener("keydown", (event) => {
        if (event.key.startsWith("Arrow") || event.key === "Tab") cancel();
      }, { signal: pending.signal });
      this.root.addEventListener("blur", (event) => {
        cancel();
        if (event.relatedTarget !== mf) return;
        const selection = getSelection();
        const caret = selection?.rangeCount ? selection.getRangeAt(0).cloneRange() : undefined;
        queueMicrotask(() => {
          if (document.activeElement !== mf) return;
          mf.blur();
          if (ticket === this.caretTicket) apply();
          else if (caret && this.root.contains(caret.startContainer)) this.select(caret);
        });
      }, options);
      setTimeout(cancel, 100);
    }
    queueMicrotask(() => {
      if (this.selectionBeside(host, side)) return;
      apply();
    });
    requestAnimationFrame(() =>
      requestAnimationFrame(() => {
        if (this.selectionBeside(host, side) || this.mathTarget(document.activeElement)) return;
        if (!this.snappedToBlockStart(host)) return;
        apply();
      }),
    );
  }
  private after(host: HTMLElement) {
    this.placeBeside(host, "after");
  }
  private before(host: HTMLElement) {
    this.placeBeside(host, "before");
  }
  openMathTools() {
    const mf = this.lastMath?.isConnected
      ? (this.lastMath.querySelector("math-field") as MathfieldElement)
      : undefined;
    if (!mf) {
      this.notify("Select an equation, then open Math tools.");
      return;
    }
    HTMLElement.prototype.focus.call(mf);
    showMathTools(mf);
  }
  continueText() {
    if (this.lastMath?.isConnected) this.after(this.lastMath);
    else this.focusEnd();
  }
  textBefore() {
    if (this.lastMath?.isConnected) this.before(this.lastMath);
    else this.focusEnd();
  }
  equation(source: string, mode: "inline" | "display"): MathfieldElement | undefined {
    if (this.inCodeBlock()) return;
    const run = mathRun(source);
    run.mode = mode;
    const host = this.mathNode(run);
    const range = this.range();
    range.deleteContents();
    const edge = this.boundaryChars(range);
    const spaces = spacesBesideMath(edge.before, edge.after);
    if (spaces.before) {
      const lead = document.createTextNode(" ");
      range.insertNode(lead);
      range.setStartAfter(lead);
      range.collapse(true);
    }
    range.insertNode(host);
    this.liftMath(host);
    if (spaces.after) host.after(document.createTextNode(" "));
    this.after(host);
    this.capture();
    const field = host.firstElementChild as MathfieldElement;
    HTMLElement.prototype.focus.call(field);
    return field;
  }
  private boundaryChars(range: Range) {
    const node = range.startContainer;
    const offset = range.startOffset;
    if (node.nodeType === Node.TEXT_NODE) {
      const text = node.textContent ?? "";
      return {
        before: text.slice(Math.max(0, offset - 1), offset),
        after: text.slice(offset, offset + 1),
      };
    }
    const previous = node.childNodes[offset - 1] ?? null;
    const next = node.childNodes[offset] ?? null;
    return { before: this.edgeChar(previous, "end"), after: this.edgeChar(next, "start") };
  }
  private edgeChar(node: Node | null, edge: "start" | "end"): string {
    if (!node) return "";
    if (node.nodeType === Node.TEXT_NODE) {
      const text = node.textContent ?? "";
      return edge === "end" ? text.slice(-1) : text.slice(0, 1);
    }
    if (!(node instanceof HTMLElement) || node.dataset.placeholder) return "";
    if (node.classList.contains("composer-math")) return "";
    return this.edgeChar(edge === "end" ? node.lastChild : node.firstChild, edge);
  }
  private paragraph() {
    const range = this.range();
    range.deleteContents();
    let p =
      range.startContainer instanceof Element
        ? range.startContainer
        : range.startContainer.parentElement;
    while (p?.parentElement !== this.root && p !== this.root)
      p = p?.parentElement ?? null;
    if (!p || p === this.root) {
      this.focusEnd();
      return;
    }
    const tail = document.createRange();
    tail.selectNodeContents(p);
    tail.setStart(range.startContainer, range.startOffset);
    const next = document.createElement("div");
    next.className = "composer-paragraph";
    next.dataset.blockId = id();
    const list = this.blockList(p);
    if (list) {
      next.dataset.list = list.kind;
      next.dataset.level = String(list.level);
    }
    next.append(tail.extractContents());
    this.placeholder(p as HTMLElement);
    this.placeholder(next);
    p.after(next);
    const caret = document.createRange();
    caret.setStart(next, 0);
    this.select(caret);
    this.capture();
  }
  private insert(input: Message) {
    const before = structuredClone(this.draft);
    try {
      this.insertAtSelection(input);
    } catch (error) {
      this.draft = before;
      this.render();
      this.focusEnd();
      this.changed();
      throw error;
    }
  }
  private insertAtSelection(input: Message) {
    const current = this.read();
    if (
      current.blocks.every((b) =>
        b.runs.every((r) => r.kind === "text" && !r.text),
      )
    ) {
      this.undoStack.push(structuredClone(this.draft));
      this.redoStack = [];
      this.draft = transfer(checkedMessage(input));
      this.render();
      this.focusEnd();
      this.changed();
      return;
    }
    const imported = transfer(checkedMessage(input));
    if (this.root.dataset.notepad === "true" && isParagraphPaste(imported.blocks)) {
      this.insertAsParagraphs(imported);
      return;
    }
    const range = this.range();
    range.deleteContents();
    let paragraph =
      range.startContainer instanceof Element
        ? range.startContainer
        : range.startContainer.parentElement;
    while (paragraph?.parentElement !== this.root && paragraph !== this.root)
      paragraph = paragraph?.parentElement ?? null;
    if (!paragraph || paragraph === this.root) {
      paragraph = this.root.lastElementChild;
      if (!paragraph) {
        const p = document.createElement("div");
        p.className = "composer-paragraph";
        p.dataset.blockId = id();
        this.root.append(p);
        paragraph = p;
      }
      range.setStart(paragraph, 0);
      range.collapse(true);
    }
    this.hoistRange(range, paragraph as HTMLElement);
    const tailRange = document.createRange();
    tailRange.selectNodeContents(paragraph!);
    tailRange.setStart(range.startContainer, range.startOffset);
    const tail = tailRange.extractContents();
    const first = this.paragraphNode(imported.blocks[0]);
    first.querySelectorAll("br[data-placeholder]").forEach((n) => n.remove());
    const fragment = document.createDocumentFragment();
    fragment.append(...first.childNodes);
    let last: Node | null = fragment.lastChild;
    range.insertNode(fragment);
    let end = paragraph as HTMLElement;
    for (const block of imported.blocks.slice(1)) {
      const p = this.paragraphNode(block);
      end.after(p);
      end = p;
      last =
        p.lastChild instanceof HTMLBRElement
          ? p.lastChild.previousSibling
          : p.lastChild;
    }
    if (last) {
      const caret = document.createRange();
      caret.setStartAfter(last);
      this.select(caret);
    }
    end.append(tail);
    for (const host of this.fields.keys()) this.liftMath(host);
    this.placeholder(end);
    this.capture();
  }
  /** A copied line becomes the next paragraph. It does not stay inside the caret's marks. */
  private insertAsParagraphs(imported: Message) {
    const range = this.range();
    range.deleteContents();
    let paragraph =
      range.startContainer instanceof Element
        ? range.startContainer
        : range.startContainer.parentElement;
    while (paragraph?.parentElement !== this.root && paragraph !== this.root)
      paragraph = paragraph?.parentElement ?? null;
    if (!paragraph || paragraph === this.root) {
      paragraph = this.root.lastElementChild as HTMLElement | null;
      if (!paragraph) {
        this.undoStack.push(structuredClone(this.draft));
        this.redoStack = [];
        this.draft = imported;
        this.render();
        this.focusEnd();
        this.changed();
        return;
      }
      const end = this.endRange();
      range.setStart(end.startContainer, end.startOffset);
      range.collapse(true);
    }
    const host = paragraph as HTMLElement;
    this.hoistRange(range, host);
    const tailRange = document.createRange();
    tailRange.selectNodeContents(host);
    tailRange.setStart(range.startContainer, range.startOffset);
    const tail = tailRange.extractContents();
    let after: HTMLElement = host;
    for (const block of imported.blocks) {
      const node = this.paragraphNode(block);
      after.after(node);
      after = node;
    }
    if (this.hasVisible(tail)) {
      const rest = document.createElement("div");
      rest.className = "composer-paragraph";
      rest.dataset.blockId = id();
      rest.append(tail);
      after.after(rest);
      this.placeholder(rest);
    }
    if (!this.hasVisible(host) && host !== after) host.remove();
    this.placeholder(after);
    const caret = document.createRange();
    caret.selectNodeContents(after);
    const br = after.querySelector("br[data-placeholder]");
    if (br) caret.setEndBefore(br);
    caret.collapse(false);
    this.root.focus();
    const selection = getSelection();
    selection?.removeAllRanges();
    selection?.addRange(caret);
    this.saved = caret.cloneRange();
    this.capture();
  }
  private hasVisible(root: ParentNode) {
    for (const node of root.childNodes) {
      if (node instanceof HTMLElement && node.dataset.placeholder) continue;
      if (node instanceof HTMLElement && node.classList.contains("composer-math"))
        return true;
      if ((node.textContent ?? "").length) return true;
    }
    return false;
  }
  /** Move a caret out of a bold/italic span so inserted text does not inherit it. */
  private hoistRange(range: Range, paragraph: HTMLElement) {
    while (range.startContainer !== paragraph) {
      const node = range.startContainer;
      const parent = node.parentNode;
      if (!parent) return;
      if (node.nodeType === Node.TEXT_NODE) {
        const text = node as Text;
        if (range.startOffset > 0 && range.startOffset < text.length)
          text.splitText(range.startOffset);
        if (range.startOffset === 0) range.setStartBefore(text);
        else range.setStartAfter(text);
        continue;
      }
      const element = node as HTMLElement;
      if (element === paragraph) return;
      const offset = range.startOffset;
      if (offset > 0 && offset < element.childNodes.length) {
        const clone = element.cloneNode(false) as HTMLElement;
        if (clone.dataset.textId) clone.dataset.textId = id();
        while (element.childNodes[offset]) clone.append(element.childNodes[offset]);
        element.after(clone);
        range.setStartAfter(element);
        continue;
      }
      if (offset === 0) range.setStartBefore(element);
      else range.setStartAfter(element);
    }
  }
  private blockAlign(container: Node): "center" | "right" | undefined {
    if (!(container instanceof HTMLElement)) return;
    const nodes = [container, ...container.querySelectorAll<HTMLElement>("div, p")];
    for (const node of nodes) {
      if (node.closest(".composer-math")) continue;
      const value = node.style.textAlign;
      if (value === "center") return "center";
      if (value === "right" || value === "end") return "right";
    }
  }
  private selectedMessage(): Message | undefined {
    const selection = getSelection();
    if (!selection?.rangeCount || selection.isCollapsed) return;
    if (
      !this.root.contains(selection.anchorNode) &&
      !this.root.contains(selection.focusNode)
    )
      return;
    try {
      return this.messageFromRange(selection.getRangeAt(0));
    } catch {
      return;
    }
  }
  private caretFromPoint(x: number, y: number) {
    const range = document.caretRangeFromPoint?.(x, y);
    if (
      range &&
      this.root.contains(range.startContainer) &&
      range.startContainer !== this.root
    ) {
      const selection = getSelection();
      selection?.removeAllRanges();
      selection?.addRange(range);
      this.saved = range.cloneRange();
      return;
    }
    this.focusEnd();
  }
  private closeMenu() {
    this.menu?.remove();
    this.menu = undefined;
  }
  private ownsSelection() {
    const selection = getSelection();
    return !!(
      selection?.rangeCount &&
      !selection.isCollapsed &&
      selection.anchorNode &&
      this.root.contains(selection.anchorNode) &&
      selection.focusNode &&
      this.root.contains(selection.focusNode)
    );
  }
  /** Plain $...$ / $$...$$ text, plus native HTML so the input can paste it as math. */
  private copyReading(event: ClipboardEvent) {
    if (!this.reading || !event.clipboardData || !this.ownsSelection()) return;
    let picked: Message;
    try {
      picked = this.messageFromRange(getSelection()!.getRangeAt(0));
    } catch {
      return;
    }
    event.preventDefault();
    event.stopPropagation();
    const data = prepare(picked);
    event.clipboardData.setData("text/html", data["text/html"]);
    event.clipboardData.setData("text/plain", copyAsText(picked, "dollars"));
    this.notify("Copied the selection.");
  }
  private copyReadingCommand() {
    this.closeMenu();
    const selection = getSelection();
    if ((!selection?.rangeCount || selection.isCollapsed) && this.saved) {
      selection?.removeAllRanges();
      selection?.addRange(this.saved);
    }
    this.root.focus({ preventScroll: true });
    document.execCommand("copy");
  }
  private showReadingMenu(x: number, y: number) {
    this.closeMenu();
    const menu = document.createElement("div");
    menu.className = "eqtxt-math-menu";
    menu.role = "menu";
    menu.dataset.menu = "document";
    menu.style.left = `${x}px`;
    menu.style.top = `${y}px`;
    const enabled = this.menuCanEdit();
    this.menuCommand(menu, "Copy", () => this.copyReadingCommand(), enabled);
    this.addCopyAsMenu(menu, enabled);
    this.menuCommand(menu, "Select All", () => this.selectAll(), hasContent(this.draft));
    document.body.append(menu);
    this.clampMenu(menu, { x, y }, "point");
    this.bindMenuKeys(menu);
    this.menu = menu;
  }
  private showDocumentMenu(x: number, y: number, field?: MathfieldElement) {
    this.closeMenu();
    const menu = document.createElement("div");
    menu.className = "eqtxt-math-menu";
    menu.role = "menu";
    menu.dataset.menu = "document";
    menu.style.left = `${x}px`;
    menu.style.top = `${y}px`;
    const editable = this.menuCanEdit(field);
    this.menuCommand(menu, "Cut", () => this.menuEdit("cut", field), editable);
    this.menuCommand(menu, "Copy", () => this.menuEdit("copy", field), editable);
    this.addCopyAsMenu(menu, editable, field);
    this.menuCommand(menu, "Paste", () => this.menuEdit("paste", field), true);
    this.menuCommand(menu, "Select All", () => this.selectAll(), hasContent(this.draft));
    const submenu = document.createElement("div");
    submenu.className = "eqtxt-math-menu eqtxt-math-submenu";
    submenu.role = "menu";
    submenu.dataset.menu = "math";
    submenu.hidden = true;
    this.fillMathSubmenu(submenu, field);
    this.bindMenuKeys(submenu);
    const math = this.menuCommand(menu, "Math", () => this.toggleMathMode(), true);
    this.markMathItem(math);
    const more = this.menuCommand(menu, "More math options", () => {}, true, true);
    more.setAttribute("aria-haspopup", "menu");
    more.addEventListener("click", (event) => {
      event.preventDefault();
      event.stopPropagation();
      this.toggleSubmenu(more, submenu);
    });
    menu.append(submenu);
    document.body.append(menu);
    this.clampMenu(menu, { x, y }, "point");
    this.bindMenuKeys(menu);
    this.menu = menu;
  }
  /** Keep a menu panel inside the window, scrolling when it is taller than the viewport. */
  private clampMenu(
    panel: HTMLElement,
    prefer: { x: number; y: number },
    placement: "point" | "beside",
    anchorWidth = 0,
  ) {
    const margin = 8;
    panel.style.maxHeight = "";
    panel.style.overflowY = "";
    const width = panel.offsetWidth;
    const height = panel.offsetHeight;
    const limitX = window.innerWidth - margin;
    const limitY = window.innerHeight - margin;
    let left = prefer.x;
    let top = prefer.y;
    if (placement === "beside" && left + width > limitX)
      left = prefer.x - anchorWidth - width + 4;
    else if (left + width > limitX) left = limitX - width;
    if (left < margin) left = margin;
    if (top + height > limitY) top = limitY - Math.min(height, limitY - margin);
    if (top < margin) top = margin;
    panel.style.left = `${left}px`;
    panel.style.top = `${top}px`;
    const available = Math.max(48, limitY - top);
    if (height > available) {
      panel.style.maxHeight = `${available}px`;
      panel.style.overflowY = "auto";
    }
  }
  private reclamp(panel: HTMLElement) {
    this.clampMenu(
      panel,
      { x: Number.parseFloat(panel.style.left) || 8, y: Number.parseFloat(panel.style.top) || 8 },
      "point",
    );
  }
  private bindMenuKeys(panel: HTMLElement) {
    const items = () =>
      [...panel.querySelectorAll<HTMLButtonElement>("button[role='menuitem']:not([disabled])")].filter(
        (button) => !button.closest("[hidden]"),
      );
    panel.addEventListener("keydown", (event) => {
      const list = items();
      if (!list.length) return;
      const index = list.indexOf(document.activeElement as HTMLButtonElement);
      const focusAt = (next: number) => {
        event.preventDefault();
        event.stopPropagation();
        const item = list[(next + list.length) % list.length];
        item.focus();
        item.scrollIntoView({ block: "nearest" });
      };
      if (event.key === "ArrowDown") focusAt(index < 0 ? 0 : index + 1);
      else if (event.key === "ArrowUp") focusAt(index <= 0 ? list.length - 1 : index - 1);
      else if (event.key === "Home") focusAt(0);
      else if (event.key === "End") focusAt(list.length - 1);
    });
    panel.addEventListener("focusin", (event) => {
      const button = event.target instanceof Element ? event.target.closest("button") : null;
      button?.scrollIntoView({ block: "nearest" });
    });
  }
  private pointInSelection(x: number, y: number) {
    const selection = getSelection();
    if (!selection?.rangeCount || selection.isCollapsed) return false;
    const probe = document.caretRangeFromPoint?.(x, y);
    if (!probe || !this.root.contains(probe.startContainer)) return false;
    try {
      return selection.getRangeAt(0).comparePoint(probe.startContainer, probe.startOffset) === 0;
    } catch {
      return false;
    }
  }
  private menuCanEdit(field?: MathfieldElement) {
    if (this.reading) return this.ownsSelection() || (!!this.saved && !this.saved.collapsed);
    const selection = getSelection();
    const dom =
      !!selection &&
      !selection.isCollapsed &&
      !!selection.anchorNode &&
      this.root.contains(selection.anchorNode);
    return dom || (!!field && !field.selectionIsCollapsed);
  }
  private menuCommand(
    menu: HTMLElement,
    label: string,
    action: () => void,
    enabled: boolean,
    stay = false,
  ) {
    const item = document.createElement("button");
    item.type = "button";
    item.role = "menuitem";
    item.textContent = label;
    item.disabled = !enabled;
    item.addEventListener("mousedown", (event) => event.preventDefault());
    item.addEventListener("click", () => {
      if (item.disabled || stay) return;
      action();
    });
    menu.append(item);
    return item;
  }
  private toggleSubmenu(anchor: HTMLElement, submenu: HTMLElement) {
    const opening = submenu.hidden;
    for (const other of this.menu?.querySelectorAll<HTMLElement>(".eqtxt-math-submenu") ?? [])
      if (other !== submenu) other.hidden = true;
    submenu.hidden = !opening;
    if (submenu.hidden) return;
    const bounds = anchor.getBoundingClientRect();
    this.clampMenu(submenu, { x: bounds.right - 4, y: bounds.top }, "beside", bounds.width);
  }
  private addCopyAsMenu(menu: HTMLElement, enabled: boolean, field?: MathfieldElement) {
    const item = this.menuCommand(menu, "Copy as", () => {}, enabled, true);
    item.setAttribute("aria-haspopup", "menu");
    const submenu = document.createElement("div");
    submenu.className = "eqtxt-math-menu eqtxt-math-submenu";
    submenu.role = "menu";
    submenu.dataset.menu = "copy-as";
    submenu.hidden = true;
    const options: [string, CopyAsFormat][] = [
      ["$...$ / $$...$$", "dollars"],
      [String.raw`\(...\) / \[...\]`, "parens"],
      ["Equation LaTeX only", "latex"],
    ];
    for (const [label, format] of options) {
      const choice = this.menuCommand(submenu, label, () => this.copyAs(format, field), enabled);
      choice.dataset.format = format;
    }
    item.addEventListener("click", (event) => {
      event.preventDefault();
      event.stopPropagation();
      if (item.disabled) return;
      this.toggleSubmenu(item, submenu);
    });
    this.bindMenuKeys(submenu);
    menu.append(submenu);
  }
  private selectionForCopy(field?: MathfieldElement): Message | undefined {
    const host = field?.closest<HTMLElement>(".composer-math") ?? undefined;
    if (host && field && !field.selectionIsCollapsed) {
      const equation = this.selectedEquation(host);
      if (equation) {
        const picked = message();
        picked.blocks = [{ id: id(), kind: "paragraph", runs: [equation] }];
        return checkedMessage(picked);
      }
    }
    const selection = getSelection();
    if ((!selection?.rangeCount || selection.isCollapsed) && this.saved) {
      selection?.removeAllRanges();
      selection?.addRange(this.saved);
    }
    return this.selectedMessage();
  }
  private writePlainText(text: string): Promise<void> {
    const fallback = () => {
      const area = document.createElement("textarea");
      area.value = text;
      area.setAttribute("readonly", "");
      area.style.position = "fixed";
      area.style.left = "-9999px";
      document.body.append(area);
      area.select();
      const wrote = document.execCommand("copy");
      area.remove();
      if (!wrote) throw Error("Clipboard write failed.");
    };
    if (!navigator.clipboard?.writeText) {
      fallback();
      return Promise.resolve();
    }
    return navigator.clipboard.writeText(text).catch(() => {
      fallback();
    });
  }
  private copyAs(format: CopyAsFormat, field?: MathfieldElement) {
    const picked = this.selectionForCopy(field);
    this.closeMenu();
    if (!picked) {
      this.notify("Select text to copy.");
      return;
    }
    let text = "";
    try {
      text = copyAsText(picked, format);
    } catch (error) {
      this.notify(`Copy failed: ${error instanceof Error ? error.message : String(error)}`);
      return;
    }
    void this.writePlainText(text)
      .then(() =>
        this.notify(format === "latex" ? "Copied equation LaTeX." : "Copied the selection."),
      )
      .catch((error) =>
        this.notify(`Copy failed: ${error instanceof Error ? error.message : String(error)}`),
      );
  }
  /** One click in prose: an empty inline equation, caret in the blank square. */
  private insertEmptyEquation(seed?: string) {
    this.removeProseSlot(true);
    this.closeMenu();
    const field = this.equation("\\placeholder{}", "inline");
    const host = field?.closest(".composer-math");
    if (!field || !(host instanceof HTMLElement)) return;
    const editing = this.root.getAttribute("contenteditable") ?? "true";
    const enter = () => {
      if (!field.isConnected) return;
      this.root.contentEditable = "false";
      this.placeInEquation(host, "start");
      queueMicrotask(() => {
        this.root.contentEditable = editing;
        if (!field.isConnected) return;
        this.placeInEquation(host, "start");
        field.executeCommand("moveToNextPlaceholder");
        if (seed) this.insertMathSeed(field, seed);
        this.trackCaret();
      });
    };
    enter();
  }
  /** Ctrl+M. Free of the prose shortcuts and of MathLive's Ctrl+6 superscript. */
  toggleMathMode() {
    if (this.mathMode) this.exitMathMode();
    else this.enterMathMode();
  }
  private enterMathMode() {
    this.closeMenu();
    this.mathMode = true;
    this.root.classList.add("math-mode");
    this.syncCaretSlots();
    this.paintMathChrome();
    if (!this.activeMathField()) {
      const selection = getSelection();
      if (!selection?.rangeCount || selection.isCollapsed) this.insertEmptyEquation();
    }
    this.trackCaret();
  }
  private exitMathMode() {
    this.closeMenu();
    const field = this.activeMathField();
    const host = field?.closest<HTMLElement>(".composer-math") ?? undefined;
    this.mathMode = false;
    this.root.classList.remove("math-mode");
    this.removeProseSlot(false);
    this.syncCaretSlots();
    this.paintMathChrome();
    if (host && field && this.vacantMath(field.getValue())) this.removeMathHost(host);
    else if (host) this.after(host);
    else this.removeUnusedPlaceholders();
    this.trackCaret();
  }
  /** A math-mode placeholder that never received a character. */
  private removeUnusedPlaceholders() {
    for (const host of [...this.fields.keys()]) {
      if (!host.isConnected || host.dataset.mathUsed) continue;
      const field = host.querySelector("math-field") as MathfieldElement | null;
      if (!field || field.matches(":focus") || !this.vacantMath(field.getValue())) continue;
      this.removeMathHost(host);
    }
  }
  private openMathWithKey(event: KeyboardEvent) {
    event.preventDefault();
    this.insertEmptyEquation(event.key);
  }
  private plainChar(event: KeyboardEvent) {
    if (event.ctrlKey || event.metaKey || event.altKey) return false;
    if (event.isComposing || this.composing || event.keyCode === 229) return false;
    return event.key.length === 1;
  }
  private insertMathSeed(field: MathfieldElement, seed: string) {
    if (seed === "^") field.executeCommand("moveToSuperscript");
    else if (seed === "_") field.executeCommand("moveToSubscript");
    else if (seed.length === 1) field.executeCommand(["insert", seed]);
  }
  private markMathItem(item: HTMLButtonElement) {
    item.classList.toggle("math-mode-on", this.mathMode);
    item.setAttribute("aria-checked", this.mathMode ? "true" : "false");
    item.querySelector(".math-mode-check")?.remove();
    if (!this.mathMode) return;
    const mark = document.createElement("span");
    mark.className = "math-mode-check";
    mark.setAttribute("aria-hidden", "true");
    mark.textContent = "✓";
    item.append(mark);
  }
  private composerFocused() {
    const node = document.activeElement;
    return !!node && (node === this.root || this.root.contains(node));
  }
  private mountMathChrome() {
    const mark = document.createElement("div");
    mark.className = "math-caret";
    mark.hidden = true;
    mark.setAttribute("aria-hidden", "true");
    mark.dataset.mathCaret = "heartbeat-m";
    mark.innerHTML = `<svg viewBox="0 0 16 28" width="100%" height="100%" aria-hidden="true">
      <polyline points="7,1 7,7 14,11 3,15 14,19 7,23 7,27" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" stroke-linecap="round"/>
    </svg>`;
    document.body.append(mark);
    this.caretMark = mark;
    if (this.root.closest(".ai-dock") || this.root.dataset.eqtxtGutter === "true") {
      const parent = this.root.parentElement;
      if (parent) {
        parent.classList.add("math-gutter-host");
        const button = document.createElement("button");
        button.type = "button";
        button.className = "math-gutter-toggle";
        button.setAttribute("aria-label", "Math");
        button.title = "Math (Ctrl+M)";
        button.setAttribute("aria-keyshortcuts", "Control+M");
        button.setAttribute("aria-pressed", "false");
        button.innerHTML = `<svg viewBox="0 0 16 16" width="13" height="13" aria-hidden="true">
          <rect x="3.2" y="1.8" width="9.6" height="12.4" rx="1.4" fill="none" stroke="currentColor" stroke-width="1.4"/>
          <path d="M5.2 4.6h5.6M5.4 7.6h.1M8 7.6h.1M10.6 7.6h.1M5.4 10.4h.1M8 10.4h.1M10.6 10.4h.1" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round"/>
        </svg>`;
        button.addEventListener("mousedown", (event) => event.preventDefault());
        button.addEventListener("click", () => this.toggleMathMode());
        parent.insertBefore(button, this.root);
        this.gutter = button;
      }
    }
    this.root.addEventListener("scroll", () => this.trackCaret(), true);
    window.addEventListener("resize", () => this.trackCaret());
    window.addEventListener(
      "keydown",
      (event) => {
        if (this.reading || !this.composerFocused()) return;
        if (event.altKey || event.shiftKey || !(event.ctrlKey || event.metaKey)) return;
        if (event.key.toLowerCase() !== "m") return;
        event.preventDefault();
        event.stopPropagation();
        this.toggleMathMode();
      },
      true,
    );
    this.trackCaret();
  }
  private paintMathChrome() {
    this.gutter?.setAttribute("aria-pressed", this.mathMode ? "true" : "false");
    if (!this.mathMode && this.caretMark) this.caretMark.hidden = true;
  }
  private trackCaret() {
    if (this.reading || !this.caretMark || this.caretQueued) return;
    this.caretQueued = requestAnimationFrame(() => {
      this.caretQueued = 0;
      this.placeMathChrome();
    });
  }
  /** Same heartbeat shape as before. The slot is only wider so the stroke clears the neighbors. */
  private caretPaintSize() {
    const field = this.activeMathField();
    const font = Number.parseFloat(getComputedStyle(field ?? this.root).fontSize) || 17;
    const height = Math.max(18, Math.min(font * 1.2, 24));
    return { height, width: height * (16 / 28) };
  }
  private syncCaretSlots() {
    for (const host of this.fields.keys()) {
      const field = host.querySelector("math-field");
      if (!(field instanceof HTMLElement)) continue;
      if (this.mathMode) field.dataset.eqtxtMathMode = "true";
      else delete field.dataset.eqtxtMathMode;
      const root = field.shadowRoot;
      if (!root || root.querySelector("style[data-eqtxt-caret]")) continue;
      const style = document.createElement("style");
      style.dataset.eqtxtCaret = "true";
      style.textContent = `:host([data-eqtxt-math-mode]) .ML__caret,
:host([data-eqtxt-math-mode]) .ML__text-caret,
:host([data-eqtxt-math-mode]) .ML__latex-caret {
  display: inline-block !important;
  width: var(--eqtxt-caret-slot, 12px) !important;
  min-width: var(--eqtxt-caret-slot, 12px) !important;
  margin-left: 5px !important;
  margin-right: 5px !important;
  box-sizing: border-box !important;
}`;
      root.append(style);
    }
  }
  private placeMathChrome() {
    const probe = this.caretBox();
    const button = this.gutter;
    const parent = button?.parentElement;
    if (button && parent && probe) {
      const parentRect = parent.getBoundingClientRect();
      const rootRect = this.root.getBoundingClientRect();
      const size = 22;
      button.style.left = `${rootRect.left - parentRect.left + 8}px`;
      button.style.top = `${probe.y - parentRect.top + Math.max(0, (probe.height - size) / 2)}px`;
    }
    const mark = this.caretMark;
    if (!mark) return;
    if (!this.mathMode || !probe) {
      mark.hidden = true;
      this.removeProseSlot(false);
      return;
    }
    const paint = this.caretPaintSize();
    this.root.style.setProperty("--eqtxt-caret-slot", `${paint.width}px`);
    for (const host of this.fields.keys()) {
      const field = host.querySelector("math-field");
      if (field instanceof HTMLElement)
        field.style.setProperty("--eqtxt-caret-slot", `${paint.width}px`);
    }
    this.syncCaretSlots();
    if (!this.activeMathField()) this.ensureProseSlot(paint.width);
    else this.removeProseSlot(false);
    const caret = this.caretBox() ?? probe;
    const boxWidth = caret.width && caret.width > 4 ? caret.width : paint.width;
    mark.hidden = false;
    mark.style.width = `${boxWidth}px`;
    mark.style.height = `${paint.height}px`;
    mark.style.top = `${caret.y + (caret.height - paint.height) / 2}px`;
    mark.style.left = `${caret.x}px`;
  }
  private ensureProseSlot(width: number) {
    const selection = getSelection();
    if (!selection?.rangeCount || !selection.isCollapsed) {
      this.removeProseSlot(false);
      return;
    }
    const anchor = selection.anchorNode;
    if (!anchor || !this.root.contains(anchor) || this.mathTarget(anchor)) {
      this.removeProseSlot(false);
      return;
    }
    let slot = this.proseSlot;
    if (!slot) {
      slot = document.createElement("span");
      slot.className = "math-caret-slot";
      slot.contentEditable = "false";
      slot.dataset.caretSlot = "true";
      this.proseSlot = slot;
    }
    slot.style.width = `${width}px`;
    const placed =
      slot.isConnected &&
      ((anchor === slot.parentNode &&
        slot.parentNode?.childNodes[selection.anchorOffset - 1] === slot) ||
        (anchor === slot.nextSibling && selection.anchorOffset === 0));
    if (placed) return;
    const range = selection.getRangeAt(0);
    range.insertNode(slot);
    const after = document.createRange();
    after.setStartAfter(slot);
    after.collapse(true);
    selection.removeAllRanges();
    selection.addRange(after);
  }
  private removeProseSlot(restoreCaret: boolean) {
    const slot = this.proseSlot;
    if (!slot) return;
    this.proseSlot = undefined;
    if (!slot.isConnected) return;
    const parent = slot.parentNode;
    const index = parent ? Array.prototype.indexOf.call(parent.childNodes, slot) : -1;
    slot.remove();
    if (!restoreCaret || !parent || index < 0) return;
    const range = document.createRange();
    range.setStart(parent, Math.min(index, parent.childNodes.length));
    range.collapse(true);
    const selection = getSelection();
    selection?.removeAllRanges();
    selection?.addRange(range);
  }
  private caretBox(): { x: number; y: number; height: number; width?: number } | null {
    const field = this.activeMathField();
    const live = field?.shadowRoot?.querySelector(".ML__caret, .ML__text-caret, .ML__latex-caret");
    if (live instanceof HTMLElement) {
      const rect = live.getBoundingClientRect();
      if (rect.height > 1)
        return { x: rect.left, y: rect.top, height: rect.height, width: rect.width };
    }
    if (this.proseSlot?.isConnected) {
      const rect = this.proseSlot.getBoundingClientRect();
      if (rect.width > 1)
        return { x: rect.left, y: rect.top, height: Math.max(rect.height, 18), width: rect.width };
    }
    const selection = getSelection();
    if (selection?.rangeCount) {
      const node = selection.anchorNode;
      if (node && (node === this.root || this.root.contains(node)) && !this.mathTarget(node)) {
        const range = selection.getRangeAt(0).cloneRange();
        range.collapse(true);
        const rect = range.getClientRects()[0];
        if (rect && rect.height > 1) return { x: rect.left, y: rect.top, height: rect.height };
      }
    }
    if (field) {
      const rect = field.getBoundingClientRect();
      if (rect.height > 1) return { x: rect.right, y: rect.top, height: rect.height };
    }
    const rect = this.root.getBoundingClientRect();
    const style = getComputedStyle(this.root);
    const size = Number.parseFloat(style.fontSize) || 17;
    const line = Number.parseFloat(style.lineHeight) || size * 1.4;
    return {
      x: rect.left + (Number.parseFloat(style.paddingLeft) || 0),
      y: rect.top + (Number.parseFloat(style.paddingTop) || 0),
      height: line,
    };
  }
  private fillMathSubmenu(submenu: HTMLElement, field?: MathfieldElement) {
    const inserts: [string, string][] = [
      ["Insert fraction", String.raw`\frac{#0}{#?}`],
      ["Insert square root", String.raw`\sqrt{#0}`],
      ["Insert exponent", "x^{#0}"],
      ["Insert subscript", "x_{#0}"],
      ["Insert matrix", String.raw`\begin{bmatrix}#0&#?\\#?&#?\end{bmatrix}`],
    ];
    const listed =
      field ??
      (this.root.querySelector("math-field") as MathfieldElement | null) ??
      undefined;
    const live = listed?.menuItems ?? [];
    if (!live.length) {
      for (const [label, latex] of inserts)
        this.menuCommand(submenu, label, () => {
          this.closeMenu();
          if (field) {
            field.focus();
            field.executeCommand(["insert", latex, { selectionMode: "placeholder" }]);
            this.capture();
          } else this.equation(latex, "inline");
        }, true);
      return;
    }
    this.renderMathItems(submenu, live, listed);
  }
  private renderMathItems(
    parent: HTMLElement,
    items: MathfieldElement["menuItems"],
    field?: MathfieldElement,
  ) {
    const modifiers = { alt: false, control: false, shift: false, meta: false };
    const value = <T>(entry: T | ((mods: typeof modifiers) => T) | undefined): T | undefined =>
      typeof entry === "function" ? (entry as (mods: typeof modifiers) => T)(modifiers) : entry;
    for (const item of items) {
      if ("type" in item && item.type === "divider") {
        parent.append(document.createElement("hr"));
        continue;
      }
      if ("type" in item && item.type === "heading") continue;
      const visible = value("visible" in item ? item.visible : undefined);
      if (visible === false) continue;
      const label = value("label" in item ? item.label : undefined);
      if (!label) continue;
      const enabled = value("enabled" in item ? item.enabled : undefined) !== false;
      const nested = "submenu" in item ? item.submenu : undefined;
      const button = this.menuCommand(
        parent,
        label.replace(/<[^>]+>/g, ""),
        () => {
          if (nested?.length) return;
          this.closeMenu();
          field?.focus();
          if ("onMenuSelect" in item && item.onMenuSelect)
            item.onMenuSelect({
              target: field,
              modifiers,
              id: "id" in item ? item.id : undefined,
              data: "data" in item ? item.data : undefined,
            });
          this.capture();
        },
        enabled,
      );
      if (nested?.length) {
        const holder = document.createElement("div");
        holder.hidden = true;
        holder.dataset.menu = "math-live";
        this.renderMathItems(holder, nested, field);
        button.addEventListener("click", () => {
          holder.hidden = !holder.hidden;
          const panel = button.closest<HTMLElement>(".eqtxt-math-menu");
          if (panel) this.reclamp(panel);
        });
        parent.append(holder);
      }
    }
  }
  private selectAll() {
    this.closeMenu();
    const range = document.createRange();
    range.selectNodeContents(this.root);
    const selection = getSelection();
    selection?.removeAllRanges();
    selection?.addRange(range);
    this.saved = range.cloneRange();
  }
  private menuEdit(command: "cut" | "copy" | "paste", field?: MathfieldElement) {
    const host = field?.closest<HTMLElement>(".composer-math") ?? undefined;
    const equation =
      host && field && !field.selectionIsCollapsed ? this.selectedEquation(host) : undefined;
    this.closeMenu();
    if (equation && command === "cut" && field) {
      this.cutMathSelection(field);
      return;
    }
    if (equation && command !== "paste") {
      void writeStructured(equation)
        .then((report) => {
          this.clipboard(report);
          this.notify("Copied selected equation.");
        })
        .catch((error) => this.notify(`Copy failed: ${String(error)}`));
      return;
    }
    if (this.saved && command !== "paste") {
      const selection = getSelection();
      selection?.removeAllRanges();
      selection?.addRange(this.saved);
    }
    if (command === "paste") {
      this.pasteArmed = true;
      if (document.execCommand("paste")) return;
      this.pasteArmed = false;
      void readStructured()
        .then((result) => {
          this.insert(result.message);
          this.clipboard(result.report);
          this.notify(
            result.report.nativeStructureRecovered
              ? "Pasted editable message."
              : "Pasted text. Only explicit mathematical delimiters are reconstructed.",
          );
        })
        .catch((error) =>
          this.notify(`Paste failed: ${error instanceof Error ? error.message : String(error)}`),
        );
      return;
    }
    document.execCommand(command);
  }
  private currentParagraphs(): HTMLElement[] {
    const selection = getSelection();
    const paragraphs = [
      ...this.root.querySelectorAll<HTMLElement>(":scope > .composer-paragraph"),
    ];
    if (!selection?.rangeCount) return paragraphs.slice(0, 1);
    const range = selection.getRangeAt(0);
    const hit = paragraphs.filter((paragraph) => {
      try {
        return range.intersectsNode(paragraph);
      } catch {
        return false;
      }
    });
    return hit.length ? hit : paragraphs.slice(0, 1);
  }
  private marksAt(node: Node | null): TextStyle {
    let style: TextStyle = {};
    let current = node instanceof Element ? node : node?.parentElement;
    while (current && current !== this.root) {
      if (current instanceof HTMLElement) style = styleFromElement(current, style);
      current = current.parentElement;
    }
    return style;
  }
  private commandState(command: string) {
    try {
      return document.queryCommandState(command);
    } catch {
      return false;
    }
  }
  formatState() {
    const selection = getSelection();
    const inside = !!selection?.anchorNode && this.root.contains(selection.anchorNode);
    const marks = inside ? this.marksAt(selection?.anchorNode ?? null) : {};
    const paragraph = inside
      ? (selection?.anchorNode instanceof Element
          ? selection.anchorNode
          : selection?.anchorNode?.parentElement
        )?.closest<HTMLElement>(".composer-paragraph")
      : undefined;
    const align = !inside
      ? ""
      : paragraph?.style.textAlign === "center" || paragraph?.style.textAlign === "right"
        ? paragraph.style.textAlign
        : "left";
    return {
      ...marks,
      bold: inside && (this.commandState("bold") || !!marks.bold),
      italic: inside && (this.commandState("italic") || !!marks.italic),
      underline: inside && (this.commandState("underline") || !!marks.underline),
      strike: inside && (this.commandState("strikeThrough") || !!marks.strike),
      codeBlock: !!paragraph?.dataset.codeBlock,
      list: paragraph ? this.blockList(paragraph) : undefined,
      heading: paragraph ? this.blockHeading(paragraph) : undefined,
      align,
    };
  }
  undo() {
    this.history(false);
  }
  redo() {
    this.history(true);
  }
  private apply(command: string) {
    this.closeMenu();
    this.root.focus();
    document.execCommand(command);
    this.capture();
  }
  bold() {
    this.apply("bold");
  }
  italic() {
    this.apply("italic");
  }
  underline() {
    this.apply("underline");
  }
  strike() {
    this.apply("strikeThrough");
  }
  // Lift selected text out of existing marks before repainting it. Splitting
  // the ancestors preserves formatting on either side and leaves math intact.
  applyStyle(change: Partial<TextStyle>, range = this.styleRange()) {
    if (!range) return;
    const pieces: { node: Text; start: number; end: number }[] = [];
    const walker = document.createTreeWalker(this.root, NodeFilter.SHOW_TEXT);
    if (!range.collapsed) {
      while (walker.nextNode()) {
        const node = walker.currentNode as Text;
        if (!node.parentElement?.closest(".composer-paragraph") || !range.intersectsNode(node) || this.mathTarget(node)) continue;
        const start = range.startContainer === node ? range.startOffset : 0;
        const end = range.endContainer === node ? range.endOffset : node.length;
        if (end > start) pieces.push({ node, start, end });
      }
    }
    const selected: Text[] = [];
    const insert = (at: Range, text: string, style: TextStyle) => {
      const container = at.startContainer;
      const p = (container instanceof Element ? container : container.parentElement)?.closest<HTMLElement>(".composer-paragraph");
      if (!p) return;
      this.hoistRange(at, p);
      const span = document.createElement("span");
      span.dataset.textId = id();
      paintStyle(span, { ...style, ...change });
      const node = document.createTextNode(text);
      span.append(node);
      at.insertNode(span);
      selected.push(node);
    };
    if (range.collapsed) insert(range, "\u200b", this.marksAt(range.startContainer));
    for (const { node, start, end } of pieces) {
      const style = this.marksAt(node);
      if (end < node.length) node.splitText(end);
      const part = start ? node.splitText(start) : node;
      const at = document.createRange();
      at.setStartBefore(part);
      insert(at, part.data, style);
      let parent = part.parentElement;
      part.remove();
      while (parent && !parent.childNodes.length && !parent.classList.contains("composer-paragraph") && parent !== this.root) {
        const next = parent.parentElement;
        parent.remove();
        parent = next;
      }
    }
    if (!selected.length) return;
    this.root.focus();
    const last = selected.at(-1)!;
    getSelection()?.setBaseAndExtent(selected[0], pieces.length ? 0 : 1, last, last.length);
    this.capture();
  }
  styleRange() {
    const selection = getSelection();
    const range = selection?.rangeCount && this.root.contains(selection.anchorNode)
      ? selection.getRangeAt(0) : this.saved;
    if (range && this.root.contains(range.startContainer) && this.root.contains(range.endContainer) &&
        !this.mathTarget(range.startContainer)) return range.cloneRange();
  }
  private insertLiteral(value: string) {
    const range = this.styleRange();
    if (!range || !value) return;
    range.deleteContents();
    const text = document.createTextNode(value);
    range.insertNode(text);
    range.setStart(text, text.length);
    this.select(range);
    this.capture();
  }
  private inCodeBlock() {
    const node = getSelection()?.anchorNode;
    return !!(node instanceof Element ? node : node?.parentElement)?.closest("[data-code-block]");
  }
  toggleCodeBlock() {
    this.closeMenu();
    const paragraphs = this.currentParagraphs();
    const remove = paragraphs.every(p => p.dataset.codeBlock);
    if (!remove && paragraphs.some(p => p.querySelector("math-field"))) {
      this.notify("Move equations outside the code block first.");
      return;
    }
    if (this.mathMode) this.exitMathMode();
    for (const p of paragraphs) {
      if (remove) delete p.dataset.codeBlock;
      else p.dataset.codeBlock = "true";
    }
    this.root.focus();
    this.capture();
  }
  toggleList(kind: "bullet" | "number") {
    this.closeMenu();
    const paragraphs = this.currentParagraphs();
    const remove = paragraphs.every(p => p.dataset.list === kind);
    for (const p of paragraphs) {
      if (remove) {
        delete p.dataset.list;
        delete p.dataset.level;
      } else {
        p.dataset.list = kind;
        p.dataset.level ??= "0";
      }
    }
    this.root.focus();
    this.capture();
  }
  heading(level: number) {
    this.closeMenu();
    const [paragraph] = this.currentParagraphs();
    if (paragraph) this.setHeading(paragraph, level);
    this.root.focus();
    this.capture();
  }
  align(where: "left" | "center" | "right") {
    this.closeMenu();
    for (const paragraph of this.currentParagraphs())
      paragraph.style.textAlign = where === "left" ? "" : where;
    this.root.focus();
    document.execCommand(
      where === "center" ? "justifyCenter" : where === "right" ? "justifyRight" : "justifyLeft",
    );
    this.capture();
  }
  clearFormatting() {
    this.closeMenu();
    this.root.focus();
    document.execCommand("removeFormat");
    for (const paragraph of this.currentParagraphs()) {
      paragraph.style.textAlign = "";
      for (const tag of [
        ...paragraph.querySelectorAll("b, strong, i, em, u, s, strike, del"),
      ]) {
        if (tag.closest(".composer-math") || !tag.parentNode) continue;
        while (tag.firstChild) tag.parentNode.insertBefore(tag.firstChild, tag);
        tag.remove();
      }
      for (const node of paragraph.querySelectorAll<HTMLElement>("*")) {
        if (node.closest(".composer-math")) continue;
        if (node.dataset.href) {
          delete node.dataset.href;
          node.removeAttribute("role");
          node.style.color = "";
          node.style.borderBottom = "";
        }
        for (const key of ["fontFamily", "fontSizePt", "color", "highlight", "code"]) delete node.dataset[key];
        node.style.fontFamily = node.style.fontSize = node.style.color = node.style.backgroundColor = "";
        node.style.fontWeight = "";
        node.style.fontStyle = "";
        node.style.textDecoration = "";
        node.style.textDecorationLine = "";
      }
    }
    this.capture();
  }
  copySelection() {
    this.closeMenu();
    document.execCommand("copy");
  }
  cutSelection() {
    this.closeMenu();
    const field = this.activeMathField();
    if (field && !field.selectionIsCollapsed) {
      this.cutMathSelection(field);
      return;
    }
    document.execCommand("cut");
  }
  private activeMathField(): MathfieldElement | undefined {
    const host = this.mathTarget(document.activeElement);
    return (host?.querySelector("math-field") as MathfieldElement | null) ?? undefined;
  }
  private equationClipboardText(run: MathRun) {
    return run.mode === "display" ? `\\[${run.source}\\]` : `\\(${run.source}\\)`;
  }
  /** Text/plain LaTeX only, then a normal MathLive deletion. No native cut. */
  private cutMathSelection(field: MathfieldElement) {
    const host = field.closest<HTMLElement>(".composer-math");
    if (!host || field.selectionIsCollapsed) return;
    const selected = this.selectedEquation(host);
    if (!selected) return;
    const text = this.equationClipboardText(selected);
    void this.writePlainText(text)
      .then(() => {
        this.removeMathSelection(field);
        this.notify("Cut the selection.");
      })
      .catch((error) =>
        this.notify(`Cut failed: ${error instanceof Error ? error.message : String(error)}`),
      );
  }
  private removeMathSelection(field: MathfieldElement) {
    const host = field.closest<HTMLElement>(".composer-math");
    if (!host?.isConnected) return;
    field.focus();
    if (!field.selectionIsCollapsed) field.executeCommand("deleteBackward");
    if (!field.getValue().trim()) this.removeMathHost(host);
    else this.capture();
  }
  async pasteClipboard() {
    this.closeMenu();
    const caret = this.range();
    try {
      if (this.inCodeBlock()) {
        this.insertLiteral(await navigator.clipboard.readText());
        return;
      }
      const result = await readStructured();
      if (caret.startContainer.isConnected) {
        const selection = getSelection();
        selection?.removeAllRanges();
        selection?.addRange(caret);
        this.saved = caret.cloneRange();
      }
      this.insert(result.message);
      this.notify(
        result.report.nativeStructureRecovered
          ? "Pasted editable message."
          : "Pasted text. Only explicit mathematical delimiters are reconstructed.",
      );
    } catch (error) {
      this.notify(
        `Paste failed: ${error instanceof Error ? error.message : String(error)}`,
      );
    }
  }
}
