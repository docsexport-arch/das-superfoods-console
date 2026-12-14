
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
