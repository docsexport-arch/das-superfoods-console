# 059 — The proforma list gets the quotation list's controls

**Decided:** 2026-12-11, on the owner's instruction: "same changes done in
proforma invoice in first the working link."

**Not live yet.** Built in the working copy for the owner to look at first, as
decisions/058 was.

## One component, two lists

The three controls built for quotations (decisions/058) are now a single
shared piece, `ListTools` in `src/ui.jsx`. Both lists draw it, so neither can
drift into behaving differently, and a fix made once is made for both. A test
counts the uses: two, and no page writes its own.

It knows nothing about quotations or proforma. The page hands it the counts,
the choices and the labels; it hands back what the user picked.

## On the proforma list

- **Export data** — All, By month, or By date, counting before it sends.
- **Filter** — buyer, proforma number or order number (any part, any case);
  **Kind**: International or Private label; and a raised-from / raised-to
  pair. Under the tabs it says "2 of 3 shown · Clear filter".
- **Configure columns** — eleven columns, eight on to start. **Order no.**,
  **Order date** and **Currency** are the three that were never on the screen
  before and can now be switched on. Document and Buyer stay fixed.

The Excel button that used to sit there is gone: the export panel does its job
and chooses dates as well.

## It works on what the tab shows

Open and All still decide the list, and every control works on **what that tab
is showing** — the count, the filter and the export all. Export the open ones
by month and you get the open ones for that month, not every proforma ever
raised.

## The filter's one generalisation

`EMPTY_FILTER` now reads `{ text, choice, from, to }` — "choice" instead of
"country", because the quotation list narrows by country and the proforma list
by kind. One filter shape, one implementation, two labels.

## What did not change

Nothing in the database, no document, no permission. Raising, editing,
deleting (including the invoiced-proforma warning), drafts, and the PDF / Word
/ Excel downloads on each row all behave exactly as before.
