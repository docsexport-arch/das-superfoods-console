# 049 — The export documents: their own fields, their own wording, and the rupee figures line by line

**Decided:** 2026-12-05, on the invoice-module spec (`Invoice_System_Prompt (v3).md`,
sections 1–3) and the owner's written answers to it (`Questions.docx`).
Step 2 of the plan in `INVOICE_MODULE_PLAN.md`.

The three international documents are now the ones the spec describes, and
**one description draws all four outputs** — the printed page (the browser's
"Save as PDF"), the Word file, and the two Excel sheet builders. Nothing is
worked out twice, so nothing can disagree.

## The three documents

| | Commercial Invoice | Export Invoice | Packing List |
|---|---|---|---|
| Title | Commercial Invoice | **Export Invoice**, under it *Supply Meant for Export with Payment of Integrated Tax (IGST)* | Packing List |
| The label over our own block | Exporter | **Manufacturer/Exporter** | Exporter |
| Number | the one typed invoice number (db/030) | the same | the same |
| Parties | Buyer and Consignee | Buyer and Consignee (**TO THE ORDER** by default) | Buyer and Consignee |
| Prices | per carton, in the proforma's currency, prefixed **US$** or **₹** | per carton **in rupees**, from the figures stored on each line | — |
| Bottom line | **GRAND TOTAL** *with the incoterm* (e.g. GRAND TOTAL CIF) | Total Amount → charges → Taxable value → **IGST %** → GRAND TOTAL (₹) | boxes, Nos, net, gross |
| Under the table | net and gross weight | net and gross weight | TOTAL CARTONS, net, gross |
| Amount in words | prefixed by the incoterm | Indian format (lakh/crore) | — |
| Bank details, declaration, signature | yes | yes | yes, and "Please seal & sign and return to us by Email/Fax." |

This supersedes two lines of decisions/016: the export (tax) invoice **does**
name the buyer — it is who is billed, and the spec lists Buyer as a header
field of all three documents; keeping the buyer off the shipping bill is what
the **consignee** "TO THE ORDER" is for. And the bank details are on all three
(spec rule 1.5), not the commercial invoice alone.

## The line table

One table shape for all three, as the owner's own invoice has it:

- **Marks & Nos. / Container No.** — container, custom seal, vehicle, line
  seal, one to a line, in the first row's cell.
- **Batch No. / MFG / Best before** — the batch, then its two dates.
- **HSN Code** — replacing the old "No. & kind of pkgs".
- **Description of Goods** — "TOTAL ___ Carton" above the first item, the
  product name, then `NET Wt. X Kgs, Gr wt Y Kgs` **per box**.
- **Packing** — "500 g × 12", from the party's product.
- **Qty (Box)**, then either **Rate / Per Carton** and **Amount**, or (packing
  list) **Qty (Nos)**, **Net Wt. (Kgs)**, **Gross Wt. (Kgs)**.

Nine columns on A4: the printed line table is set at 11px with tighter cells,
and the Word file sets those pages at 8.5pt with the lines a little closer
(264 twips), so every document is one sheet. Checked by measuring the printed
pages in the browser and by opening the Word file in Word itself: three
documents, three pages, each signature on its own page.

## The fields the export documents carry of their own (db/031)

> **Superseded in part on 2026-12-05 by decisions/052:** the shipping bill
> number and date and the exporter's reference are printed on nothing and are
> no longer asked for. Pre-carriage and port of receipt stand as below.

Typed on the invoice form, none of them changing a figure:

- **Shipping bill no. and date** — printed on the export invoice alone.
- **Pre-carriage by** — "Road" unless it is changed.
- **Port of receipt** — the customs port the container is taken at.
- **Exporter's ref / other references**.

"Final destination" is printed on none of them (spec 2). The shipment block
now reads: pre-carriage, port of receipt, port of loading, port of discharge,
terms of delivery, payment terms.

**IGST stands at 5%** on a new invoice, and can be changed on the form.

## The rupee figures, line by line

The export invoice prints a rupee rate per carton. It is now worked out **once,
by the database**, and stored on the line (db/031):

```
inrRate   = round(rate × exchange rate, 2)      -- the figure printed
inrAmount = round(boxes × inrRate, 2)           -- the line as printed
```

and the taxable value is the **sum of those amounts** plus the charges beside
them at the rate — not the document total at the rate, as before. The two
differ by a paisa or two; this way the printed lines always add up to the
figure under them. `lib/money.js` mirrors it for the form's preview, and a
shipment invoiced before db/031 carries no such figures, so a document works
them out the same way.

Checked against the live database with a rolled-back dry run, and against the
spec's own worked example (4,065 cartons at US$ 14.05, rate 94.20): the
commercial invoice gives **US$ 57,113.25**, the export invoice **₹1,323.51** a
carton, **₹53,80,068.15**, IGST 5% **₹2,69,003.41**, grand total
**₹56,49,071.56**, and the packing list 48,780 Nos, **24,390.000** and
**27,987.525** kg — the spec's figures to the paisa.

Applied as **db/031**, written by a generator that read db/030's own
definition of `save_shipment`, checked it against the live function
(md5 d3e14c2b…) and edited it exactly once per change.
