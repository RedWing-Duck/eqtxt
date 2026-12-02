# 3. Chat window webpage

**Status: partial.** The page loads, the composer edits inline math, and the calculator button toggles math mode. Sending a message does **not** call a model.

## Blank backend

`backend.js` exports `sendToModel(message)`. The body is intentionally empty of network code:

- no URL
- no API key
- no read of `~/.codex` or any other auth store

It returns `{ connected: false, text: "Not connected. No model backend is configured." }`. The page shows that sentence as the reply.

A later change can implement `sendToModel` against Codex CLI, a Grok API, an OpenAI API, or another backend. This folder does not choose one.

## How to open it

Serve the repository (the page loads the renderer from the sibling folder):

```sh
npm run dev -- --port 5173
```

Open `http://127.0.0.1:5173/versions/3-chat/`. Ctrl+M or the calculator starts a formula. Send shows the not-connected reply.

## Desktop chat, unchanged

`eqtxt --chat` and `./eqtxt-chat` still use `codex-chat.html`, `src/ai-chat/index.ts`, and `src/ai-chat/codex.ts`. That desktop path can ask the Codex CLI through the WebKit bridge. This webpage does not use that path and does not remove it.
