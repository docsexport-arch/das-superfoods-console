# 052 — No shipping bill, no exporter's reference on the invoice

**Decided:** 2026-12-05 by the owner, looking at the invoice form:

> Remove this marked details from all, no need to add this details in the
> invoice.

marking **Shipping bill no.**, **Shipping bill date** and **Exporter's ref /
other references**.

So all three are gone — from the form, from the printed pages, from the Word
file and from the Excel sheets. This supersedes the part of decisions/049 that
put them there, and the part of the spec (section 2) that listed them.

It is also the right way round: the invoice is raised **before** the shipping
bill is filed, so a number given by customs afterwards cannot honestly be
printed on it.

## What stays

- **Pre-carriage by** and **Port of receipt** — not marked, and both are
  ordinary header lines of an export invoice. They still print on all three
  documents.
- The columns `shipments.shipping_bill_no`, `shipping_bill_date` and
  `exporter_ref` (db/031) stay in the database, empty. **Nothing was dropped**:
  this console does not delete data or schema without the owner saying so, and
  no shipment had any of the three filled in when this was decided. The
  function `save_shipment` still reads the three keys; the console simply never
  sends them, so they stay empty.
- `OPEN_ITEMS.md` carries the columns on the list of things to drop one day,
  with the rest of the owner-only, destructive leftovers.

Guarded by tests: the fixture shipment in
`tests/shipment-edit-and-download.test.jsx` still has all three stored, and the
documents are swept for the words and the values; the form is swept for the
three labels.
