# Word math layout investigation

The reported collisions did **not** reproduce in LibreOffice Writer 25.2.3.2.
Microsoft Word was unavailable for a second test. The export changes correct
two differences in equation structure. Their effect on Word line layout is
unverified.

## Reproduction

The input was John's EQtxt-Word-Test-Math.docx, SHA-256
`3757c635cafb76b1308099e6568c2b4681f0d0de3b55f949fb3615bb0536b9a4`.
At fac208e, importing and saving it with docxToMessage and messageToDocx
reproduced that hash, including the original literal quadratic fallback.
For the controlled before/after exports I replaced that paragraph with the
display math run `\frac{-b \pm \sqrt{b^2 - 4ac}}{2a}`.

For an independent comparison I created a blank Writer document through
UNO, copied the prose, and inserted native LibreOffice Math objects anchored
as characters. I used separate paragraphs for the quadratic and matrix.
The relevant StarMath expressions were
`sum from {i=1} to n i = {n (n+1)} over 2` and
`left ( matrix {a # b ## c # d} right )`. Writer saved the result using
the Office Open XML Text filter. I reopened each DOCX through
`libreoffice --headless --convert-to pdf`, inspected the rendered page,
and measured the white space across its full width.

| DOCX | Blank rows after sum | Blank rows after matrix |
| --- | ---: | ---: |
| Original Word test | 9 | 11 |
| Writer-authored comparison | 10 | 7 |
| EQtxt with native quadratic, before grouping changes | 10 | 10 |
| EQtxt with native quadratic, after grouping changes | 10 | 8 |

Rows are grayscale pixels from `pdftoppm -singlefile -r 144 -gray`.
A row counts as blank when every pixel is at least 200 on a 0–255 scale.
For example, the original sum ended at row 363 and the next ink began at
373. The matrix ended at 447 and the next paragraph began at 459, counting
from zero. The revised pairs were 395/406 and 488/497.

## What the XML showed

- Both files put inline math in w:p/m:oMath. EQtxt already requested
  m:limLoc="subSup" while Writer omitted limLoc. Writer rendered stacked
  limits in both PDFs. The original EQtxt m:nary/m:e swallowed the equality
  and fraction. Writer ended that operand after i. EQtxt now also keeps
  the equality and fraction outside the sum, preserving i=1 in m:sub.
- Both files used w:p/m:oMathPara/m:oMath and a two-row m:m. Writer
  enclosed the matrix in m:d. EQtxt used two ordinary text runs, visibly
  leaving short parentheses in the original PDF. EQtxt now uses scalable
  delimiters. Older EQtxt source annotations still require an exact XML
  fingerprint match against the current or prior grouping.
- Writer set m:oMathParaPr/m:jc to left and used the Normal paragraph
  style. EQtxt omitted those properties and centered the display in the
  PDF. Neither document imposed fixed line spacing on these paragraphs.
  Writer's Normal style had no spacing override. There was no evidence
  for changing justification, forcing a line height, or adding padding.

The comparison establishes a layout difference between the reported
Word session and these LibreOffice renders. It does not identify the
cause of the Word collision or establish a Word-specific fix.
