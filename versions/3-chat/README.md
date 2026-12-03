# 3. Chat webpage

## What it is

A browser chat harness with the same equation composer as the document editor. Sent and received messages render supported LaTeX as math.

## Status

The webpage works with an intentionally blank connector. Send displays “Not connected. No model backend is configured.” until you supply a connector.

## How to use

Open the bundled page in a browser or serve the repository locally.

```sh
npm run dev -- --port 5173
```

Then open `http://127.0.0.1:5173/versions/3-chat/`.

`./eqtxt --chat` and `./eqtxt-chat` open this page in the default browser when the files sit next to the program.

### Model connector

Replace `window.eqtxtSendToModel` in `backend.js` to connect your own model.

The page includes `HARNESS_INSTRUCTION` with every message. It tells the model to write plain LaTeX inside ordinary sentences, using single dollar signs for inline math and double dollar signs for display math. To change it, edit [`src/chat-page/harness-instruction.ts`](../../src/chat-page/harness-instruction.ts) in the repository download and rebuild the bundle from the repository root:

```sh
npm run build:chat
```

The connector receives `{ text, latex, system }`. A connected implementation should send `system` as the system prompt (or first instruction), then send `text` as the user message. The `latex` array contains the formulas from the message.

The editing code is `src/single-chat/composer.ts`, not a copy.

## Limits

The supplied connector makes no model requests and reads no credentials. The archived desktop hookup has no role in this page.

`fonts/` in this folder is a copy of the KaTeX faces, with the same MIT notice as `fonts/MATHLIVE-LICENSE.txt`. The page loads `./fonts/` so this folder does not need `versions/1-renderer` beside it. The faces are the same files as the renderer's copy.
