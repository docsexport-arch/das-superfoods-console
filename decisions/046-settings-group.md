# 046 — A Settings heading in the column, with Company details under it

**Decided:** 2026-12-03, on the owner's instruction: "add section of setting,
and set company as a beta [sub] part under setting, and change name 'company'
with 'Company details'"; then: "kindly also add users under setting."

## What it is

Settings is a **heading in the menu, not a section**. There is no Settings
page, no Settings key, and no Settings permission. It is a fold in the column
that gathers the pages which configure the console rather than record work:
**Company details** and **Users** (the owner asked for Users on 2026-12-03,
shortly after the heading itself).

Each page keeps its key — `company`, `users`. The key is the web address
(`#/company`) and the permission the database checks, not the wording — so
nothing in the database changed, no migration was needed, and an account that
could open Company can still open it, under its new name.

## How it behaves

- It sits at the foot of the column, below the pages that record work, with a
  rule above it.
- The arrow opens and shuts it. It opens **by itself** whenever one of its own
  pages is in view, so the page you are on is never hidden behind a fold.
- An account with no page under Settings sees no heading at all.

## Renamed

"Company" now reads **Company details** in the column, as the owner asked.
The page's own heading was already "Company".

Checked in the browser against a stand-in account: the column reads Overview,
Parties, Quotations, Proforma invoice, Invoice, Analytics, then a Settings
heading that opens to Company details and Users.
