# 067 — Other charges on a proforma

**Date:** 2026-12-12
**Asked for by:** the owner, with a screenshot of the proforma's product
table: "In proforma invoice add new cell below product details fill.
Transportation charges - Manual feel value … AND THIS transportation charges
cell is also editable / for example - i can add lab report charges …
document charges and all."

## What it is

Under the product lines, a panel of its own: **Other charges**. Each row is a
name the desk types and an amount. "Add a charge" makes another; the bin
removes one. Nothing is fixed to transport — the name is a box, so lab report
charges, document charges, inspection, fumigation, insurance all fit. The
seven the desk is likeliest to need are offered as suggestions in the box, and
none of them is forced.

They print on the proforma on a line each, **between the goods' total and the
grand total**, and the Excel download says the same in the same order. The
amount in words follows the grand total, so it counts them too.

## Where the money lands

- The goods' figures — `total_value`, `taxable_value`, the box and unit counts
  — are **unchanged**. The invoice raised later works from the product lines,
  and a charge is not a line of goods.
- `grand_total` grows by the charges. On a private-label proforma they are
  added **after** the tax: a charge typed here is not taxed.

That last point is a decision, not an oversight. The console does not know
whether a given charge is part of a composite supply, and guessing would put
a wrong tax figure in front of a buyer. If the desk needs a charge taxed, it
is said in the price of the goods — and if that turns out to be the common
case, this is the place to change it.

## What cannot happen

- **An amount with no name.** The form says so in orange and the database
  refuses the save: a figure must never reach a buyer without a word saying
  what it is for.
- **A stray empty row.** A row with neither name nor amount is dropped on the
  way out, in the browser and again in `save_proforma`, so a half-typed row
  left behind costs nothing.
- **A runaway list.** Twelve charges at most, each name up to 60 characters.
- **A different past.** A proforma raised before today carries an empty list
  and the grand total it has always had.

## In the database (db/037)

`proformas.charges jsonb not null default '[]'` and `charges_total
numeric(14,2) not null default 0`. `save_proforma` was re-created from its own
live definition with the charges read, validated, summed and added to the
grand total in both branches — raising and editing — so the arithmetic exists
once. The function body in the database is byte-identical to the copy in
`db/037_proforma_other_charges.sql`.

## Not done here

The invoice does not inherit these charges. It has its own "Other adjustment"
with a reason, which is the same idea at the shipping stage; joining the two
is a separate decision and was not asked for.
