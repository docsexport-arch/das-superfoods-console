# 053 — The heading of the three international documents, and the consignee's address

**Decided:** 2026-12-05 by the owner, with two screenshots: the letterhead as
it should read, and a table of what each document is titled and which numbers
it carries.

> In heading of all international documents, must mention the details as per
> below given details, no need other details in heading part … do not add extra
> details on heading section
>
> and one thing — with consignee name add full details of address in the all
> three documents

## The letterhead

```
DAS SUPERFOODS PRIVATE LIMITED
BLOCK NO 381, SALAL-SONASAN ROAD, AT : SONASAN TA: PRANTIJ-383210,
Dist:- SABARKANTHA (GUJRAT) INDIA, Tel:- +91-…
GSTIN No.: …   I.E. Code: …
```

The telephone is part of the address, as it is typed on the Company page.
**The PAN line is gone** — this supersedes decisions/050, which had it read out
of the GSTIN and printed between the two. (Their I.E. Code *is* the PAN, so the
line was saying the same thing twice.) Nothing else goes in the letterhead:
no FSSAI, no UDYAM, no CIN.

## The title and the numbers

| Document | Title | Numbers |
|---|---|---|
| Commercial Invoice | Commercial Invoice | Invoice No · Invoice Date · P.I. No · P.I. Date · Buyer's Order No · Order Date |
| Export Invoice | Export Invoice, and under it *Supply Meant for Export with Payment of Integrated Tax (IGST)* | the same |
| Packing List | Packing List | **Packing List No · Packing List Date** · P.I. No · P.I. Date · Buyer's Order No · Order Date |

The packing list calls the number its own, though it is the same number as the
invoice's. The order number and date are left out when the buyer gave none,
rather than printing an empty line.

**Nothing else is in the heading.** The **exchange rate** moved out of it and
down under the export invoice's totals, with the other figures — it is where
a reader looks for it, and a rupee invoice shows none at all. The shipping bill
and the exporter's reference had already gone (decisions/052).

## The consignee

The consignee is named **with its full address** on all three documents, as the
buyer already was. Which address depends on who was chosen on the invoice form:

- the **proforma's own consignee** has an address of its own, from the party
  master;
- the **buyer named as its own consignee** keeps the buyer's address;
- **TO THE ORDER** — a bank's endorsement, not a company — has none to print;
- an **alternative consignee** that the party master lists by name alone prints
  by name alone. A wrong address is worse than no address: if one of those
  needs its own, the party master has to carry it first.

Checked in the browser against both screenshots, and guarded by tests in
`tests/shipment-edit-and-download.test.jsx` ("the heading of a document").
