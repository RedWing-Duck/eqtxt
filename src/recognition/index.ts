import { createPresentationRegistry } from "../formats/presentation";
import { adapter, oneMath, report, inputText, reject } from "../formats/common";
import { checkLatex } from "../formats/mathml";
import { htmlTree, elements, type Tree } from "../formats/tree";
import { parsePlain, CUSTOM, EVENT_NATIVE } from "../clipboard/representations";
import {
  parseSession,
  mathRun,
  importBinary,
  type Session,
  type ConversionReport,
  type Issue,
} from "../sdk";
import { docxAdapter, ommlAdapter } from "../documents";
export type Source =
  | { channel: "file"; name: string; data: Uint8Array; hint?: string }
  | {
      channel: "clipboard";
      data: Record<string, string>;
      types: string[];
      hint?: string;
    };
export type Recognition = {
  channel: Source["channel"];
  name?: string;
  availableTypes: string[];
  candidates: { format: string; reason: string }[];
  detected: string;
  parsed: boolean;
  reconstructed: boolean;
  equations: number;
  layouts: ("inline" | "display")[];
  document?: Session;
  conversion?: ConversionReport;
  warnings: Issue[];
  errors: Issue[];
  externalWordEditability: "NOT YET VERIFIED";
};
export const latexAdapter = adapter({
  id: "latex",
  mime: "application/x-latex",
  extension: ".tex",
  mathOnly: true,
  constructs: ["explicit supported LaTeX"],
  limitations: ["One equation only; not arbitrary TeX documents."],
  encode(c) {
    const r = c as import("../sdk").MathRun;
    checkLatex(r.source);
    return {
      value: r.mode === "display" ? `\\[${r.source}\\]` : `\\(${r.source}\\)`,
      report: report(
        r.source === r.metadata.originalSource ? "preserved" : "partial",
        "partial",
        "unsupported",
        [
          "LaTeX source export does not preserve native identities, metadata or guaranteed external editability.",
        ],
      ),
    };
  },
  decode(s) {
    let source = s,
      mode: "inline" | "display" = "inline";
    if (s.startsWith("\\(") && s.endsWith("\\)")) source = s.slice(2, -2);
    else if (s.startsWith("\\[") && s.endsWith("\\]")) {
      source = s.slice(2, -2);
      mode = "display";
    }
    checkLatex(source);
    const r = mathRun(source);
    r.mode = mode;
    r.metadata.origin = "import:latex";
    return {
      value: oneMath(r),
      report: report("preserved", "partial", "preserved", [
        "Explicit LaTeX was supplied; not a semantic-equivalence assertion.",
      ]),
    };
  },
});
export function createRecognitionRegistry() {
  const r = createPresentationRegistry();
  for (const a of [latexAdapter, ommlAdapter]) {
    const v = r.register(a);
    if (!v.ok) throw Error(v.errors[0].message);
  }
  return r;
}
function nativeHtml(source: string): Session {
  const root = htmlTree(source),
    nodes: Tree[] = [];
  const visit = (n: Tree) => {
    nodes.push(n);
    for (const c of elements(n)) visit(c);
  };
  visit(root);
  const allowed = new Set([
    "root",
    "html",
    "head",
    "meta",
    "body",
    "div",
    "p",
    "span",
    "br",
    "b",
    "i",
    "em",
    "strong",
    "pre",
    "code",
    "ul",
    "ol",
    "li",
  ]);
  for (const n of nodes) {
    if (!allowed.has(n.name))
      reject("UNSAFE_HTML", `Unsupported native clipboard markup ${n.name}.`);
    for (const k of Object.keys(n.attrs))
      if (/^on/.test(k) || ["href", "src", "srcdoc"].includes(k))
        reject("UNSAFE_HTML", "Unsafe native clipboard attribute.");
  }
  const carriers = nodes.filter((n) => "data-mathbridge-clipboard" in n.attrs);
  if (
    carriers.length !== 1 ||
    carriers[0].attrs["data-mathbridge-clipboard"] !== "1"
  )
    reject("INVALID_NATIVE", "Ambiguous/unsupported native HTML.");
  return nativeSession(carriers[0].attrs["data-mathbridge-session"]);
}
function nativeSession(text: string): Session {
  inputText(text);
  const v = parseSession(text);
  if (!v.ok) return reject("INVALID_NATIVE", v.errors[0].message);
  const s = v.value;
  if (
    s.chats.A.length !== 1 ||
    s.chats.B.length ||
    s.chats.A[0].blocks.length > 100 ||
    s.chats.A[0].blocks.reduce((n, b) => n + b.runs.length, 0) > 1000
  )
    reject(
      "INVALID_NATIVE",
      "Clipboard native content requires one message, <=100 blocks and <=1000 runs.",
    );
  return s;
}
export async function recognize(source: Source): Promise<Recognition> {
  const result: Recognition = {
    channel: source.channel,
    ...(source.channel === "file" ? { name: source.name } : {}),
    availableTypes: source.channel === "clipboard" ? [...source.types] : [],
    candidates: [],
    detected: "unknown",
    parsed: false,
    reconstructed: false,
    equations: 0,
    layouts: [],
    warnings: [],
    errors: [],
    externalWordEditability: "NOT YET VERIFIED",
  };
  const warn = (message: string) =>
    result.warnings.push({
      code: "RECOGNITION_LIMITATION",
      path: "$",
      message,
    });
  try {
    const registry = createRecognitionRegistry();
    let value = "",
      format = "plain-text";
    let native: Session | undefined;
    if (source.channel === "file") {
      if (source.data.length > 4_000_000)
        reject("FILE_LIMIT", "Files are limited to 4 MB; text/XML to 1 MB.");
      const extension = source.name.toLowerCase().split(".").at(-1)!;
      if (extension === "docx") {
        format = "docx";
        result.detected = format;
        const out = importBinary(docxAdapter, source.data);
        if (!out.ok) {
          result.errors = out.errors;
          result.conversion = out.report;
          return result;
        }
        result.document = out.value;
        result.conversion = out.report;
        result.parsed = true;
      } else {
        const unsupported: Record<string, string> = {
          pdf: "PDF",
          pptx: "PowerPoint PPTX",
          xlsx: "Excel XLSX",
          odt: "OpenDocument ODT",
          pages: "Apple Pages",
          png: "image",
          jpg: "image",
          jpeg: "image",
        };
        if (unsupported[extension]) {
          result.detected = unsupported[extension];
          warn(
            "Recognized container only; no implemented mathematical reconstruction.",
          );
          return result;
        }
        value = inputText(
          new TextDecoder("utf-8", { fatal: true }).decode(source.data),
        );
        const exts: Record<string, string> = {
          mml: "mathml",
          xml: "xml",
          omml: "omml",
          html: "html",
          htm: "html",
          md: "markdown",
          markdown: "markdown",
          json: "json",
          mathjson: "mathjson",
          tex: "latex",
          eqtxt: "eqtxt-json",
          txt: "plain-text",
        };
        if (!exts[extension] && !source.hint)
          reject(
            "UNSUPPORTED_FILE",
            "Unsupported extension. Choose a supported source format explicitly.",
          );
        format = source.hint ?? exts[extension];
      }
    } else {
      if (source.types.length > 32 || Object.keys(source.data).length > 16)
        reject("CLIPBOARD_LIMIT", "Too many clipboard representations.");
      let total = 0;
      for (const s of Object.values(source.data)) {
        inputText(s);
        total += new TextEncoder().encode(s).length;
      }
      if (total > 3_000_000)
        reject(
          "CLIPBOARD_LIMIT",
          "Clipboard text exceeds aggregate limit 3 MB.",
        );
      if (CUSTOM in source.data || EVENT_NATIVE in source.data) {
        value = source.data[CUSTOM] ?? source.data[EVENT_NATIVE];
        format = "mathbridge-native";
        result.detected = format;
        native = nativeSession(value);
      } else if (
        /data-mathbridge-clipboard\s*=/.test(source.data["text/html"] ?? "")
      ) {
        value = source.data["text/html"];
        format = "mathbridge-native";
        result.detected = format;
        native = nativeHtml(value);
      } else if (source.data["application/mathml+xml"]) {
        value = source.data["application/mathml+xml"];
        format = "mathml";
      } else if (
        /<math\b|data-mathbridge-(?:document|latex)\s*=/.test(
          source.data["text/html"] ?? "",
        )
      ) {
        value = source.data["text/html"];
        format = "html";
      } else if (source.data["application/x-latex"]) {
        value = source.data["application/x-latex"];
        format = "latex";
      } else {
        value = source.data["text/plain"] ?? source.data["text/html"] ?? "";
        format =
          source.hint ??
          (source.data["text/plain"] !== undefined ? "plain-text" : "html");
      }
      if (!value) {
        result.detected = source.types.some((t) => t.startsWith("image/"))
          ? "image-only"
          : "unsupported";
        warn(
          "Only browser-exposed MIME types were inspected. Images are not OCR or structured equations; use Open document for files.",
        );
        return result;
      }
      warn(
        "Browser-exposed representations only. Windows/OLE/private native clipboard formats were not enumerated.",
      );
    }
    if (!result.document) {
      if (native) {
        result.document = native;
        result.conversion = report("preserved", "preserved", "preserved", [
          "Validated native clipboard structure; appearance is not mathematical equivalence.",
        ]);
        result.parsed = true;
      } else {
        const trimmed = value.trim();
        if (
          format === "json" ||
          (format === "plain-text" && /^[\[{]/.test(trimmed))
        ) {
          let obj: unknown;
          try {
            obj = JSON.parse(value);
          } catch {
            if (format === "json")
              reject("MALFORMED_JSON", "Malformed JSON input.");
          }
          if (
            obj &&
            typeof obj === "object" &&
            "format" in obj &&
            (obj as { format: unknown }).format === "mathbridge"
          )
            format = "eqtxt-json";
          else if (format === "json") format = "mathjson";
        }
        if (
          format === "xml" ||
          (format === "plain-text" &&
            /^<(?:\?xml|math\b|[A-Za-z_]+:(?:math|oMath))/.test(trimmed))
        ) {
          if (
            /schemas\.openxmlformats\.org\/officeDocument\/2006\/math/.test(
              value,
            )
          )
            format = "omml";
          else if (/<(?:(?:[A-Za-z_]+):)?math\b/.test(value)) format = "mathml";
          else reject("UNSUPPORTED_XML", "No supported mathematical XML root.");
        }
        if (format === "plain-text") {
          const parsed = parsePlain(value);
          result.document = oneMath(mathRun(""));
          result.document.chats.A = [parsed.message];
          result.parsed = true;
          result.conversion = report(
            parsed.math ? "partial" : "not-applicable",
            parsed.math ? "partial" : "not-applicable",
            parsed.math ? "preserved" : "not-applicable",
            parsed.warnings,
          );
          if (/\$[^\n]+\$/.test(value)) {
            result.candidates.push({
              format: "markdown",
              reason:
                "Dollar notation may be Markdown or literal prose; choose Markdown explicitly to interpret it.",
            });
            warn(
              "Dollar signs were preserved as prose, not silently interpreted.",
            );
          }
        } else {
          if (format === "mathjson") {
            const { mathjsonAdapter } = await import("../formats/mathjson");
            registry.register(mathjsonAdapter);
          }
          const out = registry.import(format, format, value);
          result.parsed =
            out.ok ||
            !out.errors.some((e) =>
              /MALFORMED|INVALID_INPUT|UNSAFE|LIMIT|INVALID_LATEX/.test(e.code),
            );
          if (!out.ok) {
            result.detected = format;
            result.errors = out.errors;
            result.conversion = out.report;
            return result;
          }
          result.document = out.value;
          result.conversion = out.report;
        }
      }
    }
    result.detected = format;
    result.candidates.unshift({
      format,
      reason:
        source.channel === "file"
          ? "Filename/explicit intent followed by structural validation."
          : "Explicit exposed representation, validated before reconstruction.",
    });
    const maths = [...result.document!.chats.A, ...result.document!.chats.B]
      .flatMap((m) => m.blocks.flatMap((b) => b.runs))
      .filter((r): r is import("../sdk").MathRun => r.kind === "math");
    result.equations = maths.length;
    result.layouts = maths.map((r) => r.mode);
    result.reconstructed = maths.length > 0;
    if (!maths.length)
      warn(
        "Parsing succeeded but no mathematical objects were recovered. Ordinary text is not an equation.",
      );
    return result;
  } catch (e) {
    result.errors.push({
      code: (e as { code?: string }).code ?? "RECOGNITION_ERROR",
      path: "$",
      message: e instanceof Error ? e.message : String(e),
    });
    delete result.document;
    return result;
  }
}
