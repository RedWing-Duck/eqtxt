import { convertLatexToMarkup, convertLatexToSpeakableText } from "mathlive";
import "mathlive/static.css";
import type { MathRun, Message } from "../sdk";
/** Only MathLive-generated layout is accepted, never incoming clipboard HTML. */
export function staticMath(run: MathRun): HTMLElement {
  const span = document.createElement("span");
  span.className = `sent-equation ${run.mode}`;
  span.dataset.mathId = run.id;
  span.setAttribute("role", "math");
  try {
    span.setAttribute(
      "aria-label",
      convertLatexToSpeakableText(run.source) || "Equation",
    );
    const template = document.createElement("template");
    template.innerHTML = convertLatexToMarkup(run.source, {
      defaultMode: run.mode === "display" ? "math" : "inline-math",
    });
    // Retain only inert layout spans and SVG paths. Source can never create links/resources/events.
    const allowed = new Set(["span", "svg", "path"]);
    const svgAttrs = new Set([
      "viewBox",
      "viewbox",
      "width",
      "height",
      "d",
      "fill",
      "preserveAspectRatio",
    ]);
    for (const node of Array.from(
      template.content.querySelectorAll("*"),
    ).reverse()) {
      if (!allowed.has(node.localName)) {
        node.replaceWith(...node.childNodes);
        continue;
      }
      for (const a of Array.from(node.attributes)) {
        if (a.name === "class") continue;
        if (
          a.name === "style" &&
          !/url|expression|javascript|@|[<>]/i.test(a.value)
        )
          continue;
        if (
          node.namespaceURI === "http://www.w3.org/2000/svg" &&
          svgAttrs.has(a.name) &&
          !/url|javascript|[<>]/i.test(a.value)
        )
          continue;
        node.removeAttribute(a.name);
      }
    }
    span.append(template.content);
  } catch {
    span.textContent = "[Equation unavailable]";
    span.setAttribute("aria-label", "Equation could not be displayed");
  }
  return span;
}
export function renderMessage(m: Message): HTMLElement {
  const body = document.createElement("div");
  body.className = "message-body";
  for (const block of m.blocks) {
    const p = document.createElement("p");
    for (const run of block.runs)
      p.append(
        run.kind === "text"
          ? document.createTextNode(run.text)
          : staticMath(run),
      );
    body.append(p);
  }
  return body;
}
