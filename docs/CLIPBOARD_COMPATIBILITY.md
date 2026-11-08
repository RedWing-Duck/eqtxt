# Phase 1 clipboard compatibility

Tested locally on Debian 13 / XFCE X11. These results describe the installed browsers and tested paths, not other releases or receiving applications.

| Capability | Chromium 156.0.8078.4 (Playwright headed) | Firefox ESR 140.15.0 (system installation, headed) |
|---|---|---|
| navigator.clipboard.read / write | Available; real reads/writes passed | Available; real reads/writes passed |
| text/html + text/plain | Written and independently read by X11 xclip | Written; text/plain independently read by X11 xclip |
| Custom `web application/vnd.mathbridge.eqtxt+json` | supports() true; actual write/read recovers custom format | supports() false; omitted automatically |
| Independent-page native recovery | Separate browser contexts; source context closed before paste; exact mixed runs recovered | Separate tabs; source tab closed before paste; exact mixed runs recovered through HTML |
| MathLive edit after paste | Real keyboard replacement by 3/4, resulting source `\frac34` | Real keyboard replacement by 3/4, resulting source `\frac34` |
| Permission behavior observed | Normal Playwright clipboard-read/write permission grants; page focused | Trusted BiDi pointer click/user gesture; same-origin clipboard read succeeded without a native prompt |
| HTML-only corpus | Actual clipboard; all four source strings, modes and originalSource metadata retained | Native HTML carrier verified for mixed fraction message; full corpus not separately exercised |
| Plain text / keyboard events | Actual clipboard plain-text paste, copy-event HTML/text, equation-only copy and repeated paste | Keyboard MathLive editing verified; clipboard keyboard fallback was available but not needed for the successful same-origin test |
| Permission denied / API absent | Deliberate API mocks test explanation and state preservation; **not** OS clipboard evidence | No denial test; a read from another application/origin may prompt |

Evidence: `evidence/phase1/real-clipboard.json` includes independently read X11 HTML/plain text, browser version, copy report and paste report. `evidence/phase1/firefox.json` records actual ESR capabilities, API detection, same-origin read behavior, source recovery and editing. Screenshots are fresh visual evidence; source assertions provide the exactness proof.

## Progressive formats

1. A feature-detected Chromium-style custom web MIME carries the exact existing version 1 .eqtxt session schema, constrained to one message in Chat A and no messages in B. This is optional.
2. `text/html` always accompanies a successful structured API write. A `div` with `data-mathbridge-clipboard="1"` contains `data-mathbridge-session` (attribute-escaped native JSON), followed by readable paragraphs/spans with ordinary prose and delimited math. Only MathBridge-aware receivers recover the embedded native data. A browser or application that strips data attributes falls back to safe HTML text extraction and delimiter parsing with partial fidelity.
3. `text/plain` accompanies every structured copy. It uses `\(...\)` / `\[...\]` delimiters and ordered prose. Pasting plain text reconstructs only explicit delimited math; unmatched delimiters and unmarked prose remain text. Original IDs and metadata cannot be inferred. This is never universal rich math interoperability.

Native data and source fidelity may be preserved while visual fidelity remains partial: page width, fonts and layout can differ. The report makes no mathematical equivalence claim.

## Security, user gestures and fallbacks

Copy/Paste buttons invoke the real asynchronous Clipboard API from user actions. Browser permissions, focus and prompts still apply. The app never changes browser security preferences. If blocked or unavailable, it focuses a read-only keyboard fallback field. Ctrl+C uses the real browser copy event with text/html and text/plain. Ctrl+V uses the real paste event and the same validation. Touch browsers can use standard Copy/Paste menus where available; no Android device clipboard test was performed. Layout was tested at 390×844.

Each representation is bounded to 1 MB UTF-8; clipboard messages allow at most 100 blocks and 1000 runs. Native validation checks version, structures, IDs, source format, modes and metadata using the existing model validator. Malformed recognized native payloads are rejected rather than silently replaced by a weaker plain-text representation. Import does not replace history or drafts; it appends only after full validation and regenerates message/block/run IDs.

HTML is parsed into a detached document and never mounted. A small element allowlist rejects unsafe/unsupported tags and event/resource attributes. Safe foreign HTML is reduced to text; styles and incoming DOM are never applied to the live app. Browser sanitization may remove unsafe markup before MathBridge sees it; the tests distinguish safe browser degradation from direct parser rejection. Empty, unsupported-only, multiple-item, malformed, oversized and invalid metadata inputs fail safely. Unknown accompanying MIME types are listed as ignored warnings.

Implementation references: [MDN Clipboard API](https://developer.mozilla.org/en-US/docs/Web/API/Clipboard_API), [ClipboardItem.supports](https://developer.mozilla.org/en-US/docs/Web/API/ClipboardItem/supports_static), [Firefox BiDi connection](https://developer.mozilla.org/en-US/docs/Web/WebDriver/How_to/Create_BiDi_connection). Browser version claims above come from actual local runs.

## Reproduce

Start Vite on 127.0.0.1:5173, then:

```
export PATH=/home/john/.config/nvm/versions/node/v24.22.2/bin:$PATH
PLAYWRIGHT_BROWSERS_PATH=.browsers npm run smoke
```

Clipboard tests deliberately run headed on the existing X11 DISPLAY and use installed xclip. This overwrites the actual system clipboard. Unit and error-path mocks are not counted as proof of clipboard transport. The Chromium real-clipboard test closes the source context before importing in the destination context; there is no app-memory, storage, BroadcastChannel or object-transfer shortcut.

For system ESR, use an isolated project-local profile and a loopback-only BiDi endpoint:

```
firefox --no-remote --profile "$PWD/.firefox-phase1" --remote-debugging-port 9224 about:blank
node tests/firefox-clipboard.mjs
```

Create that profile directory first. The script uses Node's built-in WebSocket and standard BiDi gestures; it does not require geckodriver, modified clipboard prefs or a patched Playwright Firefox. Close that isolated test browser after use. The normal user browser profile is untouched.


## Phase 3 regression note

The approved Phase 1/2 evidence above remains historical. Phase 3 reran Firefox ESR 140.15.0 with actual X11/native recovery and editing successfully. Headed Chromium 156/153 could not open their first page before navigation; its full clipboard regression suite remains inconclusive. Headless tests are not counted as OS transport proof. See [Phase 3 report](../PHASE_3_REPORT.md) and its evidence directory for current results.
