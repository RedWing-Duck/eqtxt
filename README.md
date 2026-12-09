# EQtxt

EQtxt combines prose and editable LaTeX equations in four versions. Use **Ctrl+M** / **Cmd+M** or the editor's **Math** menu to enter math.

Free and open source under the [GNU AGPLv3](LICENSE), with a commercial license available for closed or proprietary use; see [LICENSING.md](LICENSING.md). **Downloads:** the [v0.2.1 release](https://github.com/RedWing-Duck/eqtxt/releases/tag/v0.2.1) has one file per version: the renderer, the browser extension, the website harness, and the document editor for Windows and Linux.

[![CI](https://github.com/RedWing-Duck/eqtxt/actions/workflows/ci.yml/badge.svg)](https://github.com/RedWing-Duck/eqtxt/actions/workflows/ci.yml)

![The EQtxt document editor: a document where prose and equations sit in the same lines, and the equations stay editable](docs/img/editor.png)

**Try it in the browser:** the [EQtxt homepage](https://redwing-duck.github.io/eqtxt/) runs the renderer as a live demo, no download or account needed.

| Version | Current status |
| --- | --- |
| [1. Renderer](versions/1-renderer/README.md) | Working drop-in editor. The included JavaScript, CSS and fonts can be hosted with your page. |
| [2. Browser extension](versions/2-browser-extension/README.md) | Builds as an unpacked Chromium extension. Live-verified in Chromium on Claude, ChatGPT, Gemini, Grok, and Muse on 2026-12-05. |
| [3. Website chat harness](versions/3-chat/README.md) | Working browser UI. Each send passes the LaTeX harness instruction to the connector. The supplied connector is intentionally blank and replies **Not connected** until you wire your own model. |
| [4. Document editor](versions/4-document/README.md) | Working editor on Windows and Linux. The x86-64 `.deb` was built and verified on Debian, and the Windows build was built and tested on 2026-12-05. |

## Run from source

```sh
npm ci
npm run dev -- --port 5173
```

Open [the renderer example](http://127.0.0.1:5173/versions/1-renderer/example.html), [the chat harness](http://127.0.0.1:5173/versions/3-chat/) or [the document editor](http://127.0.0.1:5173/notepad.html). See the extension README for unpacked installation.

The root page of the dev server is the Dev Bench, the two-chat lab where the structured clipboard format was worked out. It is a development tool, not one of the four versions.

The document editor supports a bounded DOCX/Office Math (OMML) path. Use the platform print dialog's PDF destination for PDF output. See the [DOCX format notes](docs/DOCX_IMPORT_EXPORT.md) for the supported subset.

The npm package is private. Keep the bundled MathLive/KaTeX font license notices with any copies of the fonts.
