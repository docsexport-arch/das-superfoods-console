# 066 — The documents are set in Roboto

**Date:** 2026-12-12
**Asked for by:** the owner — "in exported pdf use Roboto font only."

Every document the console produces was set in **Georgia**, a serif. It is now
**Roboto**, in both places a document is made:

- the printed page — what the browser turns into a PDF (`#print-portal .doc`
  in `tokens.css`): `12px/1.5 "Roboto", Arial, Helvetica, sans-serif`;
- the Word file (`word.js`, the document's default run style): `Roboto`.

Arial and Helvetica stand behind it, both sans-serif, so a machine without
Roboto still prints something of the same shape. A serif was deliberately
left out of the fallback: the two outputs must not drift apart in character.

Roboto is loaded in `index.html` with the console's other faces, so a browser
has it in hand when the desk prints. A Word file names the face but does not
carry it, so a PC that opens the .docx needs Roboto installed (it is free from
Google Fonts); without it Word substitutes, as it always has with any font.

The console's own screens are untouched — Inter for the text, Fraunces for the
page headings, Space Grotesk for figures. This decision is about what the
buyer receives, not about what the desk looks at.

Checked in the browser against a proforma: the computed face is Roboto and the
webfont is loaded. The Word file's `styles.xml` is asserted to name Roboto by
the proforma and quotation tests.
