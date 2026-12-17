# 073 — the export master workbook is the authority

2026-12-17

## What was asked

> "I just want to integrate the party creation part with this attached excel
>  sheet and data, I have created master file of product we have export … See
>  our all working line remain same, means which data required for document
>  cretaion and and their selection part and all, only the some details will be
>  chnage as per master file."

> "In this, just understand, i have a party, purchase goods from us, not sure
>  from which name they have purchase. As i mentioned earlier fro cross channel
>  Imports, thay have also raise PO from South East Asia Retail INC and
>  Richking counsumer. So i have take section as buyer, consignee and notify
>  party, from this any party i can take as a buyer and consignne in the
>  documents."

> "Second Customer And Consignee/Shipping is same no need to add seperately."

> "all details feel in working console with Sentence case, or as per legel word
>  formate like first word is capital then small case and all"

## The trouble with two masters

The desk keeps one workbook of every item it exports: who buys it, the code it
answers to in SAP, the pack it travels in, the shelf life it carries, and where
it sits in the range. The console held a subset of that — enough to raise a
document and no more. So the master was kept twice, and when the two disagreed
there was no answer to which was right.

This settles it. **The workbook is the authority for what a party is and what
it buys.** The console holds the same fields, the workbook's own values are in
them, and the customer code is the join between the two from now on.

**db/046** adds the fields: `party_code` and the notify party on a party;
`sap_item_code`, `sap_item_name`, `box_size`, `packing_type`, `jar_material`,
`jar_type`, `segment`, `category` and `sub_category` on a product line. Every
one defaults to blank, so no party already on file changed when it was applied,
and each is guarded in `save_party` with `case when p ? 'field'`, so an older
copy of the console cannot wipe a value it does not know about.

## Three names, not four

db/046 read the workbook's **Second Customer** column as a fourth name a party
might order under. It is not. The owner says plainly that it *is* the
consignee, and the workbook bears that out: in every row where it is filled, it
equals the consignee. **db/047** renames `second_party_code` to
`consignee_code` and drops `second_party_name`. The rename was safe because no
party had ever carried a value in either — the migration proves that before it
touches anything, and refuses if it is not so.

So a party has three names: **buyer**, **consignee**, **notify party**. Any of
them may be the buyer or the consignee on a document, because the desk does not
know in advance which name the purchase order will arrive under. Crosschannel's
orders come as South East Asia Retail; its goods are notified to Richking; the
same goods, the same party, three names on the paper.

The notify party was the only one of the three the console kept and never
offered. `partyNames()` now returns it alongside the rest, with its own
address, so a document raised in that name prints that name's address.

## Names as a document should print them

The workbook shouts: MONTEAGLE INTERNATIONAL (UK) LTD. An invoice should not.
`properCase` and `properAddress` in `lib/format.js` write a name the way a
document should print it, and the rule is narrower than it looks:

- **Only a shouted word is touched.** A word already carrying a lower-case
  letter is handed back exactly as it was typed, because somebody chose that
  spelling. MIJA Foods, LLC stays MIJA, not Mija.
- **A form of company keeps its own spelling** — Pvt. Ltd., FZCO, WLL, Inc.,
  GmbH, Pty — and so does an initialism: at most three letters with no vowel in
  them is a set of initials, not a word, which is why DRD stays DRD while SPAR
  becomes Spar. A run of stops, C.T.S., keeps its capitals too.
- **A code or a pack size is never bent.** SFPI2627EXP048 has two runs of
  letters, so it is left whole; VAT20231239's letters touch a digit, so they are
  left; 227g, 1A and 19-C are left. MUMBAI-400705 becomes Mumbai-400705,
  because those letters touch a hyphen and not a digit.
- **Sentence case opens the value**, but only where the first word is a word:
  "10th Avenue" opens with a number, and raising the first *letter* there would
  write "10Th".

The helper exists so one rule governs every place a master value lands.

## What the first import did, and did not do

The import matched all 22 workbook customers to parties already on file by
name, wrote their codes, filled 89 product lines and added 31 more. It was
written to a rule: **nothing is deleted.** A line already on file is updated
and keeps its id and its rate; a line only the workbook knows is added at rate
0 for the desk to price. This is why it ran as SQL rather than through
`save_party`, which deletes any line absent from its payload — the whole point
was that no line could go missing.

The proof is arithmetic: the sum of every rate and every MRP, and the count of
priced lines, were identical before and after. Not one price moved.

Two things it deliberately left alone. Pareli's twelve Pintola lines could not
be paired with the workbook's twenty-eight, because the workbook names Creamy
and Crunchy separately and the older lines do not say which they are. Guessing
would have put a rupee rate against the wrong jar, so the old twelve keep their
rates and the new twenty-eight sit beside them until the owner prices them. And
the duplicate `Mashkuur General Trading Co.` is untouched: removing a duplicate
is a deletion, and deletions are the owner's to approve.

## What the workbook should fix

Three values came through as written and are wrong at the source, so they are
to be corrected in the workbook and imported again, not patched here:

- **JVC Global Trading** has its country as *Balize* while its address is Dubai.
- **Monteagle International (UK) Ltd** has its country as *South Africa*. That
  is where the goods go, not where the buyer is; the column means destination.
- **Pareli**'s address opens *Meropolitan-9*.

One name changed substantively rather than cosmetically: the party the console
held as **DRD TRADING WLL** is **DRD Trading FZCO** in the workbook — a
different legal form, not a different spelling. The workbook won, because the
workbook is the authority. The old name stays on that party's pick-list so a
document can still be raised in it.
