# Invoice & Packing List module — what exists, what is missing

Read of the live code and database against `Invoice_System_Prompt (v3).md`,
2026-12-05. **Nothing has been built or changed from this document yet** — the
prompt's section 9 says to read first and wait for the owner's OK before
touching the database.

Live at the time of reading: migrations 1–29, `main` = `lockdown-wave-1`,
1 shipment and 2 proformas in the database.

---

## 1. What already works today

| Spec asks for | Already there |
|---|---|
| Build on the existing Shipments section | Yes — `shipments` table, `save_shipment` RPC, form, three printed documents, Excel, PDF, Word (decisions/047) |
| One data entry → three documents | Yes. One form produces tax invoice + commercial invoice + packing list from one `shipmentModel()` reading |
| Documents are snapshots | Partly. `company_snapshot` and the copied buyer/`items` are frozen on the shipment; the proforma is read live for pricing basis and currency (see gap G1) |
| Multiple consignees per buyer | Yes — `parties.consignee_options`, `alt_buyers`; the shipment form has a consignee dropdown |
| Container / seals / vehicle / ports | Yes — `container_no`, `vehicle_no`, `customs_seal`, `line_seal`, `port_of_loading`, `incoterm` |
| Batch / MFG / Best before per line | Yes — per item on the shipment, typed on the form |
| Exchange rate, INR conversion | Yes — `exchange_rate`; the tax invoice is the INR document |
| IGST percentage | Yes — `gst_percent`, typed per shipment (default 0, not 5) |
| Packing list weights, Nos, totals | Yes — net/gross per box × boxes, units = boxes × packs per box, 3 decimals |
| HSN per product | Yes — `party_products.hsn`, carried onto every document |
| Packing "500gm x 12" | Derivable — `weight_per_pack_g` + `packs_per_box` (`packLabel()` already formats it) |
| Amount in words | Yes, Indian and foreign-currency wording |
| Numbers only on finalize, never on drafts | Yes — drafts take no number; `_alloc_doc_no` runs inside `save_shipment` |
| Bank details, declaration, signatory from Company Profile | Yes (declaration text is hard-coded, not a profile field) |
| Save draft / edit / download PDF, Excel, Word / delete | Yes (decisions/016, 047) |

**In short: the plumbing, the shipment record, one-entry-three-documents, the
weights, the snapshots and the draft/finalize discipline already exist.** What
the spec adds is mostly *document content, numbering, freight-into-rate, the
private-label tax invoice, and a much richer entry screen.*

---

## 2. Gaps — grouped by how big they are

### A. Document numbering (section 8) — medium, needs migrations

Today: calendar year, `DS-INV-2026-0002`, and the commercial invoice and tax
invoice carry **different** numbers (`-COM`, `-TAX`).

Spec: financial-year series, one number shared by all three export documents,
admin-settable prefix and next number.

- `_alloc_doc_no` keys on `extract(year from ist_today())` → must key on the
  **Indian FY** (1 Apr – 31 Mar, written `2627`).
- `doc_counters` is `(series, year int, value)` — FY fits as `2627`, or a new
  `fy text` column. Either way a migration.
- New table (or rows) for **Document Number Settings**: per series, prefix and
  next number, admin-only, so the current live numbers can be continued
  (e.g. next export invoice = 70040).
- Drop the `-TAX` / `-COM` suffixes: one number, `SF2627EXP70039`, on all three.
- Quotation and PI numbers are **typed by hand today** (db/013, db/025). The
  spec's `SFQ2627001` / `SFPI2627EXP70031` formats can now be generated — the
  owner has been typing exactly these by hand.
- **Cancelled** state for a finalized document (keeps the number) — new.
- Numbers already live: `DS-INV-2026-0001`, `-0002`. Rule 8.7 says a finalized
  number is never changed, so those stay as they are; only new ones use the
  new series.

### B. Export Invoice vs today's "tax invoice" (sections 3, 3.1) — medium

Today's tax invoice *is* the export invoice in all but name: INR, exchange
rate, GST, round off. What changes:

- Title and wording: **"Supply Meant for Export with Payment of Integrated Tax
  (IGST)"**, "Manufacturer/Exporter" label.
- **IGST default 5 %** (today 0).
- **No round off at all** — `round_off` is currently stored, printed and typed.
  Removing it from the printed document is easy; the column stays (nothing is
  ever deleted) but would always be 0.
- INR rate per box = USD rate × exchange rate (2 dp) as a **printed column**;
  today the INR figures are only totals.
- Shipping Bill No. & Date, Exporter's Ref / Other References, Pre-Carriage by
  (default "Road"), Port of Receipt — **new fields**, migration.
- "Final Destination" removed — not printed today anyway.
- `TOTAL ____ Carton` above the first item, `NET Wt. X Kgs, Gr wt Y Kgs` as a
  second description line, Marks & Nos. cell holding container/seal/vehicle —
  layout work on all three documents.

### C. Freight folded into the rate (section 5) — medium, the fiddly one

Today freight is a **separate charge row** under the lines. The spec wants it
**inside the rate**, pro-rata by value, over at most 3 products, with a preview
panel, the incoterm switching to CIF/CFR, and the original PI rate kept for
internal reports.

The arithmetic is specified exactly and is easy to get right; what it needs is:

- new shipment fields: freight-booked flag, chosen product ids, original PI
  rate per line, freight amount, new incoterm;
- a preview panel (screen only) and a manual override of the final rate;
- the rounding difference shown, never auto-corrected.

Worked examples in the spec (US$ 14.05; 340 g → 6.02 / 510 g → 7.08) become
test cases.

### D. Private-label Tax Invoice (section 4) — **the largest piece**, needs the most new data

Almost nothing of this exists. A domestic shipment today produces the same
three export documents.

New: GST split **CGST+SGST when Bill-To state code is 24, else IGST**; HSN
summary table; e-invoice block (IRN, Ack no./date, E-Way Bill no./date/valid
upto, Transporter, LR no./date); Original/Duplicate/Triplicate copy label;
Bill To / Ship To blocks with **State & code, GSTIN, FSSAI, PAN, Mobile**;
**per-unit** pricing (Nos = Box × units per box, Unit Price, Total = Nos ×
Unit Price) where the proforma prices per box today.

Needs new columns on `parties` (state, state code, FSSAI, PAN — GSTIN can use
the existing `buyer_tax_id`) and on `company_profile` (below), plus a new
document, a new number series and a new entry screen.

### E. Company Profile (sections 1, 4, 7) — small migration, blocked on content

Today: name, address, GST no., IEC code, bank name, branch, account name,
account no., IFSC, SWIFT.

Missing: **PAN, CIN, FSSAI no., UDYAM no., Tel, email, mobile, state & code,
declaration text, terms & conditions text, logo image, signature/stamp image**.

The two images mean file storage (a Supabase storage bucket with its own
policies) — the first time this console stores a file. Worth deciding
separately.

### F. The entry screen (section 6) — large UI work, no migration

Tabs (Items / Logistics / Freight / Bank & Declaration), a spreadsheet-style
items grid, a sticky totals panel, live side-by-side document preview,
Duplicate, combined PDF of all three, and the validations (qty differs from
PI, missing exchange rate, missing container/seal, zero weights).

Today's form is one long page with sections, live totals under the table, no
preview, no tabs, no duplicate.

### G. Smaller things

- **G1. Snapshot completeness.** The spec (rule 1.2) wants party, address,
  product and bank details frozen so editing a party never changes an old
  document. The company block and the line items are frozen today, but the
  **documents still read the proforma live** for pricing basis and currency —
  and the proforma itself is not frozen against party edits. Making the
  snapshot complete is a real change and a good one.
- **G2.** "Consignee same as Buyer" option — not offered today.
- **G3.** Exporter block cannot be edited on the invoice screen — already true.
- **G4.** A4, one page, bordered, Indian thousand separators — mostly true
  today; the three printed export pages are still in the **old plain style**
  while the quotation and proforma are in the house style (decisions/047).
  This spec's layout work is the natural moment to fix that.

---

## 3. What I need from the owner before building

1. **Section 4 has an unfilled placeholder**: "Leave out these sections:
   [BHARGAV TO LIST THE BLUE-MARKED SECTIONS HERE]". I cannot know which blocks
   of the GST tax invoice to drop.
2. **Starting numbers** for each series, as they stand today: next export
   invoice (70040?), next PI international, next PI domestic, next quotation,
   next private-label tax invoice (361?).
3. **Round off and "other charge / deduction"**: the spec says no round off on
   the export invoice. The console also has an "other charge / deduction" row
   with a reason, which the spec does not mention. Remove both from the printed
   documents, or keep "other charge"?
4. **Logo and signature/stamp images** — real files are needed, and a decision
   to store files in Supabase at all.
5. **State codes / GSTIN of buyers** for private-label invoices: these must be
   typed per party once the fields exist. (A buyer's PAN can be read out of
   their GSTIN the same way ours is — decisions/050.)
6. Whether the **quotation and PI numbers should become automatic** in the new
   formats, or stay typed by hand as they are now.

---

## 4. Suggested order of building

Each step is its own migration + tests + decision note, live before the next
starts, so nothing is half-done:

1. **Numbering** (FY series, one number for the export set, settings screen).
   Everything else prints a number, so this comes first.
2. **Export document fields and wording** (shipping bill, pre-carriage, port of
   receipt, exporter's ref; IGST 5 %; no round off; INR rate column; the
   Marks & Nos. and description layout) — and bring the three printed pages
   into the house style while they are being rebuilt anyway.
3. ~~**Freight into the rate**~~ — done (db/033, decisions/051).
4. ~~**Company Profile fields**~~ — done (decisions/050); only logo and stamp
   images are left, and they wait on file storage being agreed.
5. **Private-label Tax Invoice** — the whole document, its party fields, the
   GST split and the HSN summary.
6. **The ERP-style entry screen** (tabs, grid, sticky totals, live preview,
   duplicate, combined PDF) — last, because by then the documents are settled.

Steps 1–3 are roughly the same size as the work done so far this week. Step 5
is the biggest single piece. Step 6 is the one that can be cut back if the
current form turns out to be good enough once the rest is in.

---

## 5. The owner's answers (Questions.docx, 2026-12-05) — and what they change

| Question | Answer | Effect |
|---|---|---|
| Which blocks of the GST tax invoice to drop | The **buyer / ship-to rows** (State code, GSTIN, FSSAI, PAN, Mobile) and the **whole e-invoice band** (IRN, Acknowledgement no./date, E-Way Bill no./date/valid upto, Transporter, LR no./date). "Rest all details are okay." | No state-code, GSTIN, FSSAI or PAN fields on parties. No e-invoice block. The **company header keeps** GSTIN, PAN, CIN, FSSAI, UDYAM, e-mail and mobile — a tax invoice is not valid without the supplier's GSTIN, and they are on the owner's own invoice |
| Starting numbers | "I will put number manually right now … series of document number handled by me … all three document have same documents number going, which I provide at the time of invoice creation" | **Section 8 is dropped for now.** No FY counters, no settings screen. The number is typed; one number on all three export documents (decisions/048, db/030) |
| Round off / other charge | "There is no need to round off the all data, but all value and number must in 2 digit" | Round off gone everywhere. Money at 2 decimals, weights still 3. **"Other charge / deduction" was not mentioned and is kept** — it is normally 0 and prints nothing |
| Logo and stamp files | "Right now no need to add sign and logo file" | No file storage. One less moving part |
| Buyer state codes, GSTIN, FSSAI, PAN | "As I mentioned in first point remove it" | Nothing to type into parties |
| Automatic quotation / PI numbers | "we will add system in future, right now all details I fill manually" | Quotation and PI numbers stay typed, as they already are |

Also settled by the answer: **private label produces the Tax Invoice alone** —
no commercial invoice, no packing list — and international vs private label is
decided by the party's type, which is already how the data is shaped.

## 6. The order of building, as it now stands

1. ~~**Typed invoice number and date, one number on all three documents, no
   round off.**~~ **Done — db/030, decisions/048, live 2026-12-05.**
2. ~~**Export document fields and wording**: "Supply Meant for Export with
   Payment of Integrated Tax (IGST)" and the Manufacturer/Exporter label;
   IGST 5% by default; the INR rate column; shipping bill no./date,
   pre-carriage (Road), port of receipt, exporter's ref; TOTAL ___ Carton,
   the NET/GROSS second description line, the Marks & Nos. cell. The three
   printed pages come into the house style at the same time.~~
   **Done — db/031, decisions/049, live 2026-12-05.** The three documents are
   drawn from one description for the PDF, the Word file and the Excel sheets;
   the export invoice's rupee figures are stored line by line, so the printed
   lines add up to the figure under them. The spec's worked example comes out
   to the paisa.
3. ~~**Company Profile**: PAN, CIN, FSSAI, UDYAM, tel, e-mail, mobile (text
   only — no images).~~
   **Done, and cut right back — decisions/050, live 2026-12-05.** The owner's
   answer: "this details we have already mentioned in the company details.
   udyam and fssai no need to mention." So there are no new boxes to fill. The
   address already carries the telephone line; the **PAN is read out of the
   GSTIN** the profile already holds, so it can never be typed differently; the
   exporter block prints GSTIN No. / PAN No. / I.E. Code; and UDYAM, FSSAI and
   CIN are printed nowhere.
4. ~~**Freight folded into the rate** (spec section 5), with the preview panel
   and the spec's worked examples as tests.~~
   **Done — db/033, decisions/051, live 2026-12-05.** A toggle on the invoice
   form spreads the freight into the rates pro rata by value, over at most
   three products, with the screen-only preview panel, a rate the desk can type
   itself, and the rounding difference shown and never corrected. The incoterm
   moves to CIF by itself. All three of the owner's worked examples come out to
   the cent, in the database as well as in the browser.
5. **Private-label Tax Invoice** — one document, the layout of the owner's own
   invoice minus the blocks listed above, per-unit pricing, the HSN summary.
   Because the state code is gone, **CGST+SGST or IGST is chosen on the form**
   rather than worked out from the buyer's state.
6. **The ERP-style entry screen** (tabs, grid, sticky totals, live preview,
   duplicate, combined PDF) — last, and the one that can be cut back.
