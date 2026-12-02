# 2. Browser extension

**TO BE BUILT.** This folder is a Manifest V3 skeleton. It does not inject EQtxt into any page. It is not a working extension. Do not list it as ready.

Nothing here has been loaded in Chrome, Firefox, or any other browser.

## Intended shape, not implemented

- `manifest.json` names a content script and a background service worker.
- `src/content.js` would, later, inject `versions/1-renderer` into text fields. Today it does nothing.
- `src/background.js` is an empty worker.
- `icons/` has no packaged icon. A real listing would need PNG icons. They were not drawn.

The renderer it would inject is `versions/1-renderer`. That drop-in exists. The extension that would attach it does not.
