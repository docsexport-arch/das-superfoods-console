# 057 — The page notes rewritten word by word

**Decided:** 2026-12-11, on the owner's instruction: rewrite the text so every
word is specific and concrete, cut filler, keep sentences short.

Ten notes — the sentences behind the round "!" (decisions/056) — were rewritten.
Nothing about the console's behaviour changed; only what it says about itself.

| Page | Now reads |
| --- | --- |
| Overview | Work moves quotation → proforma → invoice, and each document copies the one before it. Party and company details are typed once, then frozen into a document the moment it is created. |
| Party creation | Create a buyer, its consignee or ship-to, payment and shipment terms, and a rate for each product. Every quotation, proforma and invoice reads these. |
| View or edit parties | Every party on file, under International and Private label / India. Open one to edit it, or delete it. |
| Quotations | Price a first-time inquiry, before the buyer is set up as a party. Box rate only, no per-jar rate. IGST is added for Indian buyers only. |
| View or edit quotations | Every quotation raised. Download one as PDF or Word, edit it, or delete it. |
| Proforma invoices | Raised against a buyer's purchase order. A proforma leaves the open list once its shipment is invoiced; the record is kept. |
| Invoice | Raised after stuffing, against the boxes actually packed. One entry produces three documents: the tax invoice, the commercial invoice and the packing list. |
| Analytics | Shipped weight, box count and value by brand, country and product, with packing-material stock and container tracking. Phase 2. |
| Company profile | The exporter's registered name, address, GST, IEC and bank account. Each is copied onto a shipment's invoices when the shipment is created; editing here never changes a document already issued. |
| Users & access | Each menu section is a separate grant. An account opens only the sections ticked for it; an admin holds all eight. Every change is written to the audit log. |

## The rules applied

- **Name the thing.** "Master data" became "Party and company details";
  "Everything downstream" became "Every quotation, proforma and invoice";
  "Registered details and bank particulars" became the five fields themselves.
- **Count what can be counted.** "all of them" became "all eight";
  "the quantity actually packed" became "the boxes actually packed"; the
  invoice note now says "three documents" before listing them.
- **Use the console's own words.** The sections live in a menu down the left,
  not a toolbar, so "toolbar section" became "menu section" — in the note and
  in the comment above the access list. The party list says "International and
  Private label / India", the headings it actually shows.
- **One verb, the right one.** "remove it from the list" became "delete it";
  "inherits from" became "copies"; "is captured once and copied" became "is
  typed once, then frozen".
- **Cut the throat-clearing.** "Create a quotation — for first-time inquiries,
  before a buyer is set up as a repeat party" became "Price a first-time
  inquiry, before the buyer is set up as a party".
- **Phase 2 stated plainly** on Analytics, instead of a list that reads like
  something you can open today.
