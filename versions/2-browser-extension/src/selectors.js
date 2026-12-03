// Prefer known composer selectors, then look for a generic editable on matched pages.
const eqtxtInputSelectors = {
  "claude.ai": ".ProseMirror[contenteditable]",
  "chatgpt.com": "#prompt-textarea",
  "gemini.google.com": "rich-textarea [contenteditable]",
  "grok.com": "textarea, .tiptap[contenteditable]",
  "muse.ai": "[role='textbox'][contenteditable]",
  fallback: "textarea, [contenteditable]:not([contenteditable='false'])",
};
