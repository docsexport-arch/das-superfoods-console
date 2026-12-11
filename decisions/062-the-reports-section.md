# 062 — The Reports section

**Date:** 2026-12-11
**Asked for by:** the owner — "create one more new section of report… there I
will download all type of reports from whole the application… also data I
downloaded from the section wise will be showing there."

## What it is

One section with two halves.

**Build a report.** Tick Quotations, Proforma invoices, Invoices — any of
them, all of them. Choose the dates (all, a month, or a from-to range) and the
kind (both, International, Private label / India). The panel counts the rows
before anything is downloaded. One .xlsx arrives with a sheet for each list
ticked, and a first sheet saying who asked for it, when, over what dates and
which kind, with the row count of every sheet.

**Downloads so far.** Every Excel download made anywhere in the console, newest
first: when, who, what, how many rows, the dates and kind it was narrowed to,
and the file name they got. It can be narrowed to one section, and the list
itself can be taken out as Excel.

## The key is still `analytics`

The section was in the menu as "Analytics — reports (phase 2)". Its key is the
address in the URL and the grant in the database (`has_access('analytics')`,
db/010), so the key is left alone and only the wording changes — the same
decision as "Company details" keeping the key `company` (decisions/046).
Nobody's access changes, and no migration touches `profiles`.

The phase-2 analytics work — shipped weight by brand and country, packing
material, container tracking — still belongs in this section; it will sit
beside these two halves rather than replacing them.

## A report carries every column, a list export carries the screen's

The three icon controls on a list page export what that screen is showing: the
desk chose those columns, so that is what it gets. A report is the record
copy — thirteen columns for a quotation, eighteen for a proforma, eighteen for
an invoice, including the ones no list screen shows (consignee, ports, order
number, net and gross weight, exchange rate, the product names). Leaving a
column out of a record copy is the expensive mistake; a wide sheet is not.

Figures go out as numbers, not as text, so Excel can add them up. Text is
still defanged against formula injection (`defang`, lib/excel.js).

## The kind, and the two places it does not apply

A proforma carries its own kind. A shipment does not — it takes the kind of
the proforma it was raised against, exactly as the invoice list does. An
invoice whose proforma is missing has no kind, so a kind-narrowed report
leaves it out rather than filing it under a guess.

A quotation is neither International nor Private label. Narrowing by kind
therefore changes nothing for quotations, and the page says so in plain words
rather than quietly dropping them.

## The download log (db/034)

A row records what was taken, never the data itself: no buyer, no figure, no
file is stored. The row is the receipt, not the parcel.

- **Written by an RPC**, `public.log_export()`, like every other write in this
  console. The browser holds no insert grant on the table, and the function
  stamps the row with `auth.uid()` — a line cannot be written in someone
  else's name however the request is shaped.
- **Written after the file has been handed over**, and its failure is
  swallowed. A log that cannot be written is not a reason to deny the desk
  its download.
- **No update, no delete policy**, so nobody can edit or remove a line of it,
  an admin included.
- **Read** by anyone holding the Reports grant — the point of the section is
  the desk seeing its own paperwork. Everyone else sees only their own rows,
  so a colleague without the grant can still account for what they took.
- Three hundred newest rows are loaded; the full trail stays in the database.

## What was not done

No "download it again" button. A log line is a record of what was taken on a
day; pressing it a month later would rebuild from data that has since changed
and hand back a different file under the same name. The dates and the kind are
written on the line, so rebuilding it deliberately takes four seconds.
