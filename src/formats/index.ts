/** Optional production formats entry. The core SDK never imports this module. */
import { createDefaultRegistry, type AdapterRegistry } from "../sdk";
import { mathmlAdapter } from "./mathml";
import { mathjsonAdapter } from "./mathjson";
import { htmlAdapter } from "./html";
import { markdownAdapter } from "./markdown";
export { mathmlAdapter, mathjsonAdapter, htmlAdapter, markdownAdapter };
export const formatAdapters = [
  mathmlAdapter,
  mathjsonAdapter,
  htmlAdapter,
  markdownAdapter,
];
export function registerFormatAdapters(registry: AdapterRegistry) {
  for (const adapter of formatAdapters) {
    const result = registry.register(adapter);
    if (!result.ok) return result;
  }
  return { ok: true as const, value: registry };
}
export function createFormatRegistry() {
  const registry = createDefaultRegistry();
  const r = registerFormatAdapters(registry);
  if (!r.ok) throw Error(r.errors.map((e) => e.message).join("; "));
  return registry;
}
