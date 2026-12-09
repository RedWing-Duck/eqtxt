# Third-party notices

EQtxt itself is licensed under the GNU Affero General Public License v3.0
(AGPLv3), with a commercial license available; see `LICENSE` and
`LICENSING.md`. EQtxt bundles the third-party components below. Each remains
under its own license, and each of those licenses asks that its copyright
notice be kept with the code, which is the purpose of this file. This file
ships inside every EQtxt download and lives at the top level of the source
repository.

## MathLive 0.111.4

The equation editing fields.

- MIT License. Copyright (c) 2017 - present Arno Gourdol.
- Its license file ships in the renderer bundle at `fonts/MATHLIVE-LICENSE.txt`
  and in the source package at `node_modules/mathlive/LICENSE.txt`.

## Compute Engine 0.173.0 (`@cortex-js/compute-engine`)

- MIT License. Copyright (c) 2019 CortexJS.

## KaTeX typefaces

The KaTeX font faces in `versions/1-renderer/fonts/` are MIT licensed and are
distributed with MathLive. See `fonts/MATHLIVE-LICENSE.txt`. Do not strip that
notice if you copy the fonts.

## fflate 0.8.3

- MIT License. Copyright (c) 2026 Arjun Barrett.

## markdown-it 15.0.3

- MIT License. Copyright (c) 2014 Vitaly Puzrin, Alex Kocharin.

## parse5 8.1.0

- MIT License. Copyright (c) 2013-2019 Ivan Nikulin.

## saxes 6.0.0

- ISC License. Copyright (c) Louis-Dominique Dubeau.

## Microsoft WebView2 loader (Windows download only)

`WebView2Loader.dll` (x64) is a component of the Microsoft Edge WebView2 SDK,
(c) Microsoft Corporation. Microsoft's WebView2 distribution guidance calls
for the loader code to be shipped with the app, as the DLL matching the app's
architecture beside the executable, which is how the Windows download includes
it: https://learn.microsoft.com/en-us/microsoft-edge/webview2/concepts/distribution

The WebView2 Runtime itself is not part of EQtxt and is not in the download.
It is Microsoft's software, present on Windows 11 and most Windows 10
machines, and otherwise obtained from Microsoft, as the Windows `README.txt`
describes.

## Build-time tools

Vite, TypeScript, tsx, and Playwright are used to build and test EQtxt. They
are not distributed in the downloads. They are listed in `package.json` so the
source record is complete.
