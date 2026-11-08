import { SaxesParser } from "saxes";
import { parseFragment } from "parse5";
import { inputText, reject, escapeText } from "./common";
export type Tree = {
  name: string;
  attrs: Record<string, string>;
  children: (Tree | string)[];
};
export const text = (n: Tree): string =>
  n.children.map((c) => (typeof c === "string" ? c : text(c))).join("");
export const elements = (n: Tree): Tree[] =>
  n.children.filter((c): c is Tree => typeof c !== "string");
export function xmlTree(source: string): Tree {
  inputText(source);
  if (/<!DOCTYPE|<!ENTITY/i.test(source))
    reject("UNSAFE_XML", "DTD and entities are unsupported.");
  const stack: Tree[] = [];
  let root: Tree | undefined;
  let nodes = 0;
  const parser = new SaxesParser({ xmlns: true });
  parser.on("error", (e) => reject("MALFORMED_XML", e.message));
  parser.on("doctype", () => reject("UNSAFE_XML", "DTD is unsupported."));
  parser.on("processinginstruction", () =>
    reject("UNSAFE_XML", "XML processing instructions are unsupported."),
  );
  parser.on("opentag", (tag) => {
    if (++nodes > 5000 || stack.length >= 32)
      reject("LIMIT", "XML exceeds 5000 elements or depth 32.");
    if (tag.uri && tag.uri !== "http://www.w3.org/1998/Math/MathML")
      reject(
        "UNSUPPORTED_NAMESPACE",
        "Only Presentation MathML namespace is supported.",
      );
    const node: Tree = { name: tag.local, attrs: {}, children: [] };
    for (const a of Object.values(tag.attributes)) {
      if (a.name === "xmlns" || a.prefix === "xmlns") continue;
      if (
        a.prefix ||
        ["__proto__", "constructor", "prototype"].includes(a.name)
      )
        reject("UNSAFE_XML", "Unsupported XML attribute namespace/name.");
      node.attrs[a.local] = a.value;
    }
    if (stack.length) stack.at(-1)!.children.push(node);
    else if (root) reject("MALFORMED_XML", "Expected one MathML root.");
    else root = node;
    stack.push(node);
  });
  parser.on("text", (s) => {
    if (stack.length) stack.at(-1)!.children.push(s);
    else if (s.trim()) reject("MALFORMED_XML", "Text outside MathML root.");
  });
  parser.on("cdata", () => reject("UNSAFE_XML", "CDATA is unsupported."));
  parser.on("closetag", () => {
    stack.pop();
  });
  parser.write(source).close();
  if (!root) reject("MALFORMED_XML", "Missing MathML root.");
  return root!;
}
export function htmlTree(source: string): Tree {
  inputText(source);
  if ((source.match(/</g)?.length ?? 0) > 10000)
    reject("LIMIT", "HTML has too many markup tokens.");
  if (/<!DOCTYPE[^>]*(?:SYSTEM|PUBLIC)|<!ENTITY/i.test(source))
    reject("UNSAFE_HTML", "External declarations are unsupported.");
  const root = parseFragment(source);
  let count = 0;
  const convert = (n: any, depth: number): Tree | string => {
    if (++count > 10000 || depth > 32)
      reject("LIMIT", "HTML exceeds 10000 nodes or depth 32.");
    if (n.nodeName === "#text") return n.value;
    if (n.nodeName === "#comment") return "";
    const attrs: Record<string, string> = {};
    for (const a of n.attrs ?? []) {
      if (
        a.name === "xmlns" &&
        a.value === "http://www.w3.org/1998/Math/MathML"
      )
        continue;
      if (
        ["__proto__", "constructor", "prototype"].includes(a.name) ||
        a.namespace
      )
        reject("UNSAFE_HTML", "Unsafe attribute name/namespace.");
      attrs[a.name] = a.value;
    }
    return {
      name: n.tagName ?? "root",
      attrs,
      children: (n.childNodes ?? []).map((c: any) => convert(c, depth + 1)),
    };
  };
  return convert(root, 0) as Tree;
}
export function serialize(n: Tree): string {
  return `<${n.name}${Object.entries(n.attrs)
    .map(([k, v]) => ` ${k}="${escapeText(v)}"`)
    .join(
      "",
    )}>${n.children.map((c) => (typeof c === "string" ? escapeText(c) : serialize(c))).join("")}</${n.name}>`;
}
