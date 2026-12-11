# 063 — Analytics and Reports are two sections, with an icon each

**Date:** 2026-12-12
**Asked for by:** the owner — "set the analytics icon above the report.
report and analytics must be different manu icon."

## What changed

decisions/062 put Reports behind the existing `analytics` grant and renamed
that menu entry, so no permission had to move. The owner wants the two apart:

```
Invoice
Analytics      ▮ shipped weight, boxes and value — still phase 2
Reports        ▮ take the data out, and see what has been taken
Settings
```

`analytics` goes back to being the phase-2 placeholder it was, and Reports
moves to a grant and an address of its own: `reports`, `#/reports`.

## Nobody loses a page

db/035 widens the section list, teaches `_profiles_sync_access` the new key —
the trigger filters against its own array, so an unnamed key would be silently
dropped — and then gives `reports` to **everyone who already holds
`analytics`**. Both live accounts now carry it. An admin holds every section
by definition, and the legacy `access_documents` flag still grants the two
together.

The download log's read policy follows the page: `has_access('reports')` sees
the whole desk's downloads; everyone else still sees their own rows.

The edge function `admin-users` validates the section list it is sent, so it
was redeployed with `reports` in it (v5) — otherwise ticking the new box while
creating an account would have been refused as "Unknown section in the list".

## An icon on every entry

Two entries this close in meaning need telling apart at a glance, and one icon
among eight plain labels would look like a mistake. So every section carries
its own: Overview a dashboard, Party creation people, Quotations a document,
Proforma invoice a receipt, Invoice a ship, **Analytics a bar chart**,
**Reports a download arrow**, Company details a building, Users a key —
beside the gear that was already on Settings. The icon lives on the section in
`SECTIONS`, so the column, the page title and the Users tick-boxes keep
reading from one list.

## Why not one section with two halves

Analytics reads the figures back (weight by brand and country, container
tracking); Reports hands the data over and records that it was handed over.
They answer different questions and will grow in different directions — and a
grant each means the desk can let someone take data out without showing them
the whole business, or the other way round.
