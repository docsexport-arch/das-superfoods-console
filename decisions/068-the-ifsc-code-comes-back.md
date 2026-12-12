# 068 — The IFSC code comes back to the company profile

**Date:** 2026-12-12
**Asked for by:** the owner — "In company data add IFSC code cell."

## What this reverses, and what it does not

On 2026-10-05 the IFSC was taken off the company screen, out of what that
screen saves, and off every document (decisions/011, db/014). The column was
deliberately **kept and left alone**, against exactly this day.

This brings back **half** of it:

- the box is on the Company page again, beside Swift code;
- `save_company` writes it again (db/038);
- the screens are given it again.

What stays as db/014 left it: **no document shows it.** Not the proforma, not
the quotation, not the three invoice documents, printed or in Excel. The
company profile is a record of the exporter; a buyer abroad has no use for an
IFSC, and no document was asked for.

A test now holds that split: every mention of "ifsc" in `app.jsx` must sit
inside `CompanyPage`, and no other file under `src/` may mention it at all.

## How it is held

Trimmed and **upper-cased** on the way in — an IFSC is a bank's own code and
its letters are always capital, so the box upper-cases as it is typed and
`save_company` does it again.

The form says when the code does not look like one — four letters, a zero,
then six characters, as in HDFC0000123 — but **saves it anyway**. The bank's
own letter is the authority, not a regular expression. The database checks
only that it is not absurdly long.

Sent, it is written; not sent, it is left exactly where it is. An older copy
of the console open in another tab cannot blank it.

## The value that was there

The column was empty when this was applied: the profile has been saved
several times since October, and `save_company` was not writing the key, so
nothing was preserved to come back. The box opens blank and the owner types
the code from the bank's letter.
