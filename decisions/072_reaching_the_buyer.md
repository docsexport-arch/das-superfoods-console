# 072 — a buyer and a consignee you can reach

2026-12-15

## What was asked

> "Also i would like to amend buyer and consignee details. the contact number,
>  mail id and tax id doesn't mentioned in the document. please add this
>  details also with all documents accordingly."

The party master has held all six — a telephone, an e-mail and a tax
registration for the buyer and for the consignee — since db/021, and the
price list in Excel has shown them. No document ever printed one. The owner
found this out by reading an invoice.

They belong on the paper. A customs officer with a query, a bank checking a
tax number, a carrier who needs the consignee on the telephone: each of them
is holding the document and nothing else.

## A snapshot, not a lookup

They travel the road the buyer's name already travels. **db/044** adds the
six columns to `proformas` and to `shipments`. The party master fills the
proforma when it is saved; the proforma fills the shipment when the invoice
is raised. Nothing is typed, anywhere — these are the party's own details,
kept in one place.

They are frozen, like the company's own block (db/032). A party that changes
its telephone next year does not change the invoice that was sent this year.
A document is a record of what was true when it was issued, not a window
onto a master that keeps moving. Re-saving a proforma takes a fresh copy,
so a corrected telephone reaches it the moment the proforma is touched.

The fourteen proformas already on file took their party's details as part of
the migration — they had none of their own, and an empty column prints
nothing, so nothing was overwritten.

The consignee's details follow the consignee's address by the rule already
in decisions/058: the proforma's own consignee has its own, a buyer named as
its own consignee keeps the buyer's, and a consignee the party master lists
by name alone gets none. **Wrong contact details are worse than none** — a
customs officer who rings the wrong company learns something false.

## One line, and why

A party with nothing on file prints nothing, not a label with a blank after
it: thirteen of twenty-three have a telephone, nine an e-mail, six a tax
number. And what does print goes on **one line** under the address:

```
Tel: +977-1-4567890   ·   Email: info@pareli.com.np   ·   Tax ID: 601234567
```

Three separate lines read more cleanly, and they cost about 98px across the
buyer and the consignee. decisions/071 had just left the sheet 53px — so
three lines each would have put the six-product invoice straight back onto
two pages, four days after the owner asked to be rid of exactly that.

So one line each, and it was measured, not assumed. The real Pareli invoice
— six products, all three details on both parties — came to **1127px against
the 1122.5 an A4 sheet gives**. Four pixels over. Two more came out, both
already-tightened values that decisions/071's own test allows to move:

* the white border, 9mm to **8mm** — still wider than any printer needs;
* a line-table cell, 3.5px to **3px** of depth — half a pixel, eight rows.

**1111px: one page, with 2.9mm to spare**, the bank block whole at 951–1081,
and every one of the six details on the paper. A long tax number wraps in
the narrow column, where the data is long and only there — that wrap is in
the 1111.

## Everywhere, the same words

All four outputs say it identically, from one helper (`contactLines` in
`format.js`): the printed page and its PDF, the Word file, the Excel
workbook, on the proforma and on the shipment's three export documents. The
workbook gets it as a "Contact" row beside each party's address.

`tests/party-contact-details.test.jsx` held the opposite assertion until
today — "no document prints them yet". It now asserts that every document
builder reaches for all six, that nothing on file prints nothing, and that
db/044 freezes them onto the proforma and carries them to the shipment.

## The duplicate that nearly shipped

The migration patches `save_proforma` by text, and the first version
anchored on `if v_id is not null then` — which opens **two** blocks in that
function. The lookup landed in both, the first before `v_party` was even
settled. It was harmless and it was wrong, and it was caught by reading back
what the database actually held rather than trusting the patch. The anchor
now carries the comment that follows it, and db/044 ends by counting the
lookup and refusing to finish if it finds more than one.
