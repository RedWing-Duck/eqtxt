// MathLive uses the page's custom-element registry. Share only the public font
// URL with the renderer, which runs in the page world without extension APIs.
document.documentElement.dataset.eqtxtExtensionFonts = chrome.runtime.getURL("fonts/");
