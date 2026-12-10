# 055 — "Parties" reads "Party creation" in the menu

**Decided:** 2026-12-10, on the owner's instruction: "kindly change the name
Party with 'party creation' in overview section" — then, when asked where:
"in this not in overview. in the manubar".

## What changed

One word in the menu column. The section that was called **Parties** now
reads **Party creation**, which is what the page actually opens on: the form
that creates a party. The second view behind it is still "View or Edit party",
reached by the button at the top right.

The page's own heading follows the menu, so the create view is titled
**Party creation** too. The list view's heading is unchanged.

Sentences elsewhere in the console that send you to that menu item now name it
correctly:

- the draft list — "Anyone with access to Party creation can continue one"
- the proforma, when no party exists — "create one under Party creation first"
- manual entry — "Nothing is added to Party creation."
- the terms hint — "(Party creation → View or Edit party → Edit)"
- the packing-weight warning — "Fill the weights under Party creation"
- the Users page note — "a person who needs Proforma also needs Party creation"

## What did not change

- **The key is still `parties`.** It is the web address (`#/parties`) and the
  permission the database checks, not the wording — so no migration was
  needed, and every account that could open the section still can
  (decisions/046 made the same point about Company details).
- **The overview is untouched.** The figure on the home page still reads
  "Parties on file" — the owner's second message said the change was for the
  menu, not the overview.
- Nothing in the database, no document, and no permission wording moved.

The tick-box list on the Users page is drawn from the same single list of
sections, so it renamed itself with the menu — one list drives the column, the
tick-boxes and the Users table, and they cannot drift apart.
