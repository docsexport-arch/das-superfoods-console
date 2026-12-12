# 064 — The payment term travels, and stays editable

**Date:** 2026-12-12
**Asked for by:** the owner — "we have already add terms of payments at the
time of party creation. i would like to see this payment term while creating
the proforma invoice and final invoice. but it is editable… the meaning is
same but add some minor changes on bases of payment time."

## The three steps

| Where | What it holds | Starts from |
|---|---|---|
| Party creation | the standing term — "50% advance with Proforma Invoice confirmation; 50% balance against scanned BL copy." | typed once |
| Proforma | this order's wording — "Pay 50% (31,248.00 $) upfront via T/T, remaining balance in mid-January" | the party's |
| Invoice | this shipment's wording — the dates are known by then | its proforma's |

Each step shows what it inherited and lets the desk reword it. Editing one
never writes back: a proforma does not change the party, an invoice changes
neither.

## On the proforma form

One box, in a panel of its own above Terms & conditions. It is the same box
whether the party came from the list or the proforma was typed by hand — the
hand-typed block lost its separate Payment term field, because two boxes for
one sentence is how a document ends up printing the wrong one.

Beside the heading, **Use the party's term** appears only once the wording has
moved, and the party's standing term is shown underneath in grey, so the desk
can always see what it departed from. A party with no term saved says so, and
points at where to add it.

Choosing a different party loads that party's term, the way the conditions
list already behaved (decisions/036).

## On the invoice form

The same box, between "How the goods reach the port" and the stuffed
quantities, starting from the proforma's wording with **Use the proforma's
term** and "On the proforma: …" underneath.

The three export documents print it under *Payment terms*: the invoice's own
wording when it has one, otherwise the proforma's — so every invoice raised
before today reads exactly as it did yesterday. When neither has one, the line
is left out rather than printed empty.

## In the database (db/036)

`shipments.payment_term`, `not null default ''`, and `save_shipment` reads
`paymentTerm`:

- an **edit** uses `coalesce(p ->> 'paymentTerm', payment_term)` — an older
  browser that does not send the key cannot wipe the wording, while an empty
  string sent deliberately does clear it;
- a **new invoice** uses `coalesce(nullif(p ->> 'paymentTerm',''), v_pi.payment_term, '')`,
  so it falls back to its proforma.

The function was re-created from its own live definition with those three
lines added, and the body is byte-identical to the copy in `db/036` — the file
is the record, not a retyping of it. Nothing was dropped.

The proforma needed no migration: `proformas.payment_term` has existed since
the beginning, and the form simply stopped copying the party's value unseen.

## Why not one term per document line

It was tempting to let each product line carry its own schedule. The owner's
example is one sentence for the whole order, and the three export documents
print one *Payment terms* line each. A term per line would print nowhere.
