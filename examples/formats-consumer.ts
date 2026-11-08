/** Optional codecs, independently executable with no chat, editor, DOM or clipboard. */
import { mathRun } from "../src/sdk";
import { createFormatRegistry } from "../src/formats";
const registry = createFormatRegistry();
const source = String.raw`\frac{1}{1+\frac{x}{2}}`;
const routes = [];
for (const format of ["mathml", "mathjson", "html", "markdown"]) {
  const encoded = registry.export(format, "math", format, mathRun(source));
  if (!encoded.ok) throw Error(JSON.stringify(encoded.errors));
  const decoded = registry.import(format, format, encoded.value);
  if (!decoded.ok) throw Error(JSON.stringify(decoded.errors));
  routes.push({ format, export: true, import: true, report: decoded.report });
}
if ("document" in globalThis || "window" in globalThis)
  throw Error("Unexpected browser DOM.");
console.log(
  JSON.stringify(
    {
      result: "VERIFIED",
      browserDOM: false,
      registered: registry.list().map((a) => a.id),
      routes,
    },
    null,
    2,
  ),
);
