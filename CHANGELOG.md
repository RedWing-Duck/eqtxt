# Changelog

All notable changes to EQtxt are recorded here. The format follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and EQtxt uses
[Semantic Versioning](https://semver.org/): one product version for the
whole repository, shared by all four versions of EQtxt.

## [Unreleased]

## [0.2.1] - 2026-12-09

Packaging and documentation cleanup for the AGPLv3 switch. No behavior changes.

- Added llms.txt and llms-full.txt at the site root: a curated index and a full plain-text description of EQtxt for LLM readers, so AI tools summarising the project work from the project's own words.

- Homepage demo: the example sentence now actually wraps on mobile; the page-wide no-wrap rule for code chips was overriding the wrap fix, and the example block now opts out of it.

- Homepage demo: the example sentence now wraps on narrow screens instead of pushing the page sideways.

- Homepage demo: the copy-ready example sentence from the personal website now sits above the demo field, so visitors have something to paste and try immediately.

- Homepage: Open Graph and Twitter card tags with a card image cropped from a real Dev Bench screenshot, so link posts render a proper preview; the lab screenshot now shows the current Dev Bench heading instead of Local Lab.

### Fixed

- License consistency after the AGPLv3 switch: the renderer README no longer describes EQtxt as MIT licensed, the packaging script's Debian copyright label now reads AGPL-3.0-only to match the shipped license, and the npm lockfile version is back in step with package.json.
- Stale version references corrected: the README downloads link, llms-full.txt, the GitHub profile, and the homepage now name the current release.
- Added `THIRD-PARTY-NOTICES.md`, a consolidated list of the third-party code bundled with EQtxt (MathLive, the Compute Engine, the KaTeX typefaces, fflate, markdown-it, parse5, saxes, and the Microsoft WebView2 loader in the Windows package). It now ships inside the downloads.
- Added `scripts/verify-release.mjs`, a release check that inspects the finished downloads (license text, notices file, version strings) rather than only the repository.

## [0.2.0] - 2026-12-09

License change. EQtxt is now dual-licensed: free software under the
GNU Affero General Public License v3.0 (AGPLv3), with a commercial
license available from the author for closed or proprietary use; see
LICENSING.md. No product behavior changes. Releases up to and
including v0.1.1 were published under the MIT License and remain MIT
for anyone who obtained them under those terms; they are superseded
and no longer supported.

## [0.1.1] - 2026-12-06

Housekeeping patch. No product behavior changes: this release exists so
the version tag points at the exact code the downloads are built from,
which v0.1.0 did not after its release-night asset replacement.

### Added

- Product homepage at https://redwing-duck.github.io/eqtxt/ with a live
  in-browser demo of the renderer (2026-12-06).
- Continuous integration: GitHub Actions runs the typecheck, the unit
  tests, every build, and a check that the committed bundles match a
  fresh build, on every push and pull request (2026-12-06).
- This changelog and a contribution guide.

### Fixed

- On release night, an audit found the shipped bundles stale, so the
  v0.1.0 packages were rebuilt from the current source and the assets on
  the release were replaced in place. The `v0.1.0` tag itself was not
  moved; it still points at the commit the release was first built from.

## [0.1.0] - 2026-12-05

First tester release. EQtxt is a free and open-source math-first text
editor: type normal sentences, put LaTeX in them, and edit the equations
visually instead of working in raw code. No account, no cloud copy of
your work. MIT licensed.

### Added

- **Renderer**: the raw render core (JavaScript, CSS, and fonts) that can
  be dropped into an input window in other software, with an example page
  showing how it attaches.
- **Browser extension**: an unpacked Chromium extension that injects the
  editor into chat inputs. Live-verified in Chromium on 2026-12-05 on
  claude.ai, chatgpt.com, gemini.google.com, grok.com, and muse.ai.
- **Website harness**: a basic chat webpage that tells the model plain
  LaTeX in normal sentences is fine, with a blank connector for the
  downloader's own local model or API. No key or provider is baked in;
  unconnected, it replies "Not connected."
- **Document editor** for Windows and Linux: a notepad-style editor that
  opens Word (.docx), Markdown (.md), and Typst (.typ) files with
  supported equations kept editable, and saves as Word, Markdown, Typst,
  or plain text, with PDF through the print dialog.
- Markdown math input with the delimiters `$...$`, `$$...$$`, `\(...\)`, and
  `\[...\]`, entering the editor as LaTeX.

### Known limitations

- The Word path covers a subset of DOCX and Office Math (OMML). Direct
  LibreOffice and StarMath import is not available, and Microsoft Word
  compatibility has not been verified yet.
- Typst support is a defined subset. An equation outside the subset stays
  in the document as literal source text; the editor does not run Typst
  code, load Typst packages, or reproduce Typst page layout.
- PDF output goes through the print dialog.

[Unreleased]: https://github.com/RedWing-Duck/eqtxt/compare/v0.2.1...HEAD
[0.2.1]: https://github.com/RedWing-Duck/eqtxt/releases/tag/v0.2.1
[0.2.0]: https://github.com/RedWing-Duck/eqtxt/releases/tag/v0.2.0
[0.1.1]: https://github.com/RedWing-Duck/eqtxt/releases/tag/v0.1.1
[0.1.0]: https://github.com/RedWing-Duck/eqtxt/releases/tag/v0.1.0
