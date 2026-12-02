# 1. Renderer

**Status: working drop-in.** The formula editor on this page is the same editor the desktop notepad and the desktop chat use. It is not a second implementation.

## What you get

A contenteditable div that can hold prose and inline MathLive formulas.

- Right-click **Math**, or **Ctrl+M** / **Cmd+M**, turns math mode on at the caret.
- The caret becomes the heartbeat M. Escape, or toggling again, returns to prose.
- Backspace at a formula boundary and the empty-formula sweep are the current desktop behavior.
- This variant does **not** draw the circular calculator. That button is only on the chat page (`versions/3-chat`).

## Drop in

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

The bundled stylesheet does not set `html` or `body` height, margin, or overflow. Those rules apply only on the notepad and chat pages, which mark their own shell. A host page's `html` and `body` styles stay as that page set them.

## Where the code lives

| Piece | Path |
|---|---|
| Drop-in function | `src/renderer/index.ts` |
| Editing behavior | `src/single-chat/composer.ts` |
| MathLive layout fixes | `src/editor/index.ts` |
| Styles | `src/single-chat/style.css`, `src/notepad/style.css` |

The notepad and the desktop chat import that composer directly. They do not load this bundle. Rebuild the bundle from the repository root:

```sh
npm run build:renderer
```

## License

This repository has no top-level `LICENSE` file. The bundle includes MathLive 0.111.4 and the KaTeX faces in `fonts/`. Those fonts are MIT; the notice is `fonts/MATHLIVE-LICENSE.txt` (Arno Gourdol). Do not strip that notice if you copy the fonts.
