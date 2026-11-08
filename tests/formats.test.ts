import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { join } from "node:path";
import {
  mathRun,
  message,
  textRun,
  emptySession,
  runConformance,
  type Session,
  type Outcome,
  type MathRun,
} from "../src/sdk";
import { createFormatRegistry, formatAdapters } from "../src/formats";
import { corpus } from "./fixtures";
const registry = createFormatRegistry();
import { formatCorpus, formatFixture as fixture } from "./format-fixtures";
const get = <T>(r: Outcome<T>): T => {
  assert.ok(r.ok, JSON.stringify(r));
  return r.value;
};
const runs = (s: Session) =>
  [...s.chats.A, ...s.chats.B].flatMap((m) => m.blocks.flatMap((b) => b.runs));
const maths = (s: Session) =>
  runs(s).filter((r): r is MathRun => r.kind === "math");
for (const format of ["mathml", "mathjson", "html", "markdown"])
  test(`${format}: required corpus export/import routes with accurate source policy`, () => {
    for (const [index, source] of formatCorpus.entries()) {
      const run = mathRun(source);
      run.mode = index % 2 ? "display" : "inline";
      const original = structuredClone(run);
      const exported = registry.export(format, "math", format, run);
      const text = get(exported);
      const imported = registry.import(format, format, text);
      const recovered = maths(get(imported))[0];
      assert.ok(recovered);
      assert.equal(run.source, original.source);
      assert.deepEqual(run, original);
      if (format !== "mathjson") {
        assert.equal(recovered.source, source);
        assert.equal(recovered.mode, run.mode);
      } else {
        assert.ok(imported.ok);
        assert.equal(imported.report.fidelity.originalSource, "partial");
        assert.ok(
          recovered.alternates?.some(
            (a) => a.format === "mathjson" && a.source === text,
          ),
        );
        const reexport = get(
          registry.export(format, "math", format, recovered),
        );
        assert.ok(JSON.parse(reexport));
      }
    }
  });
test("HTML native session round trip is exact including source metadata, IDs and modes", () => {
  const s = fixture();
  const r = maths(s)[0];
  r.metadata.originalSource = "old source";
  r.metadata.edited = true;
  r.alternates = [{ format: "opaque", source: "old alternative" }];
  const html = get(registry.export("html", "session", "html", s));
  assert.ok(html.includes("<math xmlns="));
  assert.ok(!html.includes("<script"));
  assert.deepEqual(get(registry.import("html", "html", html)), s);
});
test("foreign Presentation MathML generates editable LaTeX and records source provenance", () => {
  const sources = [
    "<mfrac><mn>1</mn><mfrac><mi>x</mi><mn>2</mn></mfrac></mfrac>",
    "<msubsup><mo>∫</mo><mn>0</mn><mn>1</mn></msubsup>",
    "<msubsup><mo>∑</mo><mn>1</mn><mi>n</mi></msubsup>",
    "<mfenced><msup><mi>α</mi><mn>2</mn></msup></mfenced>",
    "<mtable><mtr><mtd><mn>1</mn></mtd><mtd><mn>2</mn></mtd></mtr></mtable>",
  ];
  for (const body of sources) {
    const raw = `<math xmlns="http://www.w3.org/1998/Math/MathML">${body}</math>`;
    const result = registry.import("mathml", "mathml", raw);
    const run = maths(get(result))[0];
    assert.ok(run.source);
    assert.equal(run.metadata.origin, "import:mathml:generated-latex");
    assert.equal(run.alternates?.[0].source, raw);
    assert.ok(result.ok);
    assert.equal(result.report.fidelity.originalSource, "partial");
    assert.equal(result.report.fidelity.editability, "preserved");
  }
});
test("foreign HTML preserves ordered prose/math, display mode and degrades styling to text", () => {
  const html =
    '<p>Before <math display="block"><mfrac><mn>1</mn><mn>2</mn></mfrac></math> after <b>bold</b></p><p>Next.</p>';
  const s = get(registry.import("html", "html", html));
  assert.deepEqual(
    runs(s).map((r) => (r.kind === "math" ? r.source : r.text)),
    ["Before ", String.raw`\frac{1}{2}`, " after bold", "Next."],
  );
  assert.equal(maths(s)[0].mode, "display");
  const noMath = get(
    registry.import("html", "html", "<p>Just ordinary <em>prose</em>.</p>"),
  );
  assert.equal(maths(noMath).length, 0);
});
test("Markdown dialect handles dollars, brackets, multiple equations and multiline displays", () => {
  for (const source of [
    String.raw`Before $x^2$ and \(\alpha\) after`,
    String.raw`Before $$x^2$$ and \[\alpha\] after`,
  ]) {
    const s = get(registry.import("markdown", "markdown", source));
    assert.deepEqual(
      maths(s).map((r) => r.source),
      ["x^2", String.raw`\alpha`],
    );
  }
  const s = get(
    registry.import("markdown", "markdown", "$$\n\\frac{1}{2}\n\n+x\n$$"),
  );
  assert.equal(maths(s)[0].source, "\n\\frac{1}{2}\n\n+x\n");
  assert.equal(maths(s)[0].mode, "display");
});
test("Markdown protects escaped delimiters, code spans and fenced code", () => {
  const source =
    "Literal \\$x\\$ and `\\(y\\) $z$`.\n\n```latex\n$not_math$\n\\[also_code\\]\n```\n\n\\(real\\)";
  const s = get(registry.import("markdown", "markdown", source));
  assert.deepEqual(
    maths(s).map((r) => r.source),
    ["real"],
  );
  assert.ok(
    runs(s).some((r) => r.kind === "text" && r.text.includes("$not_math$")),
  );
  assert.ok(runs(s).some((r) => r.kind === "text" && r.text.includes("$z$")));
});
test("Markdown escaping keeps literal mathematical-looking prose as prose", () => {
  const m = message();
  m.blocks[0].runs = [
    { ...textRun(), text: "literal $x$ and \\(z\\) `code` [link]" },
  ];
  const encoded = get(registry.export("markdown", "message", "markdown", m));
  const decoded = get(registry.import("markdown", "markdown", encoded));
  assert.equal(maths(decoded).length, 0);
  assert.equal(
    (runs(decoded)[0] as any).text,
    (m.blocks[0].runs[0] as any).text,
  );
});
test("empty documents work for HTML/Markdown; mathematical formats reject session export clearly", () => {
  for (const f of ["html", "markdown"])
    assert.deepEqual(
      get(
        registry.import(
          f,
          f,
          get(registry.export(f, "session", f, emptySession())),
        ),
      ),
      emptySession(),
    );
  for (const f of ["mathml", "mathjson"]) {
    const r = registry.export(f, "session", f, emptySession());
    assert.equal(r.ok, false);
  }
});
test("format negative cases reject unsafe XML/HTML, malformed data, nesting and oversized inputs", () => {
  const bad: Record<string, string[]> = {
    mathml: [
      "<math>",
      '<!DOCTYPE math [<!ENTITY x SYSTEM "https://invalid.invalid">]><math>&x;</math>',
      "<math><apply><plus/></apply></math>",
      '<math><mi href="javascript:alert(1)">x</mi></math>',
      "<math><mfrac><mn>1</mn></mfrac></math>",
      "<math>" +
        "<mrow>".repeat(40) +
        "<mi>x</mi>" +
        "</mrow>".repeat(40) +
        "</math>",
    ],
    mathjson: [
      "{",
      "null",
      '["Execute","x"]',
      '["Divide",1]',
      '{"__proto__":{"polluted":true}}',
      '["Matrix",1]',
      '["Sum","x",["Tuple",1,0,5]]',
    ],
    html: [
      '<img src="https://invalid.invalid/x">',
      '<p onclick="alert(1)">x</p>',
      "<script>alert(1)</script>",
      '<svg onload="alert(1)"></svg>',
      '<a href="javascript:alert(1)">x</a>',
      '<div data-mathbridge-document="99" data-mathbridge-session="{}">x</div>',
      '<div data-mathbridge-document="1" data-mathbridge-session="{">x</div>',
    ],
    markdown: ["![image](https://invalid.invalid/x)", "a\rb"],
  };
  for (const [format, cases] of Object.entries(bad))
    for (const source of cases) {
      const result = registry.import(format, format, source);
      assert.equal(
        result.ok,
        false,
        `${format} accepted ${source.slice(0, 100)}`,
      );
      if (!result.ok) assert.ok(result.errors[0].code);
    }
  for (const f of Object.keys(bad))
    assert.equal(registry.import(f, f, "x".repeat(1_000_001)).ok, false);
  assert.equal(({} as any).polluted, undefined);
});
test("unsupported LaTeX is reported rather than silently stripped on every export route", () => {
  for (const f of ["mathml", "mathjson", "html", "markdown"]) {
    const result = registry.export(
      f,
      "math",
      f,
      mathRun(String.raw`\color{red}{x}`),
    );
    assert.equal(result.ok, false);
  }
});
test("compatibility matrix evidence is generated from successful corpus routes", () => {
  const rows = [];
  for (const format of ["mathml", "mathjson", "html", "markdown"])
    for (const source of formatCorpus) {
      const out = registry.export(format, "math", format, mathRun(source));
      assert.ok(out.ok);
      const input = registry.import(format, format, out.value);
      assert.ok(input.ok);
      const recovered = maths(input.value)[0];
      rows.push({
        format,
        source,
        export: true,
        import: true,
        exactSource: recovered.source === source,
        recoveredSource: recovered.source,
        exportReport: out.report,
        importReport: input.report,
      });
    }
  const root = process.env.MATHBRIDGE_EVIDENCE_DIR ?? "test-results/evidence";
  mkdirSync(root, { recursive: true });
  writeFileSync(
    join(root, "format-matrix.json"),
    JSON.stringify(rows, null, 2),
  );
});
test("delimiter-heavy Markdown is rejected by a linear preflight bound", () => {
  assert.equal(
    registry.import("markdown", "markdown", String.raw`\(`.repeat(5000)).ok,
    false,
  );
});
test("new adapters execute from an independent DOM-free SDK consumer", () => {
  const output = execFileSync(
    process.execPath,
    ["--import", "tsx", "examples/formats-consumer.ts"],
    { encoding: "utf8", timeout: 30000 },
  );
  const result = JSON.parse(output);
  assert.equal(result.result, "VERIFIED");
  assert.equal(result.browserDOM, false);
  assert.equal(result.routes.length, 4);
});
test("MathJSON standard functions and Greek characters serialize through supported public APIs", () => {
  for (const expr of [
    ["Abs", "x"],
    ["Exp", "x"],
    ["Log", "x"],
    ["Ln", "x"],
    ["Sqrt", "x"],
    ["Root", "x", 3],
    "alpha",
  ]) {
    const outcome = registry.import(
      "mathjson",
      "mathjson",
      JSON.stringify(expr),
    );
    const run = maths(get(outcome))[0];
    assert.ok(run.source);
    assert.equal(run.metadata.origin, "import:mathjson:generated-latex");
  }
  assert.equal(registry.import("mathjson", "mathjson", JSON.stringify("α")).ok, false, "Unicode symbol serialized as unsupported text must fail explicitly");
  const out = registry.export("mathjson", "math", "mathjson", mathRun("α+β"));
  assert.ok(out.ok);
  assert.equal(out.report.fidelity.visualFidelity, "unsupported");
  assert.equal(out.report.fidelity.originalSource, "partial");
});
