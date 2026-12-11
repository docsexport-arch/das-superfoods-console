# 061 — The band of proforma waiting to be invoiced

**Date:** 2026-12-11
**Decided by:** the owner, from four drawn concepts; concept B with a "Show all" button

## What was there before

The Invoice page opened with a card headed "Pick the proforma this shipment is
against", listing every open proforma full width, one under the other, above
the invoices already raised. With two or three open it read well. With a
dozen it would have pushed the invoice list off the bottom of the screen, and
nothing told the desk how long any of them had been sitting there.

## What it is now

A band across the top of the page, in one of three states. The state is
remembered in the browser under `das-superfoods-erp/view/invoice-waiting`:

- **tiles** (the default) — one tile for each waiting proforma, at most three.
  A fourth tile counts the rest: "+9 more waiting · Show all 12".
- **list** — every one of them as a compact table, with its own search box for
  the buyer or the proforma number. It scrolls inside itself, so the invoices
  below are never pushed away. "Show fewer" returns to tiles.
- **hidden** — the header line alone: "Waiting to be invoiced 12 · Show 12".

With nothing waiting there is no band at all — not a heading, not an empty
box. The page is then simply the invoices raised, and the empty table says
"A shipment is invoiced against a proforma, so raise one under Proforma
first" instead of pointing at a band that is not there.

## The order

A draft first — someone has already started that one, and a half-finished
invoice is worse than an unstarted one. Then the longest wait first. Each
tile and each row says how long: "waiting 34 days", "waiting 1 day",
"raised today" (`waitingText` in `src/lib/format.js`).

## Why three tiles

Three fits one row on a laptop and leaves the invoice list on the screen. The
page is then the same height whether two proforma are waiting or forty, which
was the whole point of the question the owner asked.

## Why not the other three concepts

- **A, the picker behind a "+ New invoice" button** — tidiest, but it turns
  the work waiting into a number on a button. The desk's job is to notice
  that work.
- **B without a button, switching to the table on its own past three** — one
  fewer click, but the page changes shape by itself, which is harder to trust.
- **C, two tabs (To invoice / Invoiced)** — a good shape, but it hides each
  half behind the other; the band shows both at once.

## What this does not change

The form, the numbering, the documents, and the three list controls
(decisions/060) are all untouched. The band only chooses what to show above
the list.
