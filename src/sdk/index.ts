/** Public pure entry point: no editor, DOM, chat initialization or clipboard imports. */
export * from "../model/types";
export {
  id,
  textRun,
  mathRun,
  message,
  emptySession,
  transfer,
} from "../model";
export {
  validateSession,
  parseSession,
  validateContent,
  DOCUMENT_LIMITS,
  type Issue,
  type ValidationResult,
} from "../model/validation";
export * from "./types";
export * from "./fidelity";
export * from "./results";
export * from "./registry";
export { eqtxtAdapter, chatgptTextAdapter } from "./builtins";
export * from "./conformance";
import { AdapterRegistry } from "./registry";
import { eqtxtAdapter, chatgptTextAdapter } from "./builtins";
export function createDefaultRegistry(): AdapterRegistry {
  const registry = new AdapterRegistry();
  registry.register(eqtxtAdapter);
  registry.register(chatgptTextAdapter);
  return registry;
}
export * from "./binary";
