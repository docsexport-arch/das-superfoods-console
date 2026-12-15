# 071 — a document fits one sheet of paper, and nothing moved to do it

2026-12-15

## What happened

The owner sent back a commercial invoice of six products — SF2627EXP70047,
for Pareli Business House — printed across two sheets:

> "The invoice showing in two pages. I would like to suggest, resize the
>  document as in single page or kindly adjust accordingly, so that it look
>  perefect, means you can see the image, the bank details box seperated in
>  two page, looks not good."

Measured rather than guessed: the page stood **1238px against the 1123px**
an A4 sheet gives at 96dpi — **30.5mm too tall**. The bank block ran from
1040 to 1185, straight across the fold at 1123, so the printer cut it in
half. Nothing was wrong with the block; one more product and the signature
would have been cut instead.

Three versions were printed to PDF and sent for the owner to judge:

1. as it was — two pages, bank block severed;
2. **guard rails only** — nothing may be cut, so the whole block moves to
   page 2 intact. Still two pages;
3. **guard rails and tightening** — one page.

The owner chose the third, and added the condition that decides everything
below:

> "documents should be in single page, as mentioned in the ss. also note
>  that, all details placement should not be changed with this amendments."

## What was done

Both. The guard rails are what survive; the tightening is what usually makes
them unnecessary.

**The guard rails.** `break-inside: avoid` on the bank block and signature,
on the boxed bank details, on each party block, and on every row of the line
table; `break-after: avoid` on a block's heading so it never ends a page
alone; `display: table-header-group` on the line table's head so a table
that does run on repeats its column headings. An invoice of forty products
cannot fit one sheet — it now gets clean sheets instead.

**The tightening**, which saves 35mm on a six-product invoice:

| | was | is | saved |
|---|---|---|---|
| white border, top and bottom | 14mm | 9mm | 10mm |
| letterhead band, depth | 14px | 9px | 10px |
| rule under the letterhead | 10/14px | 7/9px | 8px |
| gap above each section | 22px | 13px | 18px |
| line table cell, depth | 5px | 3.5px | 15px |
| bank box, depth | 8px | 6px | 4px |
| type | 12px/1.5 | 11.5px/1.42 | ~40px |

The result is 1070px against 1123px — **one page, with 14mm to spare**,
which is one more product row. Every proforma on file carries between one
and six products, so one page covers all of them with a row in hand.

## "Placement should not be changed"

This is the instruction that shaped the work, and it is why the amendment is
**typography alone — not one line of JavaScript**. Not a block was reordered,
renamed, realigned or moved between columns. Every horizontal value in the
stylesheet is exactly as it was:

* the page's side margins (14mm);
* the letterhead band's 16px sides and the 24px between its two columns;
* the 1fr 1fr columns the parties and the shipment sit in, 40px apart;
* the 6px at the sides of a line-table cell, so no column changes width;
* the bank box's 10px sides and 62% width;
* the numbers block, right-aligned, 14px in from its labels;
* a figure column still reads right, in tabular figures.

`tests/one-page-documents.test.jsx` holds that list and fails if any of them
moves. It also asserts the document MODEL — which blocks exist, in what
order, with what text, in which column — so a future tightening that starts
rearranging things is caught rather than discovered on a bank's desk.

Four older tests pinned the exact numbers this decision changed (the Roboto
stack at 12px, the 22px between sections, the band's 14px depth, the 14mm
border). Their intent is untouched and each now asserts that intent — Roboto
first and never a serif, the sections stand apart, the band is padded, each
document carries its own white border — rather than the millimetre.

## What this does not cover

The Word and Excel downloads have their own page setup and are unchanged.
This is the printed page and the PDF taken from it, for all three documents:
the quotation, the proforma and the shipment's three export documents, which
share one stylesheet and should not drift apart.
