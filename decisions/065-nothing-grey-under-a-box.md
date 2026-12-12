# 065 — Nothing grey under a box, or under a heading

**Date:** 2026-12-12
**Asked for by:** the owner, with a screenshot of the proforma form: the grey
line under "Proforma no." circled — "remove this type of sub title from whole
live link" — and the grey line under "Terms & conditions" marked — "make it on
(!) mark as we discussed earlier … kindly change this in whole live link."

## What changed

Decision 056 folded each page's description behind a small round **"!"** beside
its heading. The same mark now does the rest of the console:

| Was | Is |
|---|---|
| a grey sentence under a box ("Typed by hand — it must not repeat") | a small "!" beside the box's label |
| a grey paragraph under a panel heading ("Printed below the amount in words…") | a small "!" beside the heading |
| a heading with a grey tail ("Freight — for a proforma sold FOB and shipped CIF or CFR") | "Freight" and a "!" |
| a grey explanation under a form's title | a "!" beside the title |

**Not one sentence was deleted.** Every word is behind a mark, which opens on
hover, on Tab, or on a click that pins it, and shuts on Escape, a second
click, or a click elsewhere — exactly as 056 set out.

## Three places, one component

- `Field` draws the mark whenever a box is given a `hint`, so no form can
  reintroduce the grey line: there is nowhere left to draw one.
- `PanelHead` is new — a panel's title, its mark, and whatever belongs at the
  right of that row ("Use the party's term", "Use the party's conditions").
- `PageNote` grew a `small` size and a spoken name, so the mark beside a box
  reads "What this box is for" and the one beside a panel "What this is for".
  A screen reader still hears a page's as "What this page is for".

A heading or a box with nothing to explain grows no mark at all.

## Two details worth keeping

The mark sits **inside** the `<label>`, so a click on it would also have put
the cursor in the box beside it. Its click handler calls `preventDefault`,
which stops that; the note opens and the box is left alone. A test holds this.

The label's own text now sits in a span of its own inside the label's row,
beside the mark. Anything reading the form — four test helpers did — looks for
that span, whether or not the box carries a mark.

## What stayed in plain sight

Not everything grey is an explanation. These were left where they are:

- what a card is showing — "Continuing the draft saved by …", "Invoiced 6
  December against PI/25-26/014", the buyer and order line on an invoice;
- warnings at the moment they matter — "This party has no payment term
  saved", "Nothing is saved until Create quotation", "Shown once. Pass it on
  in person or by phone";
- figures and sub-labels — "4032 boxes · 48384 units", "awaiting a shipment",
  the freight arithmetic under the rate table.

The rule: a sentence that teaches goes behind the mark; a sentence that
reports what is on the screen right now stays on the screen.
