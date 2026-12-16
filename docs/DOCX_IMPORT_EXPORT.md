# DOCX / OMML: bounded local bridge

Stage 3.9 implements an experimental, tested subset. **Microsoft Word interoperability is NOT YET VERIFIED.** LibreOffice 25.2.3.2 independently opened, edited and reopened an exported fraction as a native Formula object. This is LibreOffice evidence only.

## Using the lab

Open `/interop`, choose a local `.docx`, review recognition and warnings, then choose **Use recovered document**. Preview equations use MathLive. Edit visually; Inline / Own line changes only the canonical `mode`, not source. Select DOCX export and download a new document. Existing sessions are never replaced automatically.

## Pipeline and public boundary

`src/documents/zip.ts` → namespace-aware `xml.ts` → `docx.ts` ordered paragraph reader → `omml.ts` → existing Presentation MathML conversion → schema-v1 validation. Export reverses the supported math mapping and writes a new minimal OOXML package. No remote service, filesystem extraction or Office installation is needed by the application.

`docxAdapter` implements the additive SDK `BinaryAdapter` contract. `importBinary` and `exportBinary` return the same structured outcomes, warnings and five fidelity dimensions as text adapters. `documentAdapters` is an explicit optional registry list. The existing string adapter registry and serialized schema are unchanged. `ommlAdapter` is a normal text SDK adapter. Recognition and Office implementations are optional imports, outside the core SDK graph.

```ts
import { importBinary, exportBinary } from '../src/sdk';
import { docxAdapter } from '../src/documents';
const recovered = importBinary(docxAdapter, bytes);
if (recovered.ok) {
  const output = exportBinary(docxAdapter, recovered.value, 'session');
  // Check output.ok and output.report before saving output.value.
}
```

Run `npm run example:office` for the independent Node workflow.

## Supported document content

Transitional WordprocessingML document packages; main body paragraphs, ordinary runs/text, tabs, line breaks, supported paragraph/run properties and native Office equations. Import ignores supported styles and document metadata after bounded parsing. It does not reconstruct pagination or typography. Export creates `[Content_Types].xml`, `_rels/.rels` and `word/document.xml`.

| Office construct | Supported mapping |
|---|---|
| `m:oMath` | Inline equation |
| `m:oMathPara` containing `m:oMath` | Own line / display |
| `m:r/m:t` | Variables, numbers, operators, Greek / Unicode tokens |
| `m:f` with bar type | Fractions and nesting |
| `m:sSup`, `m:sSub`, `m:sSubSup` | Powers and scripts |
| `m:rad` | Square / indexed roots |
| `m:d` | Grouping / delimiters |
| `m:nary` | Integral / summation with supported limits and body |
| `m:m/m:mr/m:e` | Rectangular matrices, at most 20 × 20 |
| m:acc | Hat, bar, dot, double dot, tilde, vector, check, acute, grave and breve |
| w:tbl | Cell paragraphs and equations in row order, including nested tables. Export flattens them to ordinary paragraphs without grid, merge or border information. |
| w:ins and w:del | Accepted view. Insertions remain, deletions and deleted rows are omitted, deleted paragraph breaks join text. Export writes ordinary content without revision history. |
| w:fldSimple and w:fldChar fields | Cached result runs and equations become ordinary content. Nested fields are supported. Instructions (w:instrText) are never evaluated or exported. No cache means no result. |
| m:eqArr | 1–20 nonempty rows as gathered math. Alignment and spacing may change. |

Unsupported DOCX equations (including unknown accents and elements) become literal [unsupported Office Math: …] text containing normalized XML on import or source LaTeX on export. Malformed structures and resource limits still raise errors. Standalone OMML conversion remains strict. Unsupported Word features include drawings and embedded objects. This is a supported grammar, not a complete OOXML XSD validator.

Display equations are emitted in `w:p/m:oMathPara`; inline equations remain `w:p/m:oMath`. Display runs among prose split the exported Word paragraphs; original block grouping is therefore not guaranteed on reimport. Font size is not used to represent layout intent.

## Fidelity and provenance

Original LaTeX in the exporting canonical object is never rewritten. Import creates generated LaTeX from OMML; it cannot recover a LaTeX source that the Word file never contained. `metadata.origin` identifies `import:omml:generated-latex`; the existing `originalSource` field holds the generated baseline for subsequent edit tracking. An alternate representation retains namespace-normalized validated OMML, not byte-identical XML. No schema migration is needed.

Text ordering, supported editable mathematical constructs and layout intent are tested. Token grouping, function typography, spacing, delimiters and serialization may change; general structure and appearance reports remain partial. Exact LaTeX string equality and mathematical equivalence are not claimed for Office round trips. Editability refers to recovered MathLive fields unless an external program is explicitly named.

## Resource and security boundaries

- Compressed input: 4,000,000 bytes; total expanded data: 8,000,000 bytes; 128 entries; per-entry expansion ratio ≤200.
- ZIP central/local header agreement, CRC, data descriptors, overlapping ranges, duplicate paths and unsafe paths checked. ZIP64, encryption, symlinks and alternate-name extra fields rejected. DEFLATE is streamed in 256-byte input slices with output bounds.
- XML ≤1,000,000 UTF-8 bytes per part, depth 48, combined 50,000 nodes, at most 256 equations. All XML and relationship parts are bounded and parsed.
- DTDs, entity declarations, processing instructions and CDATA are unsupported. No external fetches, code execution or archive extraction.
- All external relationships fail; internal targets must resolve safely to present package parts. Unknown relationship types, unexpected content types, macros, actual media and embedded binary parts fail. Unused standard PNG/JPEG content-type declarations are accepted for LibreOffice compatibility; this does not permit image payloads.
- Supported ancillary XML is parsed but not reconstructed. Ordinary full-featured Word documents may be rejected, deliberately.

Tests include malformed ZIP/XML, excessive archive entries, declared and actual expansion bombs, oversized/deep XML, external/missing relationships, dangerous content types, unsupported structures and hidden arguments. This is a bounded experimental importer, not a comprehensive hostile-document security audit.

## Reproduction and evidence

`tests/fixtures/stage3-9/generate.py` produces explicitly synthetic, hand-authored OMML fixtures independently of the application exporter. `libreoffice-edited.docx` was saved by actual LibreOffice from a EQtxt export of a synthetic fraction. See fixture README for provenance. Neither is a Microsoft Word-produced fixture.

Run `npm test`, `npm run test:conformance`, `npm run example:office`, then `python3 tests/inspect-office-package.py`. The last command uses independent Python ZIP/XML libraries, not the application reader. Browser tests cover visual import, editing, layout, export and reimport. External automation is in `tests/libreoffice-office.py` and requires an isolated local LibreOffice UNO listener on port 9227; it is not an application dependency. Office verification writes artifacts to `test-results/evidence/`.

LibreOffice preserves the Consolas character style **EQtxt Code** and paragraph style **EQtxt Code Block** on DOCX resave. The importer recognizes their style IDs, so a user-selected monospace font alone retains its ordinary text semantics.
