# 070 — document shapes have names

**2026-12-14.** The owner, on seeing the per-buyer panel of decisions/069:

> gvie me other best easyy and handling option
>
> gate the idea of other platform like any software working like this

So: look at how established software solves this, and take the answer.

## What the others do

Every book that has faced this has landed in the same place. **Xero** has
*branding themes* — made once under Invoice Settings, and a contact carries
one as its default, so an invoice raised for that contact comes out in it.
**Zoho Books** and **QuickBooks** have named templates (*custom form styles*
in QuickBooks) picked on the document itself. **NetSuite** has *custom
transaction forms*. **SAP** reaches the same end through output determination
and form variants.

The shared idea, in every one of them:

> The shape is made **once**, given a **name**, and after that it is only ever
> **chosen from a list**. It is never typed twice.

Not one of them asks the user to set the shape up again for each customer.
That is exactly what decisions/069 was asking of this desk, and exactly why
it would not have held: twenty Nepal buyers under letters of credit would have
meant twenty setups and twenty corrections when the bank changed its wording.

## What was built (db/041)

`public.document_formats` — one row is a named shape:

| Name | Leaves off | Adds |
|---|---|---|
| Nepal L/C set | Marks & Nos. · Batch · Pre-carriage | Documentary Credit No. · Date · STANDARD CHARTERED BANK NEPAL LIMITED · Consignment Note |
| Dubai set | Batch | — |

- **Made in one place.** A "Document shapes" list on *View or edit parties*.
  New shape, Change, Put away. The panel from decisions/069 lives here now and
  nowhere else — it is the shape *editor*, not something the desk meets while
  creating a buyer.
- **Picked everywhere else.** One dropdown on the party, one on the invoice,
  each with a plain line beside it saying what that shape does — so nobody has
  to open a shape to remember what it is. "The usual documents" is the first
  entry and the default.
- **An invoice gets its own copy.** `shipments.doc_format` keeps the shape as
  it stood the day the invoice was raised, beside the frozen company block
  (db/015, db/039). Changing a shape next year changes the invoices raised
  after it and **nothing else**. A reprint matches the paper the buyer holds.
  `doc_format_id` and `doc_format_name` only record which shape it came from.
- **Putting one away breaks nothing.** The row is marked away, never deleted.
  A party that pointed at it falls back to the usual documents; every invoice
  already raised keeps its copy and prints unchanged.
- **Only the party master may write one.** `save_doc_format` holds the
  `parties` grant; the table has a read policy and no insert, update or delete
  policy at all, so a browser cannot write to it however the request is shaped
  (Bible §4). Anyone who raises paperwork can *read* the list, because the
  invoice form offers it.
- **Two live shapes cannot share a name**, in any capitalisation — the desk
  picks by name, and two "Nepal set"s would be a trap.

## What this replaced

`parties.doc_format` (db/040) is no longer read. All 23 parties still held
`{}` — nobody had typed into it, because db/040 never reached the live link —
so nothing was lost. The column is listed in OPEN_ITEMS to be dropped on the
owner's word, like every other leftover.

Everything underneath is unchanged: db/040's `_doc_format` still cleans a
shape, the three switches and three places are the same, and the document
builder still names no buyer. Only *where the shape comes from* moved.

## The rule going forward

A new kind of change is a **fourth switch** in `DOC_BLOCKS`, not a new column
on a table and not a buyer's name in the builder. Shapes are configuration the
desk owns; code is only needed when a document needs to *compute* something
new.
