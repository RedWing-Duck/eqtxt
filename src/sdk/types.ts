import type { Issue, Session } from "../model";
import type { FidelityReport } from "./fidelity";
export type Direction = "import" | "export";
export interface Capability {
  direction: Direction;
  input: string;
  output: string;
}
export interface AdapterDescriptor {
  contractVersion: 1;
  id: string;
  version: string;
  status: "stable" | "experimental" | "example";
  capabilities: readonly Capability[];
  mimeTypes: readonly string[];
  fileExtensions: readonly string[];
  limitations: readonly string[];
  supportedConstructs?: readonly string[];
}
export interface ConversionReport {
  fidelity: FidelityReport;
  warnings: Issue[];
}
export type Outcome<T> =
  | { ok: true; value: T; report: ConversionReport }
  | { ok: false; errors: Issue[]; report: ConversionReport };
export interface Adapter extends AdapterDescriptor {
  import?(source: unknown, capability: Capability): Outcome<Session>;
  export?(content: unknown, capability: Capability): Outcome<string>;
}
export interface ConversionRequest extends Capability {
  adapterId?: string;
}
