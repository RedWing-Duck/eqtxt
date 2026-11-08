# Clipboard interoperability — Stage 3.9

## Supported inspection

`/interop` Paste/Inspect reads only MIME types exposed by the browser during a user action. Permission/API failures offer a keyboard paste target. The DataTransfer path records item types, including images, without loading an image or inferring an equation. There is no access to arbitrary native OS clipboard handles, hidden message-state transport, OCR or remote service.

The recognition pipeline is independent of rendering: input → explicit representation evidence → bounded validation → adapter selection → canonical validation → report. `src/recognition/index.ts` exports `recognize(Source)` and `createRecognitionRegistry()`. Reports include input channel, available MIME types, candidate/detected format, parsing/reconstruction distinction, equation count/layout, warnings, five-dimensional fidelity and external Word status. Recovered content is a preview until the user explicitly activates it. Invalid imports retain the prior valid preview.

Priority: validated native MathBridge custom/event format or safe native HTML carrier; recognized rich mathematical markup (MathML/HTML); explicit supported LaTeX; safe plain text. Invalid claimed-native content fails closed instead of silently downgrading. Plain prose, dollar signs and backslashes are not general equation detection. Ambiguous Markdown can be selected explicitly. Text fallback uses the existing explicit `\(…\)` / `\[…\]` parser; arbitrary prose is not reconstructed mathematically.

The original `/chat` transport and context-menu implementation are unchanged. Copy writes actual clipboard representations through the existing boundary. IDs are regenerated on paste into the composer. Recognition does not use localStorage, shared state or IDs to transfer messages.

## Actual observations

- Headed Firefox ESR + X11: `/chat` copied a mixed message to the real clipboard. `xclip` independently inspected native HTML/plain representations. A separate `/interop` tab recovered ordered editable mathematics; it edited the fraction, changed display mode, copied through the real clipboard and pasted into the original chat as an independent message. Original source stayed unchanged. See `firefox-interop.json` and screenshots.
- LibreOffice 25.2.3.2: a real `.uno:Copy` on the selected native Formula exposed private OpenOffice/LibreOffice objects plus SVG/metafile/PNG/BMP targets. `libreoffice-clipboard-targets.txt` records actual X11 targets. This did not demonstrate browser-readable OMML/MathML, and is not Word evidence.
- Chromium headless browser tests exercise page behavior and browser Clipboard API recognition. They are not counted as proof of X11 transport. The pre-existing headed Chromium startup limitation remains documented; Firefox supplies the genuine transport evidence.
- Mock/error-path tests remain useful regression checks but are not OS interoperability evidence.

## Word: NOT YET VERIFIED

Native Windows Word may expose Office/OLE/private data, HTML, RTF, text or images depending on selection, application and version. The website can use only safe representations exposed as browser MIME. It cannot promise raw OMML access. [Windows standard clipboard formats](https://learn.microsoft.com/en-us/windows/win32/dataxchg/standard-clipboard-formats) and the [Web Clipboard API](https://www.w3.org/TR/clipboard-apis/) describe different interfaces. [Office's MathML documentation](https://learn.microsoft.com/en-us/office/math/mathml) is research evidence, not a local Word clipboard test.

### External Microsoft Word manual protocol

1. Record OS, Word version/build and browser version. Create a genuine editable Word equation with fraction, exponent, radical, summation, integral and matrix; retain a legal local fixture.
2. Upload that DOCX to `/interop`; save recognition, source/provenance and rendered screenshots. Verify declared supported structures, ordering and inline/display separately.
3. Edit the fraction visually, export DOCX, open it in Word and click inside the native equation. Change numerator without replacing an image/text object. Save and reopen. Record actual equation-editing evidence and OOXML package contents.
4. Copy the actual Word equation. Inspect exposed browser clipboard types using Paste/Inspect or trusted Ctrl+V. Record the raw available representations locally after reviewing for private content. Do not manufacture payloads to claim interoperability.
5. If only text/images are exposed, record that limitation. If rich supported source is exposed, inspect recovered canonical objects and editability; compare supported structures without assuming literal LaTeX equality.
6. Test MathBridge → Word clipboard separately from file export. Record rendering and native equation editability independently. A copied screenshot is not an editable equation.

No step above has been performed with Microsoft Word in this environment. LibreOffice results must never be relabeled Word compatibility.

## Reproduce local transport

Start the loopback Vite server, then run `MATHBRIDGE_EVIDENCE_DIR=docs/evidence/stage3-9 npm run test:firefox-interop`. It requires Firefox ESR, X11, xclip and the existing isolated BiDi harness; it overwrites the system clipboard. Existing `test:firefox-chat` and `test:firefox-context-menu` remain unchanged. Evidence contains synthetic test prose only, no private documents.
