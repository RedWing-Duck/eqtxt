# Archived desktop chat

**Status: archived.** This is the Codex CLI window that used to open with `eqtxt --chat`. It is not the running chat. Do not describe it as the current product.

## What it was

A WebKitGTK window (`codex-chat.html` plus `browser-index.ts`) sent each message to the `codex` CLI. `desktop/eqtxt.c` started that process with a fixed argv (`codex exec --sandbox read-only ...`) and wrote the prompt on stdin, never on the command line. `codex.ts` is that argv and the instruction text. The prompt was not stored in `~/.codex` by this code. The CLI itself may still use its own login.

The live `desktop/eqtxt.c` no longer contains that subprocess. `./eqtxt` is still the notepad. `./eqtxt --chat` and `./eqtxt-chat` open `versions/3-chat/index.html` in the default browser (`xdg-open`) when that file is next to the program, and otherwise print where to open it.

## How to revive it as a backend

The webpage calls `window.eqtxtSendToModel` in `versions/3-chat/backend.js`. A revived adapter would:

1. Take `{ text, latex }` from that function.
2. Build a prompt with `codexPrompt` from `codex.ts`.
3. Run the argv from `codexArgv`, with the prompt on stdin, and return `{ connected: true, text: reply }`.

`browser-index.ts` is the old page, written when it lived at `src/ai-chat/index.ts`. Its imports point at that old location. It is a reference, not a file the app loads.
