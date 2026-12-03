# 3. Chat webpage

**Status: working as a webpage.** This is the only chat version. It uses the same composer as the notepad: inline math, the heartbeat caret, Ctrl+M / Cmd+M, the calculator button, right-click Math, and copy. Sent and received messages are reading copies of that composer, so formulas render as math.

It does not need WebKitGTK or the C program. Open the files in any modern browser, or serve the repository:

```sh
npm run dev -- --port 5173
```

Then open `http://127.0.0.1:5173/versions/3-chat/`.

`./eqtxt --chat` and `./eqtxt-chat` open this page in the default browser when the files sit next to the program. They do not start a second native chat window.

## Blank backend

`backend.js` sets `window.eqtxtSendToModel`. That function has no URL, no API key, and it does not read `~/.codex` or any auth store. Send shows the reply "Not connected. No model backend is configured." in a normal received bubble.

Replace that function to call Codex CLI, a Grok API, an OpenAI API, or another model. The old desktop Codex hookup is in `archive/desktop-chat/` and is not wired up here.

## Harness instruction

The page includes `HARNESS_INSTRUCTION` with every message. It tells the model to write plain LaTeX inside ordinary sentences, using single dollar signs for inline math and double dollar signs for display math. To change it, edit [`src/chat-page/harness-instruction.ts`](../../src/chat-page/harness-instruction.ts) in the repository download and rebuild the bundle from the repository root:

```sh
npm run build:chat
```

The connector receives `{ text, latex, system }`. A connected implementation should send `system` as the system prompt (or first instruction), then send `text` as the user message. The `latex` array contains the formulas from the message.

The editing code is `src/single-chat/composer.ts`, not a copy.

`fonts/` in this folder is a copy of the KaTeX faces, with the same MIT notice as `fonts/MATHLIVE-LICENSE.txt`. The page loads `./fonts/` so this folder does not need `versions/1-renderer` beside it. The faces are the same files as the renderer's copy.
