# 2. Browser extension

Run `npm run build:extension` from the repository root, then open
`chrome://extensions`, enable Developer mode, and load
`versions/2-browser-extension/dist/` as an unpacked extension.

Focus a contenteditable field or textarea and click **fx** to open the EQtxt
editor. Write prose and use Ctrl+M to enter math. **Insert draft** inserts plain
text with inline `$latex$` at the original selection. Escape closes the editor
without changing the field.

The local test page is verified in headless Chromium. The five AI sites
(claude.ai, chatgpt.com, gemini.google.com, grok.com, and muse.ai) are matched but
NOT yet verified live.

Run `npm run smoke -- tests/extension.spec.ts` to rebuild the extension and
repeat the local check.
