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

---

## Amended the same day: it goes on the documents too

The owner, on seeing the box: *"this will go with all bank details in all
documents."* So the other half of db/014 is reversed as well.

The IFSC is now the **last line of the bank block**, under the Swift code,
everywhere that block appears:

- the proforma — printed page and Excel sheet;
- the commercial invoice, the export invoice and the packing list — printed,
  Word and Excel.

**Only when there is one.** A profile with no IFSC prints no line for it, not
even a dash, so nothing on any document changes until the code is typed. That
is unlike the other five lines, which print "—" when empty: a missing account
number is a mistake to notice, a missing IFSC on a document bound for London
is not.

A shipment prints the company as it stood when its documents were generated.
That frozen block now carries the IFSC (db/039). The six shipments invoiced
before today have no such key, so the console fills that one gap from the
profile — the same rule the account name and the branch have followed since
db/015. A stored value, even a blank one, still wins.

The test that keeps the IFSC out of the client is now a test that keeps it in
its place: the company page, and the two shared bank blocks. Nothing else
under `src/` may mention it.
