# 050 — The exporter block's PAN comes out of the GSTIN; no UDYAM, no FSSAI

> **Superseded on 2026-12-05 by decisions/053:** the owner's screenshot of
> the heading they want has no PAN line at all (their I.E. Code is the PAN),
> so none is printed and `panFromGst` is gone. What stands below is why no
> new boxes were added to the Company page, and why UDYAM, FSSAI and CIN
> appear nowhere — that part is unchanged.

**Decided:** 2026-12-05, by the owner, on step 3 of `INVOICE_MODULE_PLAN.md`.

The spec (`Invoice_System_Prompt (v3).md`, section 1) lists the exporter block as
name, address, **Tel**, **GSTIN No.**, **PAN No.** and **I.E. Code**, and the
questions raised CIN, FSSAI and UDYAM beside them. Step 3 was to put seven new
boxes on the Company page for the owner to type.

The owner's answer, in their own words:

> this details we have already mentioned in the company details. udyam and
> fssai no need to mention

So the plan is cut right back, and it is the better design:

- **No new boxes on the Company page.** The address already carries the
  telephone line as it should be printed, and the GSTIN and I.E. Code are
  fields of their own.
- **The PAN is read out of the GSTIN** (`panFromGst`, `lib/shipment-docs.js`). A
  GSTIN is the two digits of the state, then the PAN itself, then an entity
  digit, a `Z` and a check character — so the PAN is already on the profile and
  can never be typed differently from it, nor go stale. Anything that is not a
  whole, well-formed 15-character GSTIN prints no PAN at all: a half-typed
  number is never turned into a guess.
- **The three export documents print** `GSTIN No.: …   PAN No.: …   I.E. Code: …`
  in that order, as the owner's own invoice has it.
- **UDYAM and FSSAI are printed nowhere.** A test sweeps the whole document
  description and both Excel sheets for either word.
- **CIN is not asked for or printed** either; nothing on these documents needs
  it, and nothing is to be typed twice.

## db/032

db/032 had already been applied when the answer came. It adds seven empty text
columns to the company profile (`pan_no, cin, fssai, udyam, tel, email,
mobile`), teaches `save_company` to keep whatever it is not sent, and widens the
company block a shipment freezes. **Nothing was dropped to tidy this up** — no
data is deleted in this console without the owner saying so, and these columns
hold no data in any case. They stand empty against the day one is wanted (a
domestic FSSAI line, say), the console sets none of them, and the file itself
says so at the top. `EXPECTED_MIGRATION` is 32.
