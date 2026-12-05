# 054 — No carton total in the description; the packing column says the pack

**Decided:** 2026-12-05 by the owner, marking up a printed commercial invoice:

> the mentioned one total 2900 cartoon — no need to mention in any document in
> description of goods
>
> in second marked in packing — no need to mention full product name, just
> mention for example — 340g x 12 Jar / 400g x 20 PCS

## The description of goods

`TOTAL ___ Carton` stood above the first product's name (it came from spec 3).
It is gone from all three documents. Read down the column it looked like part
of the first product's name, and the boxes are already counted three times
over: in the **Qty (Box)** column, in the total under it, and on the packing
list as **TOTAL CARTONS**. Those three stay.

A description is now the product and what one box weighs, and nothing else.

## The packing column

The column stands beside the product's name, so it says the **pack**:

```
340g x 12 Jar      1kg x 10 PCS      400g x 20 PCS
```

The party master holds secondary names typed out in full — *"All-Natural
Peanut Butter Crunchy 340g x 12 Jar"* — and the column was printing all of it,
so the product read twice on every line. `packLabel` now drops the product's
own name off the front of its secondary name and keeps the tail; stray double
spaces and a dash between the two are tidied away.

- A secondary name that is **only** the product's name says nothing new, so the
  pack in words is used instead: `340 g × 12`.
- A secondary name that is **not** the product's name is kept whole — a party
  that writes `High protein oats 400gm*20 pcs` against a longer product name
  still prints exactly that.
- **Nothing in the party master is rewritten.** This is how the label is
  printed, so the owner can keep typing names as they always have, and a
  change of mind costs one line of code rather than re-typing the master.

The same label is shown on the proforma's lines and in the product picker,
where it also sits beside the name — so all of them now read the same way.

Checked in the browser with the owner's own three products; pinned in
`tests/product-pack.test.jsx` and `tests/shipment-edit-and-download.test.jsx`.
