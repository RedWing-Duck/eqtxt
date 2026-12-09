# 1. Renderer

## What it is

A drop-in contenteditable editor for prose and inline MathLive formulas. The renderer, document editor and website chat use the same composer.

## Status

Working drop-in bundle.

- Right-click **Math**, or **Ctrl+M** / **Cmd+M**, turns math mode on at the caret.
- The caret becomes the heartbeat M. Escape, or toggling again, returns to prose.
- Backspace at a formula boundary and the empty-formula sweep are the current desktop behavior.

## How to use

Copy this folder. You need `example.html`, `eqtxt-renderer.css`, `eqtxt-renderer.iife.js`, and `fonts/`. No build step and no network.

```html
<link rel="stylesheet" href="./eqtxt-renderer.css" />
<div id="editor"></div>
<script src="./eqtxt-renderer.iife.js"></script>
<script>
  const editor = Eqtxt.attachEqtxt(document.querySelector("#editor"), {
    variant: "document", // or "chat" for the calculator button
    fontsDirectory: "./fonts/",
    placeholder: "Write…",
    onChange() {},
    onSend() {},
  });
  editor.getDraft(); // { text, latex }
  editor.focus();
  editor.destroy();
</script>
```

`attachEqtxt` expects an empty `div`. Open `example.html` in a browser, or serve this folder. The fonts must stay next to the page when `fontsDirectory` is `./fonts/`.

### Source and rebuild

| Piece | Path |
|---|---|
| Drop-in function | `src/renderer/index.ts` |
| Editing behavior | `src/single-chat/composer.ts` |
| MathLive layout fixes | `src/editor/index.ts` |
| Styles | `src/single-chat/style.css`, `src/notepad/style.css` |

The notepad and website chat import the composer directly. Rebuild the renderer from the repository root.

```sh
npm run build:renderer
```

## Limits

The document variant omits the calculator button. Use the chat variant to include it. The bundled stylesheet includes shared styles for the host page, so review its effect alongside your own CSS.

### License

EQtxt is released under the GNU Affero General Public License v3.0 (AGPLv3); see the top-level `LICENSE` file in this repository. A commercial license is available for closed or proprietary use; see `LICENSING.md` at the top level. The bundle includes MathLive 0.111.4 and the KaTeX faces in `fonts/`. Those fonts are MIT; the notice is `fonts/MATHLIVE-LICENSE.txt` (Arno Gourdol). Do not strip that notice if you copy the fonts. A consolidated list of the third-party code bundled with EQtxt is in `THIRD-PARTY-NOTICES.md`, included with this bundle and at the top level of the repository.
