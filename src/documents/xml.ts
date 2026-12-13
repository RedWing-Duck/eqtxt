import { SaxesParser } from "saxes";
import { reject, escapeText } from "../formats/common";
export const NS = {
  m: "http://schemas.openxmlformats.org/officeDocument/2006/math",
  w: "http://schemas.openxmlformats.org/wordprocessingml/2006/main",
  r: "http://schemas.openxmlformats.org/officeDocument/2006/relationships",
  p: "http://schemas.openxmlformats.org/package/2006/relationships",
  ct: "http://schemas.openxmlformats.org/package/2006/content-types",
};
export type X = {
  ns: string;
  name: string;
  attrs: Record<string, string>;
  children: (X | string)[];
};
export const kids = (x: X) =>
  x.children.filter((v): v is X => typeof v !== "string");
export const content = (x: X): string =>
  x.children.map((v) => (typeof v === "string" ? v : content(v))).join("");
export function parseXml(source: string, budget = { nodes: 0 }): X {
  if (
    source.length > 1_000_000 ||
    new TextEncoder().encode(source).length > 1_000_000
  )
    reject("XML_LIMIT", "XML part exceeds 1 MB.");
  if (/<!DOCTYPE|<!ENTITY/i.test(source))
    reject("UNSAFE_XML", "DTD/entity declarations are forbidden.");
  const stack: X[] = [];
  let root: X | undefined;
  const parser = new SaxesParser({ xmlns: true });
  parser.on("error", (e) => reject("MALFORMED_XML", e.message));
  parser.on("processinginstruction", () =>
    reject("UNSAFE_XML", "Processing instructions are unsupported."),
  );
  parser.on("doctype", () => reject("UNSAFE_XML", "DTD is forbidden."));
  parser.on("cdata", () => reject("UNSAFE_XML", "CDATA is unsupported."));
  parser.on("opentag", (tag) => {
    if (++budget.nodes > 50_000 || stack.length >= 48)
      reject("XML_LIMIT", "XML exceeds package node budget 50000 or depth 48.");
    const node: X = {
      ns: tag.uri,
      name: tag.local,
      attrs: Object.create(null),
      children: [],
    };
    for (const attr of Object.values(tag.attributes)) {
      if (attr.name === "xmlns" || attr.prefix === "xmlns") continue;
      if (["__proto__", "constructor", "prototype"].includes(attr.local))
        reject("UNSAFE_XML", "Unsafe attribute name.");
      node.attrs[attr.uri ? `{${attr.uri}}${attr.local}` : attr.local] =
        attr.value;
    }
    if (stack.length) stack.at(-1)!.children.push(node);
    else if (root) reject("MALFORMED_XML", "Expected one root.");
    else root = node;
    stack.push(node);
  });
  parser.on("text", (value) => {
    if (stack.length) stack.at(-1)!.children.push(value);
    else if (value.trim()) reject("MALFORMED_XML", "Text outside root.");
  });
  parser.on("closetag", () => {
    stack.pop();
  });
  parser.write(source).close();
  if (!root) reject("MALFORMED_XML", "Missing XML root.");
  return root!;
}
export function attr(x: X, local: string, ns: string = NS.m): string | undefined {
  return x.attrs[`{${ns}}${local}`] ?? x.attrs[local];
}
export function xmlText(s: string) {
  for (const ch of s) {
    const c = ch.codePointAt(0)!;
    if (
      (c < 32 && ![9, 10, 13].includes(c)) ||
      (c >= 0xd800 && c <= 0xdfff) ||
      c === 0xfffe ||
      c === 0xffff
    )
      reject(
        "INVALID_XML_TEXT",
        "Text has characters not representable in XML 1.0.",
      );
  }
  return escapeText(s);
}
export function serializeOffice(x: X, root = true): string {
  const prefix = Object.entries(NS).find(([, uri]) => uri === x.ns)?.[0];
  if (!prefix)
    reject(
      "UNSUPPORTED_NAMESPACE",
      `Cannot retain unsupported namespace ${x.ns}.`,
    );
  const name = `${prefix}:${x.name}`;
  const attributes = Object.entries(x.attrs)
    .map(([key, v]) => {
      const matched = /^\{([^}]+)\}(.+)$/.exec(key);
      if (!matched) return ` ${key}="${xmlText(v)}"`;
      const p =
        matched[1] === "http://www.w3.org/XML/1998/namespace"
          ? "xml"
          : Object.entries(NS).find(([, uri]) => uri === matched[1])?.[0];
      if (!p)
        reject("UNSUPPORTED_NAMESPACE", "Unsupported attribute namespace.");
      return ` ${p}:${matched[2]}="${xmlText(v)}"`;
    })
    .join("");
  const declarations = root
    ? Object.entries(NS)
        .map(([p, uri]) => ` xmlns:${p}="${uri}"`)
        .join("")
    : "";
  return `<${name}${declarations}${attributes}>${x.children.map((v) => (typeof v === "string" ? xmlText(v) : serializeOffice(v, false))).join("")}</${name}>`;
}
