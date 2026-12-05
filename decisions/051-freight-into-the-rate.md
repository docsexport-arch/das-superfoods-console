# 051 — Freight folded into the rate, pro rata by value

**Decided:** 2026-12-05, on the invoice-module spec
(`Invoice_System_Prompt (v3).md`, section 5). Step 4 of `INVOICE_MODULE_PLAN.md`.
Applied as **db/033**.

## The case

A proforma is sold **FOB** — the freight is the buyer's. At shipment the buyer
asks us to book the vessel instead, and the shipment becomes **CIF or CFR**.
The freight is then *not* shown as a charge of its own: it goes **inside the
product rate**.

```
freight %  = freight ÷ the value of the products chosen to carry it
new rate   = FOB rate × (1 + freight %), to 2 decimals
```

Splitting by **value**, not by boxes or by weight, is what keeps two pack sizes
of one product in the same ratio — the 510 g never comes out cheaper than the
340 g because the freight landed on it differently.

## What carries it

- **Three products or fewer:** all of them.
- **More than three:** the three biggest by value (boxes × rate), because
  customs expects the freight on the main lines, not smeared over a sample
  carton. The desk can tick its own three on the form; its ticks always win.
- **More than three ticked** is refused by the database, not quietly spread.

## Rounding — shown, never corrected

Each new rate is rounded to 2 decimals, so the invoice total can differ from
(P.I. value + freight) by a little — on 4,065 cartons a tenth of a cent a
carton is a few dollars. The form prints that difference in full and offers a
**rate typed by hand** on any line (spec 5.6). **No round-off line is ever
added** — db/030 took round off out of this console and db/033 does not bring
it back.

## What is stored

On the shipment, `freight_in_rate`; on every line, `fobRate` (the rate before
the freight), `freightApplied` and `freightPerBox` — so an invoice can be read,
undone and reported on afterwards (spec 5.8). Because the rate is always worked
out from `fobRate`, saving the same shipment twice cannot add the freight
twice, and switching the toggle off puts the proforma's rates back and leaves
nothing of the freight on the line.

The export invoice's rupee rate follows the **adjusted** rate (spec 5.9):
db/031's per-line conversion runs after this block, so the printed rupee lines
still add up to the taxable value.

## On the form

A toggle under **Freight**, and when it is on, a panel — **screen only, never
printed** — with every product's P.I. rate, freight %, freight per box, new
rate, a box to type a final rate, and the amount; under it the P.I. value, the
freight, what is actually invoiced, what the freight was spread over, and the
rounding difference. Ticking it also moves the incoterm from FOB to **CIF**
(changeable to CFR), which carries into "GRAND TOTAL CIF" and the amount in
words by itself. **CFR** was added to the incoterm lists.

## Checked against

The owner's own worked examples, pinned in `tests/freight-into-rate.test.jsx`
and produced by the **live database** in a rolled-back dry run:

| | P.I. | freight | invoiced |
|---|---|---|---|
| One product | 4,065 × US$ 12.30 = 49,999.50 | 7,113.75 | **US$ 14.05** a carton, **57,113.25** |
| Two pack sizes | 1,000 × 5.10 + 1,000 × 6.00 = 11,100 | 2,000 | **6.02** and **7.08**, **13,100** |
| Four products | 1,000 + 500 + 200 + 100 | 170 | 11.00, 5.50, 2.20 and **1.00 untouched**, 1,970 |

and the first one's export invoice: ₹1,323.51 a carton, ₹53,80,068.15 taxable,
IGST 5% ₹2,69,003.41, grand total ₹56,49,071.56.

Written by a generator that read db/032's own definition of `save_shipment`,
checked it against the live function (md5 5e2bdd2f…) and edited it exactly once
per change; the migration refused to install anything unless the edited text
matched this repo's file to the byte.
