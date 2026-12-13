# 4. Document editor

## What it is

EQtxt edits one local document with prose and editable equations. Use the right-click **Math** item or Ctrl+M / Cmd+M to insert math. Escape leaves an equation. The browser autosaves the current document as JSON in local storage.

## Status

The browser editor, the Linux window, and the Windows build all work. The x86-64 `.deb` was built and verified on Debian, and the Windows `.exe` was built and tested on 2026-12-05.

## How to use

```sh
npm run dev -- --port 5173
```

Open `http://127.0.0.1:5173/notepad.html`. Use `npm run build:notepad` to build the standalone web bundle in `dist-notepad/`.

### File formats in the browser

| Action | Result |
|---|---|
| Open document | Pick a Word `.docx`, Markdown `.md`, or Typst `.typ` file. Supported equations become editable math. |
| Save Word document | Download a `.docx` with Office Math using the existing converter. |
| Save as Markdown | Download `.md` with prose, headings, and inline or display LaTeX. |
| Save as Typst | Download `.typ` source using the subset below. |
| Save as text | Download `.txt` with the original Markdown or Typst source if the document content is unchanged, or regenerated source in that format after edits. Word files and new documents use plain prose with `$LaTeX$` for each equation. |
| Print to PDF | Open a clean print preview with rendered math and launch the browser print dialog. Select the platform's PDF destination to save a PDF. |

Markdown import supports `$…$`, `$$…$$`, `\(…\)`, and `\[…\]` math delimiters. Math source goes into the editor as LaTeX. Markdown styling and other structures can be reduced to prose. Text formats carry prose, headings, and equations. Editor formatting such as bold and paragraph alignment can be lost in those formats.

### Linux window and packaging

The existing Linux window keeps its native Word Open and Save dialogs.

From the repository root, `npm run package:eqtxt` builds the existing Linux tar archive at `dist-eqtxt/eqtxt-linux-x86_64.tar.gz`. It requires WebKitGTK 4.1 and GTK 3. Run `./eqtxt` for the notepad or `./eqtxt --chat` to open the chat webpage. Use `npm run build:desktop` to build the unpacked layout in `dist-eqtxt/eqtxt-linux-x86_64/`.

On x86-64 Linux, `npm run package:deb` builds `dist-eqtxt/eqtxt_<version>_amd64.deb`. Building requires GCC, pkg-config, the GTK 3 and WebKitGTK 4.1 development packages, and dpkg-deb.

The package installs the program and web files under `/usr/lib/eqtxt/`, the launcher at `/usr/bin/eqtxt`, and the desktop entry at `/usr/share/applications/eqtxt.desktop`. It depends on `libwebkit2gtk-4.1-0` and `libgtk-3-0`.

For a real install on a machine with those dependencies, the owner can run `sudo dpkg -i dist-eqtxt/eqtxt_<version>_amd64.deb` from the repository root.

## Limits

The Word path handles a subset of DOCX and Office Math (OMML). Direct LibreOffice/StarMath import is unavailable. Microsoft Word compatibility has yet to be verified. PDF output uses the print dialog.

### Typst subset

- Plain paragraphs separated by blank lines, plus heading levels 1–6 written with leading `=` characters.
- Inline `$x_i$` and display `$ x^2 $` math. EQtxt accepts whitespace just inside either dollar (including tabs or line breaks) as display math and writes a single space on both sides on export.
- Single-letter ASCII variables, decimal numbers, parentheses, and the punctuation `+ - = < > ! . : , |`.
- Fractions `frac(a, b)`, square roots `sqrt(x)`, and subscript and superscript attachments such as `x_i^2` and `x_(i+1)`. Attachments also work on sums, products, integrals, and limits, as in `sum_(i=1)^n`, `integral_0^1`, and `lim_(x arrow.r 0)`.
- Named operators including `sin`, `arcsin`, `det`, `max` and `lim`, bare or with parenthesized arguments. Custom names use `"speed"` or `op("cost")` with ASCII letters and optional following digits. Unmapped bare names keep the equation literal.
- Lowercase Greek names, uppercase Greek names and selected variants. Named symbols include infinity, arithmetic operators, comparisons, arrows, number sets (`NN`, `ZZ`, `QQ`, `RR`, `CC`), set operations, quantifiers, dots, partial derivatives, and nabla. The accepted names and shorthand spellings are listed in [the converter](../../src/formats/typst.ts).

An equation outside the subset stays in the document as literal source text. Typst code, comments, raw spans, and unsupported markup are treated as text. The editor does not run Typst code, load Typst packages, or reproduce Typst page layout. When exporting to Typst, unsupported LaTeX is written as escaped literal source. Typst export can normalize whitespace and symbol spellings. [Typst syntax reference](https://typst.app/docs/reference/syntax/)

## Building the Windows shell from source

The Windows editor is a small native shell (`desktop/eqtxt-win.cpp`) that
hosts the notepad web UI in a WebView2 window. It is compiled with
MinGW-w64 `g++`, against the headers in the Microsoft WebView2 SDK.

```bat
g++ -O2 -std=c++17 -static -DUNICODE -D_UNICODE ^
  -I <webview2-sdk>\build\native\include ^
  desktop\eqtxt-win.cpp -o eqtxt.exe ^
  -lole32 -loleaut32 -lcomdlg32 -lshell32 -luser32 -lgdi32 -luuid
```

The shell ships as three pieces side by side: `eqtxt.exe`,
`WebView2Loader.dll` (the x64 loader from the same WebView2 SDK), and a
`ui` folder holding the `npm run build:notepad` output. One preparation
step matters: in the built `notepad.html`, rewrite the script tag from
`<script type="module" crossorigin src=` to `<script defer src=`, because
the shell serves the page from disk and module scripts will not load
there. The machine running the editor needs the WebView2 Runtime, which
current Windows versions and Microsoft Edge already carry.
