# 060 — The invoice list gets the same three controls

**Decided:** 2026-12-11, on the owner's instruction: "as same as proforma
invoice, do changes in invoice part on working link first."

**Not live yet.** Built in the working copy for the owner to look at first.

## The third list

`ListTools` (decisions/058, 059) now sits over all three lists — quotations,
proforma, invoice. A test counts its uses: three, and no page writes its own.
The lone Excel button that used to sit above the invoice table is gone; the
export panel does its work and chooses dates and kind as well.

## On the invoice list

- **Export data** — All, By month, or By date, crossed with Both kinds,
  International, or Private label / India, counting before it sends.
- **Filter** — buyer, **invoice number, proforma number or container number**
  (any part, any case), kind, and a raised-from / raised-to pair. Above the
  table: "1 of 2 shown · Clear filter".
- **Configure columns** — thirteen columns, eight on to start.

## Thirteen columns, and the one that was split

The old table showed "Boxes / units" in one column. **Boxes** and **Units**
are now separate, so either can be switched off on its own. Net / gross kg
stays as one column: the two are read together.

Five columns that were never on the screen can now be switched on: **Container**,
**Invoice total (INR)**, **IGST (INR)**, **Commercial value** (in the
commercial invoice's own currency) and **Exchange rate**. Invoice and Buyer
are fixed.

With many columns on, the table scrolls sideways inside its card rather than
squeezing the figures.

## An invoice has no kind of its own

Nothing on a shipment row says international or private label — the kind is
decided on the proforma it was raised against, and the invoice inherits
everything else from there too. So `kindOf` reads the proforma: if it cannot
be found, the invoice has no kind, and a filter or an export narrowed to one
kind leaves it out. A row whose proforma is missing is already broken in ways
the page says plainly elsewhere.

## Each list remembers its own columns

Three names in the browser's store: `quotations`, `proforma`, `invoices`.
Ticking a column on one list never moves a column on another. A test holds
the three names.

## What did not change

No document, no number, no permission, nothing in the database. Picking an
open proforma, raising, editing, deleting (with its "the proforma becomes open
again" warning), View set, and the PDF / Word / Excel downloads on each row
all behave exactly as before.
