import { field } from "../editor";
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
  readPaste,
  writeCopy,
  writeStructured,
  type Report,
} from "../clipboard/interop";
import { checkedMessage } from "./document";
import { configureMathTools, showMathTools } from "./math-tools";
import type { MathfieldElement } from "mathlive";

export class Composer {
  private draft = message();
  private fields = new Map<HTMLElement, MathRun>();
  private saved?: Range;
  private undoStack: Message[] = [];
  private redoStack: Message[] = [];
  private lastMath?: HTMLElement;
  private composing = false;
  constructor(
    readonly root: HTMLDivElement,
    private changed: () => void,
    private notify: (s: string) => void,
    private clipboard: (r: Report) => void,
    private send: () => void,
  ) {
    root.contentEditable = "true";
    root.setAttribute("role", "textbox");
    root.setAttribute("aria-label", "Message composer");
    root.setAttribute("aria-multiline", "true");
    root.spellcheck = true;
    this.render();
    Object.defineProperty(root, "document", { get: () => this.document });
    document.addEventListener("selectionchange", () => {
      const s = window.getSelection();
      if (
        s?.rangeCount &&
        root.contains(s.anchorNode) &&
        !this.mathTarget(s.anchorNode)
      )
        this.saved = s.getRangeAt(0).cloneRange();
    });
    root.addEventListener("compositionstart", () => {
      this.composing = true;
    });
    root.addEventListener("compositionend", () => {
      this.composing = false;
      this.capture();
    });
    root.addEventListener("input", () => this.capture());
    root.addEventListener("keydown", (e) => {
      if (this.mathTarget(e.target as Node)) return;
      if (e.isComposing || this.composing || e.keyCode === 229) return;
      if (
        (e.ctrlKey || e.metaKey) &&
        ["z", "y"].includes(e.key.toLowerCase())
      ) {
        e.preventDefault();
        this.history(e.key.toLowerCase() === "y" || e.shiftKey);
        return;
      }
      if (e.key === "Enter") {
        e.preventDefault();
        if (e.shiftKey) this.paragraph();
        else this.send();
      }
    });
    root.addEventListener(
      "paste",
      (e) => {
        if (!e.clipboardData) return;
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
        const host = this.mathTarget(e.target as Node);
        if (!host) return; // Native prose selection remains native browser copy.
        const run = this.selectedEquation(host);
        if (!run) return;
        try {
          this.clipboard(writeCopy(e, run));
          e.stopPropagation();
          this.notify("Copied selected equation.");
        } catch (err) {
          this.notify(`Copy failed: ${String(err)}`);
        }
      },
      true,
    );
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
    this.focusEnd();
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
      () => this.capture(),
      () => {
        this.lastMath = host;
        const r = document.createRange();
        r.setStartAfter(host);
        this.saved = r;
      },
    );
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
        // Preserve MathBridge's rich representation for an explicit math selection.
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
        if (e.key === "Escape") {
          e.preventDefault();
          e.stopImmediatePropagation();
          this.after(host);
        }
      },
      true,
    );
    mf.addEventListener("move-out", (event: Event) => {
      const direction = (event as CustomEvent).detail.direction;
      if (["forward", "backward"].includes(direction)) {
        event.preventDefault();
        if (direction === "forward") this.after(host);
        else {
          mf.blur();
          window.mathVirtualKeyboard.hide();
          const range = document.createRange();
          range.setStartBefore(host);
          this.select(range);
        }
      }
    });
    host.append(mf);
    return host;
  }
  private paragraphNode(block: Message["blocks"][number]): HTMLDivElement {
    const p = document.createElement("div");
    p.className = "composer-paragraph";
    p.dataset.blockId = block.id;
    for (const run of block.runs) {
      if (run.kind === "math") p.append(this.mathNode(structuredClone(run)));
      else {
        const span = document.createElement("span");
        span.dataset.textId = run.id;
        span.textContent = run.text;
        p.append(span);
      }
    }
    this.placeholder(p);
    return p;
  }
  private render() {
    this.fields.clear();
    this.lastMath = undefined;
    this.saved = undefined;
    this.root.replaceChildren(
      ...this.draft.blocks.map((b) => this.paragraphNode(b)),
    );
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
        pendingId: string | undefined;
      const flush = () => {
        if (pending.length) {
          runs.push({ id: unique(pendingId), kind: "text", text: pending });
          pending = "";
          pendingId = undefined;
        }
      };
      const visit = (node: Node) => {
        if (node instanceof HTMLElement && this.fields.has(node)) {
          flush();
          const run = this.fields.get(node)!;
          runs.push({ ...structuredClone(run), id: unique(run.id) });
          return;
        }
        if (node.nodeType === Node.TEXT_NODE) {
          pending += node.textContent ?? "";
          return;
        }
        if (node instanceof HTMLElement) {
          if (node.tagName === "BR") {
            if (!node.dataset.placeholder) pending += "\n";
            return;
          }
          const candidate = node.dataset.textId;
          if (candidate && old.get(candidate)?.kind === "text")
            pendingId ??= candidate;
        }
        for (const child of node.childNodes) visit(child);
      };
      visit(container);
      flush();
      if (!runs.length) runs.push(textRun());
      blocks.push({
        id: unique(
          container instanceof HTMLElement
            ? container.dataset.blockId
            : undefined,
        ),
        kind: "paragraph",
        runs,
      });
    }
    return { id: this.draft.id, blocks };
  }
  private capture() {
    for (const host of this.fields.keys())
      if (!this.root.contains(host)) this.fields.delete(host);
    const next = this.read();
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
  private range(): Range {
    const current = window.getSelection();
    if (
      current?.rangeCount &&
      this.root.contains(current.anchorNode) &&
      !this.mathTarget(current.anchorNode)
    )
      return current.getRangeAt(0).cloneRange();
    if (this.saved && this.root.contains(this.saved.startContainer))
      return this.saved.cloneRange();
    const r = document.createRange();
    const last = this.root.lastElementChild ?? this.root;
    r.selectNodeContents(last);
    if (last.lastChild instanceof HTMLBRElement) r.setEndBefore(last.lastChild);
    r.collapse(false);
    return r;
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
  private after(host: HTMLElement) {
    (host.querySelector("math-field") as MathfieldElement | null)?.blur();
    window.mathVirtualKeyboard.hide();
    let next = host.nextSibling;
    if (!(next instanceof HTMLElement) || !next.dataset.textId) {
      const span = document.createElement("span");
      span.dataset.textId = id();
      span.append(document.createTextNode(""));
      host.after(span);
      next = span;
    }
    if (!next.firstChild) next.appendChild(document.createTextNode(""));
    const r = document.createRange();
    r.setStart(next.firstChild!, 0);
    this.select(r);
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
  equation(source: string, mode: "inline" | "display") {
    const run = mathRun(source);
    run.mode = mode;
    const host = this.mathNode(run);
    const range = this.range();
    range.deleteContents();
    range.insertNode(host);
    this.after(host);
    this.capture();
    HTMLElement.prototype.focus.call(host.firstElementChild);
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
    this.placeholder(end);
    this.capture();
  }
}
