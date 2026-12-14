
## Amended, 2026-12-14 — a shape asks, a shipment answers (db/042)

The owner made "Nepal LC set", put it on Pareli Business House, and came
straight back with two things:

> "date, credit documentery number, vehicle number chnage with every
>  shipment. and didnot showing this option to fill manual entry while
>  making invoice."

> "after selecting this details no need to add in invoice still showing"

Both were right, and the second was the more embarrassing: the invoice FORM
went on asking for a container number, a customs seal, a line seal, a
pre-carriage and a port of receipt that the chosen shape takes off the
documents altogether. A form that asks for what it will not print teaches
the desk to distrust the shape.

So:

1. **A line with a heading and nothing under it is now a question, not a
   rule.** Every invoice drawn in the shape asks for it, under the picker,
   and the answer is kept on the shipment (`shipments.doc_fills`, keyed by
   the heading). Left unanswered, the document still prints the rule db/040
   printed, so nothing already on file reads differently.
2. **A line that carries its own words still prints them every time**, with
   nothing to fill in — a bank's name, a standing declaration.
3. **The form hides what the shape hides.** No marks column, no container
   and no seals on the form; no port-of-receipt block either, and the
   heading reads "Numbers" rather than "Marks & numbers".
4. **Each line in the shape editor shows how it will print.** The owner's
   own shape had STANDARD CHARTERED BANK NEPAL LIMITED typed into the
   heading box, which would have printed the bank's name followed by a rule.
   The two boxes are now "Heading" and "What follows it", and a grey line
   under each shows the result — the kind of mistake that is far better
   caught by looking than by reading a hint.

What is NOT done: the answers are per shipment, so a buyer whose credit
number never changes still types it on each invoice. If that turns out to
chafe, the shape could carry a default — but defaults that go stale on
documents are worse than typing, so this waits for the desk to ask.

## Amended again, 2026-12-14 — the lists are drawn from the page (db/043)

The owner, looking at the panel:

> "there is the limited option of blocks leave off selection. not sure which
>  details need to remove from the invoice. so put the option selection point
>  to remove from the invoice as per selection. we can select any of invoice
>  block like for example : marks and number , batch details, weight etc.."

> "also in 'where it goes' in that have option of all like heading, in
>  shipment, In table, below table and all as per invoice section."

db/040 shipped three switches and three places because three were what one
Nepal buyer needed. That is the wrong way round: a list of what I happened to
think of is a list the desk has to keep coming back and asking about.

So both lists are now read off what the documents actually HAVE, in
`shipment-docs.js`, rather than guessed:

**Twelve blocks**, grouped on screen by where they sit —
*in the line table*: marks, batch, HSN, packing, the per-box weights under
each product name; *in the Shipment block*: pre-carriage and port of receipt,
payment terms; *elsewhere*: consignee, the net and gross weights, the amount
in words, the bank block, the declaration.

**Nine places** for a line of the desk's own — under the company name, with
the numbers, in the Buyer block, in the Consignee block, in the Shipment
block, as a full-width row under the table, with the weights, in the bank
block, and with the declaration.

Three things are deliberately NOT on the list:

* **the goods, the carton count and the signature.** A document without them
  is not an invoice. The panel says so under the checkboxes rather than
  leaving the desk to wonder why they are missing.
* **a line INSIDE the goods table.** The owner asked for "In table". A row
  among the products would have to fit the columns and be counted in the
  totals — that is a product, not a note. "As a row under the table" is the
  honest version, and it sits inside the table's own border.

The guard that keeps this honest is in `tests/document-format.test.jsx`:
every block in `DOC_BLOCKS` must visibly change the documents, every place in
`DOC_PLACES` must visibly put text on the printed page AND in the workbook,
and the two lists must match the database validator's own lists exactly, in
both directions. A name that is offered and does nothing is worse than one
that is missing — it looks saved and is not.

`widthsFor` was the quiet trap: it dropped the first two widths by index. With
four of six columns now droppable, it reads the ids instead, and a test
checks the width count against the column count for every combination.
