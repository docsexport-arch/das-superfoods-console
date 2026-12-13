# 069 — the documents take the buyer's shape

**2026-12-13.** The owner, about an invoice raised for a Nepal buyer:

> In some invoice like we have create for Pareli business house no need to
> mention Batch details, mfg and EXP date. Also with there there is no need to
> mention container number, custom seal, line seal, port of receipt details.
>
> below details to be required to add in the invoice.
> Documentary Credit No. ________________
> Date : _______________
> STANDARD CHARTERED BANK NEPAL LIMITED
> Consignment Note:__________________

And then the real question:

> give me a better idea or concept how to settle this type of changes now and
> for future also, because we have multiple type of changes coming all documents.

## The problem with doing it the obvious way

The obvious way is to write the buyer into the document builder — *if this
invoice is for Pareli, leave the batch column off.* That works once. The next
buyer wants something else, and the one after that wants half of each. Within a
year the builder is a list of names nobody can read, every change risks a
document that has nothing to do with it, and the desk has to ask for code
every time a buyer sends a new requirement.

## What was done instead

Nearly every request of this kind turns out to be one of two things:

1. **Take something off.** A block the documents already draw is not wanted.
2. **Put something on.** A line nobody else needs — a credit reference, a
   consignment note, a bank's name.

So the console learns those two, once, and the *shape* becomes data instead of
code. A buyer carries a **document format** (db/040):

```json
{ "hide":  ["marks", "batch", "receipt"],
  "extra": [ { "label": "Documentary Credit No.", "value": "", "place": "details" } ] }
```

**Blocks to leave off.** Today the list is the Marks & Nos. / Container No.
column, the Batch No. / MFG / Best before column, and the pre-carriage and
port-of-receipt lines — the three the owner named. Adding a fourth is one entry
in `DOC_BLOCKS` and one `hides(fmt, …)` where that block is drawn; the panel,
the database, the Excel widths and the tests all pick it up on their own.

**Lines of your own.** Up to ten, each a label and what it says, in one of
three places: with the numbers at the top right, in the Shipment block, or
under the table with the weights. A line with a label and nothing typed prints
a rule — `Documentary Credit No. ______________` — to fill in by hand. A line
with no label prints the words alone, which is how the bank's name goes on.

The four lines the owner asked for are three of the first kind and one of the
third, and nobody had to touch the document builder to get them.

## Where a format lives

Typed **once against the buyer** in the party master. An invoice **copies it
when it is raised** and keeps that copy, exactly as it keeps the company's bank
block (db/015, db/039). So:

- a new invoice for that buyer is right without anyone remembering;
- an invoice can still be changed for itself alone — a one-off shipment under a
  credit does not force the buyer's standing format to change;
- editing the party master next year does not reshape the paper that was
  already sent. A reprint matches what the buyer has in their file.

## What stays as it was

Everything, for everyone else. Both columns default to `{}`, which reads as
nothing hidden and nothing added, so every party and every invoice already on
file draws exactly as it did on 12 December. The format is honoured on all
three documents and in all three outputs — the printed page, the Word file and
the Excel workbook — because they are all drawn from the one description.

A hidden column takes its heading **and** its cells away together, and the
totals rows are measured from how many columns survived rather than from a
number written down, so a narrowed table can never fall out of step.

## What this does not cover

A change that is neither a block off nor a line on — a new column with figures
in it, a different tax layout, a document that does not exist yet — is still
real work in the builder. That is the right place for the line: this handles
the shape of a document, not the arithmetic inside it.

## The next one

When the desk hits something this cannot do, the first question is whether it
is a *fourth kind of switch* rather than a one-off. The proforma does not take
a format yet; it is the same mechanism when it is wanted.
