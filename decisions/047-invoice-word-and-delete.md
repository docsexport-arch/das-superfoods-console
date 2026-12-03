# 047 — The invoice downloads as a Word file, and can be deleted

**Decided:** 2026-12-03, on the owner's instruction: "add option in invoice to
download invoice in word file and also option of delete it."

## The Word file

Download on an invoice now offers **PDF, Word and Excel**, as the quotation
and the proforma do (decisions/033). The Word file holds all three documents —
**tax invoice, commercial invoice, packing list** — a page each, in that
order, and every part of it can be edited in Word.

It is drawn from `shipmentWordModel()`, which reads the shipment through the
same `shipmentModel()` the printed pages and the Excel workbook read it
through. So the three cannot disagree: a test walks every word and every
figure of the Word file against the printed pages, in order, and fails if one
of them is missing or out of place.

What sits where follows the printed pages exactly:

- each page carries its own number — the tax invoice's, the commercial
  invoice's, the shipment's — with the proforma it was raised against on all
  three;
- the money pages price the lines in the proforma's currency, then the
  charges, then (on the tax invoice) the rate and the rupee figures;
- the **bank details are on the commercial invoice alone** — that is the one a
  buyer pays against;
- the **seals are on the packing list alone**, which carries batches, dates and
  weights and no money at all;
- the shipment block (port, incoterm, container, vehicle, seals) is now one
  description, `transportLines()`, used by the printed pages and the Word file
  both. It used to be written out twice.

The file is named `Invoice-<number>.docx`.

It is set in the **house style** the quotation and the proforma are set in
(decisions/038–041): the terracotta letterhead band, the same heading colours,
sentence case. The printed pages (PDF) are still in the older plain style, so
for now the Word file looks better than the PDF of the same invoice. The one
wording difference is the bank heading, which the house style sets in sentence
case where the printed page still shouts it. **Bringing the three printed
pages into the house style is the obvious next step and has not been done.**

## Delete

Delete sits on the invoice row, beside Download, and is asked for twice —
Delete, then Confirm. Before Confirm the row says what else changes:

> Delete DS-INV-2026-0007 with its tax invoice, commercial invoice and packing
> list? Proforma PI/25-26/014 becomes open again. The invoice number is not
> given out again.

`db/029` does it in one transaction:

- the caller must hold **Invoices**. Clearing `proformas.shipment_id` is the
  exact undoing of what `save_shipment` did with the same access (db/016);
- the row is **retired, not removed** (`deleted_at` / `deleted_by`), and the
  audit row holds the whole record as it was — the three documents included.
  Nothing is ever actually deleted from this database;
- the **proforma goes back to open**, so the shipment can be invoiced afresh
  against it. Nothing else about the proforma changes, and the reopening gets
  its own audit row;
- the **number is not handed out again**: every series comes from
  `doc_counters` and only moves forward, so a deleted invoice leaves a gap.

Until now an invoice could only be removed from the other end — by deleting
the proforma, which took the invoice with it (db/026). A desk that has invoiced
the wrong quantity wants the opposite, and now has it.

Checked against the live database with a rolled-back dry run: the invoice was
retired, the proforma reopened, both audit rows written, and the whole thing
undone. The Word file was built with invented figures and opened in real Word:
three pages, ten tables, no repair prompt.
