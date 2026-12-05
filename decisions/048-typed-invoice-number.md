# 048 — The invoice number and date are typed, one number on all three documents, and no round off

**Decided:** 2026-12-05, on the owner's written answers to the invoice-module
spec (`Questions.docx`):

> "For starting number I will put number manually right now … series of
> document number handled by me. Note that. In international under invoice,
> all three document have same documents number going, which I provide at the
> time of invoice creation."
>
> "There is no need to round off the all data, but all value and number must
> in 2 digit."

This replaces the whole of section 8 of the spec (financial-year counters, a
Document Number Settings screen, automatic series) **for now**. The owner keeps
the series in their own hands; the console takes the number they type.

## The number

- Typed at the head of the invoice form, before anything else, with the date
  beside it.
- Up to **16 characters**, letters, digits, `-` and `/` — the GST invoice
  number rule (spec 8.5). Anything else is refused with a plain message.
- **One number on all three documents.** `doc_no`, `tax_doc_no` and
  `commercial_doc_no` are all set to it; the old `-TAX` / `-COM` suffixes are
  gone. An older invoice carrying the suffixes is brought into line the first
  time it is edited.
- It must not be one a **live** invoice already has, compared without regard
  to case. Deleting an invoice frees its number again — the plain unique
  constraint is replaced by a partial unique index over live rows, exactly as
  proformas (db/022) and quotations (db/025) already work. This supersedes
  db/029's note that a number is never handed out again: that was true of the
  automatic counter, and the owner's own series is their business.
- **Left empty**, the old automatic `DS-INV-YYYY-NNNN` series still gives one,
  now stepping over any number typed by hand, so the two can never collide.
  Nothing breaks for anyone who leaves the field alone.

## The date

Typed too, and today by default. Left empty it is today, as before.

## Correcting a typo

The number and the date **can be corrected on an edit**. The spec's rule 8.7
("a finalized number can never be edited") was written for numbers the system
hands out; a number typed by hand must be fixable, and every change is written
to the audit log with the row as it was before. Nothing else about the
invoice's identity moves on an edit: not the proforma it is against, the buyer
copied from it, who raised it, or the company block as it stood.

## No round off

`round_off` is no longer read from the form or added to anything: the variable
is 0, the stored tax invoice carries `roundOff` 0, and **no document prints a
round-off row**. Money stands at 2 decimals; weights stay at 3, as a packing
list needs. The column is kept — nothing is ever removed from this database —
so older invoices still read.

The field is gone from the form, from `SHIPMENT_KEYS`, and from the preview
arithmetic in `lib/money.js`, whose grand total is now taxable value + GST.

Applied as **db/030**, written by a generator that read db/016's own
definition of `save_shipment`, checked it against the live function
(md5 48f7cdfd…), and edited it exactly once per change. Checked against the
live database with a rolled-back dry run: a typed number appeared on all three
documents with the typed date, the stored round-off was 0, and the same number
typed again — in lower case — was refused.
