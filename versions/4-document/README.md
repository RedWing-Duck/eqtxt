# 4. Document manager

**Status: working** as the Linux notepad already in this repository. This folder does not move those sources. The package script still reads `desktop/eqtxt.c`, `notepad.html`, and `desktop/eqtxt-chat` from their current paths. `desktop/eqtxt-chat` only forwards to `eqtxt --chat`, which opens the browser chat page.

## What it is

One local document. Prose and inline formulas share a line. Math mode is the heartbeat caret and the right-click **Math** item. There is no calculator button in the document. Ctrl+M / Cmd+M toggles math. Escape leaves a formula.

Open and Save talk to Word `.docx` through the desktop bridge. That path is the existing `src/notepad/office.ts` code. This README does not add a new claim about Microsoft Word compatibility. The older interoperability notes still say Word is not yet verified.

## Run in the browser

```sh
npm run dev -- --port 5173
```

Open `http://127.0.0.1:5173/notepad.html`.

## Linux window

From the repository root:

```sh
npm run package:eqtxt
```

That writes `dist-eqtxt/eqtxt-linux-x86_64.tar.gz`. The archive contains `eqtxt`, `eqtxt-chat`, the notepad UI, and a copy of the chat webpage. It needs WebKitGTK 4.1 and GTK 3, as `scripts/package-eqtxt.mjs` records in `RUN.txt`.

```sh
cd eqtxt-linux-x86_64
./eqtxt
./eqtxt --chat
```

`./eqtxt` is the document. `./eqtxt --chat` opens the chat webpage in the browser. The old Codex window is in `archive/desktop-chat`.

## Files that implement it

| Piece | Path |
|---|---|
| GTK window | `desktop/eqtxt.c` |
| Chat launcher | `desktop/eqtxt-chat` |
| Package script | `scripts/package-eqtxt.mjs` |
| Document page | `notepad.html` |
| Page script | `src/notepad/index.ts` |
| Editor | `src/single-chat/composer.ts` |
