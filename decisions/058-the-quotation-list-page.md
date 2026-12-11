# 058 — Quotations opens on the list, with export, filter and columns over it

**Decided:** 2026-12-11, on the owner's instruction, with a screenshot of
another portal's shipment list: "as marked in ss, kindly add option like that
in the right side corner … 1) export data - as per date or month selection
wise … 2) filter option - for finding quotation on bases of name of party and
details … 3) configure columns … remove all page view and add option of new
quotation on right side of page … when we click quotation then shows the
created quotation data there … add also extra option in form right side to
make it more convenient."

**Not live yet.** Built in the working copy for the owner to look at first, on
their instruction: "i want to edit page view in quotation in the working file
first after final decision will go to main web link."

## The section opens on the work already done

Clicking **Quotations** now shows every quotation raised, newest first. The
creation form is no longer in front of it — it is a screen of its own, opened
by **New quotation** at the right, with a way back that carries the count.

This reverses decisions/032, which opened the section on the empty form. The
reason it changes: a list is what the desk comes back to; a form is what it
goes to once.

## The address

- `#/quotations` — the list.
- `#/quotations/new` — the form.
- `#/quotations/list` still opens the list, so an address written down before
  today still works. Anything unknown opens the list too.

Back and Forward move between the two, as before.

## The three controls, above the table on the right

Each is an icon button with a spoken name and a tooltip, opening a panel under
it. A panel shuts on Escape, on a click anywhere else, or when its work is
done.

- **Export data** — All, By month, or By date. The panel counts what it will
  send ("2 of 3 · November 2026") before anything is downloaded, and the
  button is dead while that count is nought. The file is the same Excel the
  page always produced; only the rows are chosen.
- **Filter** — buyer or quotation number (any part, any case), country from
  the countries actually on file, and a raised-from / raised-to date pair.
  Above the table it says "1 of 3 shown · Clear filter", and a filter that
  hides everything says so rather than looking like an empty console.
- **Configure columns** — eleven columns to tick. **Document** and **Buyer**
  cannot be switched off: a row that names neither is a row nobody can act
  on. The choice is remembered in that browser; "Reset to the usual seven"
  puts it back. The filter is deliberately NOT remembered — a list that opens
  already hiding rows looks empty for no reason anyone can see.

## The rail beside the form

The form now has a column beside it that stays put as the form scrolls:
product lines, boxes, total, IGST when there is any, and the grand total, then
**Create quotation** and **Clear form**, and one line saying nothing is saved
until the button is pressed. The figures are the same ones at the foot of the
form — the rail only puts them, and the way to save, within reach.

## Where the logic lives

`src/lib/table-view.js` holds the columns, the filter and the date ranges as
plain functions over plain rows, so each is proved in `tests/table-view.test.js`
without a browser. The page draws what they return.

## What did not change

No document, no number, no permission and nothing in the database. Editing
still happens on the list screen above the table, deleting still asks first,
and PDF, Word, Edit and Delete still sit on every row.
