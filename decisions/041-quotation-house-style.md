# 041 — The quotation is drawn in the same house style as the proforma

**Decided:** 2026-12-02, on the owner's instruction: "kindly do all same
necessary change the quotation which we have done in the proforma invoice,
for layout and background colour and all."

## One house style, two documents

The styles the proforma gained in decisions/038–040 are now the **house
style**, carried by the quotation and the proforma alike. The CSS class and
its parts were renamed from `pi-*` to `house-*` so the name tells the truth on
a quotation; `src/lib/word.js` builds both documents from the same kit.

What the quotation gains:

- **The letterhead band** — company on the left, "Sales Quotation" with
  Quotation no. and Date on the right — on the light terracotta
  (`--print-accent-fill`), with the dark rule flush beneath it.
- **The heading row of the price table** in the same colour, its lines in the
  matching darker shade.
- **Label and value** for the number and the date ("Quotation no.  Q/26-27/001"
  on one line, the number in bold), in place of "Quotation No.: …" written out.
- **Quotation to and Terms** as two open columns under small bold grey
  headings — they were already side by side; now they match the proforma's
  Buyer and Consignee.
- **Sentence case** throughout: the title, the column headings and the section
  headings are no longer forced into capitals. "Sales Quotation", not "SALES
  QUOTATION" (decisions/031 is unchanged in wording).
- **Space between sections**, as on the proforma.
- **Column names as the proforma names them**: Sr. no. · Description of
  goods · HSN code · Boxes.

## Left as the owner set it

The price column keeps the three lines they asked for in decisions/028 —
"Price (USD) / (Case/Box) / FOB" — and every figure keeps its US$ or ₹ in
front, so the Amount column needs no "(USD)" of its own. The quotation still
carries no bank details; a quotation does not ask to be paid.

The shipment documents (tax invoice, commercial invoice, packing list) are not
touched: they keep the plain grey heading they had.

## Checked

A sample quotation was opened in Microsoft Word: one page, the band, the
tinted heading row, nothing in capitals. The printed page was drawn in the
browser with the print styles and matches it.
