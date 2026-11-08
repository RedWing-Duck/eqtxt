import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { zipSync, strToU8 } from "fflate";
import {
  decodeDocx,
  encodeDocx,
  docxAdapter,
  inspectDocx,
  ommlAdapter,
} from "../src/documents";
import { readZip, writeZip } from "../src/documents/zip";
import { parseXml, NS, kids } from "../src/documents/xml";
import {
  mathRun,
  emptySession,
  message,
  textRun,
  importBinary,
  exportBinary,
  runConformance,
  isOutcome,
} from "../src/sdk";
import {
  createRecognitionRegistry,
  recognize,
  latexAdapter,
} from "../src/recognition";
const DOCX_FIXTURES = [
  "tests/fixtures/stage3-9/synthetic-fraction.docx",
  "tests/fixtures/stage3-9/synthetic-corpus.docx",
  "tests/fixtures/stage3-9/libreoffice-edited.docx",
];
const missingDocx = DOCX_FIXTURES.filter((path) => !existsSync(path));
const docxSkip = missingDocx.length
  ? `binary DOCX fixtures were excluded from the import snapshot and were not regenerated: ${missingDocx.join(", ")}`
  : "";
const docxTest = (name: string, fn: () => void | Promise<void>) => {
  if (docxSkip) test(name, { skip: docxSkip }, () => {});
  else test(name, fn);
};
const bytes = (s: string) => new TextEncoder().encode(s),
  fraction = missingDocx.length
    ? new Uint8Array()
    : new Uint8Array(readFileSync(DOCX_FIXTURES[0]));
const maths = (s: ReturnType<typeof emptySession>) =>
  [...s.chats.A, ...s.chats.B]
    .flatMap((m) => m.blocks.flatMap((b) => b.runs))
    .filter((r): r is ReturnType<typeof mathRun> => r.kind === "math");
const parts = () =>
  Object.fromEntries(
    [...readZip(fraction)].map(([k, v]) => [k, new TextDecoder().decode(v)]),
  );
const change = (part: string, value: string) => {
  const p = parts();
  p[part] = value;
  return writeZip(p);
};
const corpus = [
  "x",
  String.raw`\frac{1}{2}`,
  String.raw`\frac{1}{1+\frac{x}{2}}`,
  "x^2",
  "x_i",
  String.raw`\sqrt{x}`,
  String.raw`\alpha+\beta`,
  String.raw`\sum_{i=1}^n i^2`,
  String.raw`\int_0^1 x^2\,dx`,
  String.raw`\begin{bmatrix}1&2\\3&4\end{bmatrix}`,
];
docxTest("synthetic independently authored DOCX corpus recovers 12 editable equations, ordering and modes", () => {
  const s = decodeDocx(
    new Uint8Array(
      readFileSync("tests/fixtures/stage3-9/synthetic-corpus.docx"),
    ),
  );
  assert.equal(maths(s).length, 12);
  assert.equal(maths(s)[0].source, "x");
  assert.equal(maths(s)[1].source, String.raw`\frac{1}{2}`);
  assert.equal(maths(s)[1].mode, "display");
  assert.equal(maths(s)[10].mode, "inline");
  assert.equal(maths(s)[11].mode, "display");
  for (const r of maths(s)) {
    assert.equal(r.metadata.origin, "import:omml:generated-latex");
    assert.ok(r.alternates?.[0].source.includes("oMath"));
  }
  const mixed = s.chats.A[0].blocks[10].runs;
  assert.deepEqual(
    mixed.map((r) => (r.kind === "text" ? r.text : r.source)),
    ["Before ", String.raw`\frac{1}{2}`, " after."],
  );
});
docxTest("all mathematical fixtures export/import actual OMML constructs without mutating native sources", () => {
  const required = [
    "",
    "<m:f>",
    "<m:f>",
    "<m:sSup>",
    "<m:sSub>",
    "<m:rad>",
    "",
    "<m:nary>",
    "<m:nary>",
    "<m:m>",
  ];
  for (const [i, source] of corpus.entries()) {
    const original = mathRun(source);
    original.mode = i % 2 ? "display" : "inline";
    const copy = structuredClone(original);
    const out = exportBinary(docxAdapter, original, "math");
    assert.ok(out.ok, JSON.stringify(out));
    assert.ok(isOutcome(out));
    const xml = new TextDecoder().decode(
      inspectDocx(out.value).parts.get("word/document.xml"),
    );
    assert.ok(xml.includes(required[i]));
    assert.ok(!xml.includes("<w:drawing"));
    assert.ok(!xml.includes("\\frac"));
    const incoming = importBinary(docxAdapter, out.value);
    assert.ok(incoming.ok, JSON.stringify(incoming));
    assert.equal(maths(incoming.value).length, 1);
    assert.equal(maths(incoming.value)[0].mode, original.mode);
    assert.deepEqual(original, copy);
    const second = exportBinary(docxAdapter, incoming.value, "session");
    assert.ok(second.ok, JSON.stringify(second));
    assert.equal(maths(decodeDocx(second.value)).length, 1);
  }
});
docxTest("layout switch changes structural Office paragraphs without changing source or original metadata", () => {
  const r = mathRun(String.raw`\frac{1}{2}`),
    s = structuredClone(r);
  const inline = encodeDocx(r);
  r.mode = "display";
  const display = encodeDocx(r);
  assert.equal(r.source, s.source);
  assert.deepEqual(r.metadata, s.metadata);
  assert.ok(
    !new TextDecoder()
      .decode(readZip(inline).get("word/document.xml"))
      .includes("m:oMathPara"),
  );
  assert.ok(
    new TextDecoder()
      .decode(readZip(display).get("word/document.xml"))
      .includes("m:oMathPara"),
  );
  assert.equal(maths(decodeDocx(display))[0].mode, "display");
});
docxTest("DOCX rejects external/missing relationships, dangerous and mismatched content types", () => {
  const p = parts();
  for (const relation of [
    p["_rels/.rels"].replace(
      'Target="word/document.xml"',
      'Target="https://invalid.invalid/x" TargetMode="External"',
    ),
    p["_rels/.rels"].replace("word/document.xml", "../escape.xml"),
    p["_rels/.rels"].replace("word/document.xml", "missing.xml"),
  ])
    assert.equal(
      importBinary(docxAdapter, change("_rels/.rels", relation)).ok,
      false,
    );
  for (const type of [
    "application/x-msdownload",
    "application/vnd.ms-word.document.macroEnabled.main+xml",
    "text/html",
  ])
    assert.equal(
      importBinary(
        docxAdapter,
        change(
          "[Content_Types].xml",
          p["[Content_Types].xml"].replace(
            "application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml",
            type,
          ),
        ),
      ).ok,
      false,
    );
});
docxTest("DOCX rejects malformed/entity/oversized/deep XML, unsupported equation and Word structures", () => {
  const p = parts();
  for (const xml of [
    "<w:document>",
    `<!DOCTYPE x [<!ENTITY x SYSTEM "https://invalid.invalid">]>${p["word/document.xml"]}`,
    p["word/document.xml"]
      .replace("<m:f>", "<m:acc>")
      .replace("</m:f>", "</m:acc>"),
    p["word/document.xml"]
      .replace("<m:f>", "<m:evilPr>")
      .replace("</m:f>", "</m:evilPr>"),
    p["word/document.xml"]
      .replace("<w:p>", "<w:tbl>")
      .replace("</w:p>", "</w:tbl>"),
    "<x>".repeat(60) + "</x>".repeat(60),
  ])
    assert.equal(
      importBinary(docxAdapter, change("word/document.xml", xml)).ok,
      false,
      xml.slice(0, 100),
    );
  const stored = zipSync(
    Object.fromEntries(
      Object.entries({ ...p, "word/document.xml": "x".repeat(1_000_001) }).map(
        ([k, v]) => [k, strToU8(v)],
      ),
    ),
    { level: 0 },
  );
  assert.equal(importBinary(docxAdapter, stored).ok, false);
});
docxTest("ZIP preflight rejects bombs, excessive entries, traversal, malformed bytes and actual expansion lies", () => {
  for (const b of [
    new Uint8Array(),
    new Uint8Array(4_000_001),
    bytes("not zip"),
    zipSync({ "../escape.xml": bytes("x") }),
    zipSync(
      Object.fromEntries(
        Array.from({ length: 129 }, (_, i) => [`${i}.xml`, bytes("x")]),
      ),
    ),
    zipSync({ "bomb.xml": bytes("x".repeat(2_000_000)) }),
  ])
    assert.throws(() => readZip(b));
  const lie = zipSync({ "bomb.xml": bytes("x".repeat(1_000_000)) });
  const view = new DataView(lie.buffer);
  view.setUint32(22, 1, true);
  for (let i = 0; i < lie.length - 46; i++)
    if (view.getUint32(i, true) === 0x02014b50) {
      view.setUint32(i + 24, 1, true);
      break;
    }
  assert.throws(() => readZip(lie), /expansion|limit/i);
  const corrupt = fraction.slice();
  corrupt[60] ^= 0xff;
  assert.throws(() => readZip(corrupt));
});
docxTest("recognizer is DOM-free, conservative with prose, explicit about images and file intent", async () => {
  assert.equal(typeof document, "undefined");
  const plain = await recognize({
    channel: "clipboard",
    types: ["text/plain"],
    data: {
      "text/plain": "The price is $5, x^2 and \\alpha are ordinary prose.",
    },
  });
  assert.equal(plain.equations, 0);
  assert.equal(plain.errors.length, 0);
  const explicit = await recognize({
    channel: "clipboard",
    types: ["text/plain"],
    data: { "text/plain": String.raw`Before \(\frac{1}{2}\) after` },
  });
  assert.equal(explicit.equations, 1);
  assert.equal(maths(explicit.document!)[0].source, String.raw`\frac{1}{2}`);
  const image = await recognize({
    channel: "clipboard",
    types: ["image/png"],
    data: {},
  });
  assert.equal(image.detected, "image-only");
  assert.equal(image.reconstructed, false);
  const doc = await recognize({
    channel: "file",
    name: "sample.docx",
    data: fraction,
  });
  assert.equal(doc.equations, 1);
  assert.equal(doc.externalWordEditability, "NOT YET VERIFIED");
});
docxTest("recognizer reuses MathML, HTML, Markdown and MathJSON with visible typed failures", async () => {
  for (const [name, input] of [
    ["x.mml", "<math><mfrac><mn>1</mn><mn>2</mn></mfrac></math>"],
    ["x.md", "Before $x^2$ after"],
    ["x.html", "<p>Before <math><mi>x</mi></math> after</p>"],
    ["x.json", '["Divide",1,2]'],
  ]) {
    const result = await recognize({
      channel: "file",
      name,
      data: bytes(input),
    });
    assert.equal(result.equations, 1, JSON.stringify(result));
  }
  const unsafe = await recognize({
    channel: "file",
    name: "unsafe.html",
    data: bytes('<img src="https://invalid.invalid/x">'),
  });
  assert.ok(unsafe.errors.length);
});
docxTest("native clipboard priority is validated and malformed native data cannot downgrade", async () => {
  const s = decodeDocx(fraction);
  const registry = createRecognitionRegistry();
  const native = registry.export("eqtxt-json", "session", "eqtxt-json", s);
  assert.ok(native.ok);
  const good = await recognize({
    channel: "clipboard",
    types: ["application/vnd.mathbridge.eqtxt+json", "text/plain"],
    data: {
      "application/vnd.mathbridge.eqtxt+json": native.value,
      "text/plain": "different",
    },
  });
  assert.equal(good.detected, "mathbridge-native");
  assert.equal(good.equations, 1);
  const bad = await recognize({
    channel: "clipboard",
    types: ["application/vnd.mathbridge.eqtxt+json", "text/plain"],
    data: {
      "application/vnd.mathbridge.eqtxt+json": "{",
      "text/plain": String.raw`\(x\)`,
    },
  });
  assert.ok(bad.errors.length);
  assert.equal(bad.document, undefined);
});

docxTest("native LibreOffice-produced DOCX retains the edited fraction", () => {
  const s = decodeDocx(
    new Uint8Array(
      readFileSync("tests/fixtures/stage3-9/libreoffice-edited.docx"),
    ),
  );
  assert.equal(maths(s).length, 1);
  assert.equal(maths(s)[0].source, String.raw`\frac{3}{4}`);
});
test("populated hidden Office math arguments fail rather than disappear", () => {
  for (const body of [
    '<m:rad><m:radPr><m:degHide m:val="1"/></m:radPr><m:deg><m:r><m:t>3</m:t></m:r></m:deg><m:e><m:r><m:t>x</m:t></m:r></m:e></m:rad>',
    '<m:nary><m:naryPr><m:subHide m:val="1"/></m:naryPr><m:sub><m:r><m:t>1</m:t></m:r></m:sub><m:sup/><m:e><m:r><m:t>x</m:t></m:r></m:e></m:nary>',
  ]) {
    const out = createRecognitionRegistry().import("omml", "omml",
      `<m:oMath xmlns:m="${NS.m}">${body}</m:oMath>`,
    );
    assert.equal(out.ok, false);
  }
});
