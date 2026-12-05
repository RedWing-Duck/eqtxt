# Clipboard interoperability

EQtxt recognizes clipboard formats exposed by the browser during a user action. The recognition pipeline validates input, selects an adapter, then validates the recovered canonical content. `src/recognition/index.ts` exports `recognize(Source)` and `createRecognitionRegistry()`. Reports describe the input channel, available MIME types, detected format, equation count and layout, warnings, and fidelity.

Recognition prioritizes validated native EQtxt data, then supported mathematical markup or explicit LaTeX, then plain text. Invalid data claiming to be native EQtxt fails validation. When a paste creates editable equations, it assigns fresh IDs to the recovered objects.

## Microsoft Word verification

Microsoft Word clipboard interoperability remains unverified. Native Word may expose Office/OLE data, HTML, RTF, text, or images, depending on the version and platform. Only types exposed through browser clipboard APIs are available to the website. [Windows standard clipboard formats](https://learn.microsoft.com/en-us/windows/win32/dataxchg/standard-clipboard-formats) and the [Web Clipboard API](https://www.w3.org/TR/clipboard-apis/) describe the two interfaces.

1. Record the OS, Word build, and browser version. Create a Word document with editable fractions, exponents, radicals, summations, integrals, and matrices.
2. Open the DOCX in the document editor. Review equation structure, ordering, and inline or display mode. Edit a fraction and save it back to DOCX. Open the saved file in Word and check whether its equations are editable.
3. Test Word-to-EQtxt and EQtxt-to-Word clipboard transfer separately from file import and export. Record the browser-exposed formats and check editability and appearance independently.
