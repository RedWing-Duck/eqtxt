/** Browser's light registry; semantic implementation is explicitly deferred. */
import { createDefaultRegistry } from "../sdk";
import { mathmlAdapter } from "./mathml";
import { htmlAdapter } from "./html";
import { markdownAdapter } from "./markdown";
import { mathjsonSpec } from "./mathjson-meta";
export const formatOptions = [
  mathmlAdapter,
  {
    id: mathjsonSpec.id,
    mimeTypes: [mathjsonSpec.mime],
    fileExtensions: [mathjsonSpec.extension],
  },
  htmlAdapter,
  markdownAdapter,
];
export function createPresentationRegistry() {
  const registry = createDefaultRegistry();
  for (const adapter of [mathmlAdapter, htmlAdapter, markdownAdapter])
    registry.register(adapter);
  return registry;
}
