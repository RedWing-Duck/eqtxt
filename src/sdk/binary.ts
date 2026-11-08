import type { AdapterDescriptor, Outcome } from "./types";
import {
  validateContent,
  validateSession,
  type Content,
  type ContentKind,
  type Session,
} from "../model";
import { failure, fromErrors, isOutcome } from "./results";
/** Additive transport contract; the existing string Adapter and schema v1 are unchanged. */
export interface BinaryAdapter extends AdapterDescriptor {
  import(source: Uint8Array): Outcome<Session>;
  export(content: Content): Outcome<Uint8Array>;
}
export function importBinary(
  adapter: BinaryAdapter,
  source: unknown,
): Outcome<Session> {
  if (!(source instanceof Uint8Array))
    return failure("INVALID_BINARY", "Expected document bytes.");
  try {
    const result = adapter.import(source.slice());
    if (!isOutcome(result))
      return failure("ADAPTER_CONTRACT", "Invalid binary adapter outcome.");
    if (!result.ok) return result;
    const valid = validateSession(result.value);
    return valid.ok
      ? { ...result, value: valid.value }
      : fromErrors(valid.errors);
  } catch (e) {
    return failure(
      "DOCUMENT_IMPORT",
      e instanceof Error ? e.message : String(e),
    );
  }
}
export function exportBinary(
  adapter: BinaryAdapter,
  source: unknown,
  kind: ContentKind,
): Outcome<Uint8Array> {
  const valid = validateContent(source, kind);
  if (!valid.ok) return fromErrors(valid.errors);
  try {
    const result = adapter.export(valid.value);
    if (
      !isOutcome(result) ||
      (result.ok && !(result.value instanceof Uint8Array))
    )
      return failure("ADAPTER_CONTRACT", "Invalid binary export outcome.");
    return result.ok ? { ...result, value: result.value.slice() } : result;
  } catch (e) {
    return failure(
      "DOCUMENT_EXPORT",
      e instanceof Error ? e.message : String(e),
    );
  }
}
