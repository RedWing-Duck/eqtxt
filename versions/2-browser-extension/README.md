# 2. Browser extension

## What it is

An inline EQtxt composer for supported page inputs in Chromium. It inserts the draft into the site's existing input field.

## Status

The unpacked build works on a local test page in Chromium. Live verification is pending on all five matched AI sites: claude.ai, chatgpt.com, gemini.google.com, grok.com and muse.ai.

## How to use

Run `npm run build:extension` from the repository root. Open `chrome://extensions`, enable Developer mode and load `versions/2-browser-extension/dist/` as an unpacked extension.

Focus a contenteditable field or textarea and click **fx**. Write prose and use Ctrl+M to enter math. **Insert draft** inserts plain text with inline `$latex$` at the original selection. Escape closes the editor without changing the field.

Run `npm run smoke -- tests/extension.spec.ts` to rebuild the extension and repeat the local check.

## Limits

The extension inserts plain text with LaTeX delimiters. Sending the message and rendering its equations depend on the host page.
