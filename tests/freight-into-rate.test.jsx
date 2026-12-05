// Freight folded into the rate (db/033, spec section 5; decisions/051).
//
// Class prevented: the freight charged twice — once inside the rate and again
// as a line beside it; a rounded-off total quietly hiding the few cents the
// 2-decimal rates leave; freight spread over more than three products; the
// bigger pack coming out cheaper than the smaller one; the browser's preview
// and the database disagreeing; and a freight switched off leaving money
// inside the rates.
//
// The owner's own two worked examples are pinned here, and the same figures
// were produced by the live database in a rolled-back dry run.
//
// Every buyer, figure and bank value in this file is made up.
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { freightIntoRate, shipmentTotals } from "../src/lib/money.js";
import { shipmentModel, shipmentCharges, shipmentDocModel, shipmentCompany } from "../src/lib/shipment-docs.js";
import { EXPECTED_MIGRATION } from "../src/lib/migrations.js";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const sql033 = readFileSync(join(ROOT, "db", "033_freight_into_rate.sql"), "utf8").replace(/\r\n/g, "\n");

const line = (over) => ({ id: over.id, name: over.name || over.id, hsn: "20081100", mrp: 0,
  packsPerBox: 12, netWt: 4.08, grossWt: 4.56, ...over });

/* ------------------------------------------------- the owner's examples */

describe("the freight goes into the rate, pro rata by value", () => {
  it("one product: 4,065 boxes at US$ 12.30 with US$ 7,113.75 of freight invoices at US$ 14.05", () => {
    const items = [line({ id: "l1", rate: "12.30", boxQty: "4065" })];
    const f = freightIntoRate({ items, freight: "7113.75", freightInRate: true });
    expect(f.lines[0].fob).toBe(12.3);
    expect(f.lines[0].rate).toBe(14.05);
    expect(f.lines[0].perBox).toBe(1.75);
    expect(f.lines[0].amount).toBe(57113.25);
    expect(f.fobTotal).toBe(49999.5);
    expect(f.total).toBe(57113.25);
    // 49,999.50 + 7,113.75 = 57,113.25 exactly: nothing left over to explain.
    expect(f.diff).toBe(0);
  });

  it("two pack sizes: US$ 5.10 and US$ 6.00 with US$ 2,000 of freight become US$ 6.02 and US$ 7.08", () => {
    const items = [
      line({ id: "l1", name: "340 g", rate: "5.10", boxQty: "1000" }),
      line({ id: "l2", name: "510 g", rate: "6.00", boxQty: "1000" }),
    ];
    const f = freightIntoRate({ items, freight: "2000", freightInRate: true });
    expect(f.lines.map((l) => l.rate)).toEqual([6.02, 7.08]);
    expect(f.chosenValue).toBe(11100);
    expect(f.total).toBe(13100);
    expect(f.fobTotal + 2000).toBe(13100);
    // The point of splitting by value: the bigger pack stays the dearer one,
    // and by about the same margin as before.
    expect(f.lines[1].rate).toBeGreaterThan(f.lines[0].rate);
    expect(f.lines[1].rate / f.lines[0].rate).toBeCloseTo(6 / 5.1, 2);
  });

  it("raises every carrying rate by the same percentage, not by the same money", () => {
    const items = [
      line({ id: "l1", rate: "5.10", boxQty: "1000" }),
      line({ id: "l2", rate: "6.00", boxQty: "1000" }),
    ];
    const f = freightIntoRate({ items, freight: "2000", freightInRate: true });
    expect(f.lines[0].pct).toBeCloseTo(0.18018018, 8);
    expect(f.lines[1].pct).toBeCloseTo(f.lines[0].pct, 12);
    expect(f.lines[0].perBox).not.toBe(f.lines[1].perBox);
  });
});

/* ------------------------------------------------- which lines carry it */

describe("which products carry the freight", () => {
  const four = [
    line({ id: "a", rate: "10", boxQty: "100", packsPerBox: 1, netWt: 1, grossWt: 1 }),
    line({ id: "b", rate: "5", boxQty: "100", packsPerBox: 1, netWt: 1, grossWt: 1 }),
    line({ id: "c", rate: "2", boxQty: "100", packsPerBox: 1, netWt: 1, grossWt: 1 }),
    line({ id: "d", rate: "1", boxQty: "100", packsPerBox: 1, netWt: 1, grossWt: 1 }),
  ];

  it("three products or fewer: all of them", () => {
    const f = freightIntoRate({ items: four.slice(0, 3), freight: "170", freightInRate: true });
    expect(f.lines.map((l) => l.chosen)).toEqual([true, true, true]);
  });

  it("more than three, nothing ticked: the three biggest by value, and the rest keep the P.I. rate", () => {
    const f = freightIntoRate({ items: four, freight: "170", freightInRate: true });
    expect(f.lines.map((l) => l.chosen)).toEqual([true, true, true, false]);
    expect(f.lines.map((l) => l.rate)).toEqual([11, 5.5, 2.2, 1]);
    expect(f.chosenValue).toBe(1700);
    expect(f.total).toBe(1970);
    expect(f.diff).toBe(0);
  });

  it("the desk's own ticks win over the three biggest", () => {
    const picked = four.map((it, i) => ({ ...it, freightApplied: i === 3 }));
    const f = freightIntoRate({ items: picked, freight: "100", freightInRate: true });
    expect(f.lines.map((l) => l.chosen)).toEqual([false, false, false, true]);
    expect(f.lines[3].rate).toBe(2);   // 1.00 + 100 over 100 boxes
    expect(f.lines[0].rate).toBe(10);  // untouched
  });

  it("flags more than three ticked rather than quietly spreading it over all of them", () => {
    const picked = four.map((it) => ({ ...it, freightApplied: true }));
    expect(freightIntoRate({ items: picked, freight: "100", freightInRate: true }).tooMany).toBe(true);
    expect(freightIntoRate({ items: four, freight: "100", freightInRate: true }).tooMany).toBe(false);
    // and the database refuses it outright
    expect(sql033).toContain("Freight can go into at most three products");
  });
});

/* ------------------------------------------- rounding, and what is shown */

describe("the few cents the rounding leaves", () => {
  // 3 boxes at 10.00 with 1.00 of freight: 10.3333… a box rounds to 10.33,
  // so the invoice comes to 30.99 against 31.00 of goods and freight.
  const items = [line({ id: "l1", rate: "10", boxQty: "3" })];

  it("is shown, not rounded off", () => {
    const f = freightIntoRate({ items, freight: "1", freightInRate: true });
    expect(f.lines[0].rate).toBe(10.33);
    expect(f.total).toBe(30.99);
    expect(f.fobTotal).toBe(30);
    expect(f.diff).toBe(-0.01);
  });

  it("goes away when the desk types the rate it wants", () => {
    const typed = [{ ...items[0], fobRate: "10", rateTyped: "10.34" }];
    const f = freightIntoRate({ items: typed, freight: "1", freightInRate: true });
    expect(f.lines[0].rate).toBe(10.34);
    expect(f.total).toBe(31.02);
    expect(sql033).toContain("rateTyped");
  });

  it("is never corrected by a round-off line — there is none anywhere", () => {
    // round_off is only ever v_round, and v_round is only ever zero (db/030).
    expect(sql033).not.toMatch(/round_off\s*=(?!\s*v_round\b)/);
    expect(sql033).toMatch(/v_round\s+numeric\s*:=\s*0;/);
    expect(sql033).toContain("Nothing is rounded off to make the total");
  });
});

/* --------------------------------------------------- off, and reversible */

describe("the freight switched off", () => {
  const onItems = [{ ...line({ id: "l1", rate: 14.05, boxQty: "4065" }), fobRate: 12.3, freightApplied: true, freightPerBox: 1.75 }];

  it("prices the lines at the P.I. rate again", () => {
    const f = freightIntoRate({ items: onItems, freight: "7113.75", freightInRate: false });
    expect(f.lines[0].rate).toBe(12.3);
    expect(f.total).toBe(49999.5);
  });

  it("leaves nothing of it on the line, in the database", () => {
    expect(sql033).toContain("(e - 'fobRate' - 'freightApplied' - 'freightPerBox' - 'rateTyped')");
  });

  it("works the rate out from the stored fobRate, so saving twice does not add it twice", () => {
    const once = freightIntoRate({ items: onItems, freight: "7113.75", freightInRate: true });
    expect(once.lines[0].rate).toBe(14.05);
    const twice = freightIntoRate({ items: [{ ...onItems[0], rate: once.lines[0].rate }], freight: "7113.75", freightInRate: true });
    expect(twice.lines[0].rate).toBe(14.05);
    expect(sql033).toContain("coalesce(nullif(e ->> 'fobRate', ''), e ->> 'rate')");
  });
});

/* ------------------------------------------------- the totals and the INR */

describe("the invoice totals with the freight inside the rates", () => {
  const items = [line({ id: "l1", rate: "12.30", boxQty: "4065" })];
  const args = { items, type: "international", currency: "USD", exchangeRate: "94.20", gstPercent: "5", otherAdj: 0 };

  it("charges the freight once: it is in the rate, not beside it", () => {
    const t = shipmentTotals({ ...args, freight: "7113.75", freightInRate: true });
    expect(t.docTotal).toBe(57113.25);
    // the same shipment with the freight as a charge comes to the same money,
    // reached the other way round
    const beside = shipmentTotals({ ...args, freight: "7113.75", freightInRate: false });
    expect(beside.docTotal).toBe(57113.25);
    expect(beside.freightLines[0].rate).toBe(12.3);
  });

  it("takes the export invoice's rupee rate from the ADJUSTED rate (spec 5.9)", () => {
    const t = shipmentTotals({ ...args, freight: "7113.75", freightInRate: true });
    // 14.05 × 94.20 = 1,323.51 a carton, 4,065 cartons = ₹53,80,068.15
    expect(t.inrTotal).toBe(5380068.15);
    expect(t.gst).toBe(269003.41);
    expect(t.grandTotal).toBe(5649071.56);
  });

  it("shows the P.I. value, the freight and what was invoiced, for the screen only", () => {
    const t = shipmentTotals({ ...args, freight: "7113.75", freightInRate: true });
    expect(t.fobTotal).toBe(49999.5);
    expect(t.fobPlusFreight).toBe(57113.25);
    expect(t.freightChosenValue).toBe(49999.5);
    expect(t.freightDiff).toBe(0);
  });

  it("is ignored on a domestic invoice, where a line is priced at its MRP", () => {
    const t = shipmentTotals({ items: [line({ id: "l1", rate: "12.30", mrp: "500", boxQty: "10" })],
      type: "domestic", currency: "INR", exchangeRate: "1", gstPercent: "5", otherAdj: 0,
      freight: "100", freightInRate: true });
    expect(t.freightInRate).toBe(false);
    expect(t.docTotal).toBe(5100);  // 10 × 500 + 100 charged beside the lines
    expect(sql033).toContain("Freight goes into the rate on export invoices only.");
  });
});

/* ------------------------------------------------------- the documents */

describe("what the documents show", () => {
  const pi = { id: "p1", docNo: "PI/26-27/001", date: "2026-11-02", type: "international", currency: "USD",
    buyerName: "Dry Run Buyer", buyerAddress: "Nowhere", consigneeName: "TO THE ORDER",
    portOfLoading: "Mundra", destinationPort: "Montreal", shipmentTerm: "FOB", paymentTerm: "TT",
    items: [line({ id: "l1", rate: "12.30", boxQty: "4065" })] };
  const base = {
    id: "s1", docNo: "DS/26-27/001", taxDocNo: "DS/26-27/001", commercialDocNo: "DS/26-27/001",
    date: "2026-11-05", piNo: pi.docNo, piDate: pi.date, buyerName: pi.buyerName, buyerAddress: pi.buyerAddress,
    exchangeRate: 94.2, gstPercent: 5, freight: 7113.75, otherAdj: 0, incoterm: "CIF",
    containerNo: "MSKU0000001", portOfLoading: "Mundra", preCarriage: "Road",
    taxInvoice: { consignee: "TO THE ORDER", currency: "INR", total: 5380068.15, gst: 269003.41, grandTotal: 5649071.56 },
    commercialInvoice: { consignee: "TO THE ORDER", currency: "USD", total: 57113.25 },
    packingList: { totalBoxes: 4065, totalPacks: 48780, netWeight: 16585.2, grossWeight: 18536.4 },
    company: { name: "Example Foods Pvt. Ltd.", address: "1 Sample Road", gstNo: "24AAAAA0000A1Z5", iecCode: "0312345678" },
    items: [{ ...line({ id: "l1", rate: 14.05, boxQty: 4065 }), fobRate: 12.3, freightApplied: true,
      freightPerBox: 1.75, inrRate: 1323.51, inrAmount: 5380068.15 }],
  };
  const inRate = { ...base, freightInRate: true };
  const beside = { ...base, items: [{ ...line({ id: "l1", rate: 12.3, boxQty: 4065 }), inrRate: 1158.66, inrAmount: 4710052.9 }] };

  it("print the new rate and no freight charge at all", () => {
    const m = shipmentModel(inRate, pi);
    expect(m.freightInRate).toBe(true);
    expect(m.lines[0].price).toBe(14.05);
    expect(m.subtotal).toBe(57113.25);
    expect(m.docTotal).toBe(57113.25);
    expect(shipmentCharges(m, false)).toEqual([]);
    expect(shipmentCharges(m, true)).toEqual([]);
  });

  it("still print the freight as a charge when it was not folded in", () => {
    const m = shipmentModel(beside, pi);
    expect(m.freightInRate).toBe(false);
    expect(shipmentCharges(m, false)).toEqual([["Freight (USD)", 7113.75]]);
  });

  it("say nothing anywhere about the P.I. rate, the percentage or what was ticked", () => {
    const m = shipmentDocModel(inRate, pi, shipmentCompany(inRate.company, {}));
    const printed = JSON.stringify(m);
    expect(printed).not.toMatch(/fob/i);
    expect(printed).not.toMatch(/freight %/i);
    expect(printed).not.toMatch(/12\.30|12\.3\b/);
    expect(printed).toContain("14.05");
  });

  it("carry the new incoterm into the bottom line and the amount in words", () => {
    const m = shipmentDocModel(inRate, pi, shipmentCompany(inRate.company, {}));
    const commercial = m.pages[0];
    expect(commercial.totals.flat().some((c) => String(c.text) === "GRAND TOTAL CIF")).toBe(true);
    expect(commercial.words).toMatch(/^Amount in words: CIF /);
  });
});

/* ------------------------------------------------------- the migration */

describe("db/033 itself", () => {
  it("is the migration the console expects", () => {
    expect(EXPECTED_MIGRATION).toBeGreaterThanOrEqual(33);
    expect(sql033).toContain("values (33, 'freight_into_rate')");
  });

  it("adds the column without touching a figure already invoiced", () => {
    expect(sql033).toContain("add column if not exists freight_in_rate boolean not null default false");
  });

  it("works the percentage out in the database, over the value of the chosen lines", () => {
    expect(sql033).toContain("v_pct := v_freight / v_chosen;");
    expect(sql033).toContain("round(g.f * (1 + v_pct), 2)");
    expect(sql033).toContain("where public._flag(e ->> 'freightApplied')");
  });

  it("never charges the freight twice", () => {
    expect(sql033).toContain("v_doc_total := round(v_base + (case when v_fir then 0 else v_freight end) + v_other, 2);");
    expect(sql033).toContain("v_inr_total := round(v_inr_base + ((case when v_fir then 0 else v_freight end) + v_other) * v_exch, 2);");
  });

  it("refuses a freight it cannot spread, instead of guessing", () => {
    expect(sql033).toContain("Enter the freight amount before adding it into the rates.");
    expect(sql033).toContain("there is nothing to spread it over");
  });

  it("keeps the toggle on the shipment, both when invoicing and when editing", () => {
    expect(sql033).toContain("other_reason, freight_in_rate, shipping_bill_no,");
    expect(sql033).toContain("freight_in_rate = v_fir,");
  });

  it("reads a browser's flag without ever raising a cast error, and keeps the helper shut", () => {
    expect(sql033).toContain("create or replace function public._flag(p_value text)");
    expect(sql033).toContain("revoke all on function public._flag(text) from anon, public, authenticated");
  });

  it("leaves everything db/030–032 settled standing", () => {
    for (const kept of [
      "An invoice number can use letters, digits",
      "'inrRate', r, 'inrAmount', round(public._num(e ->> 'boxQty') * r, 2)",
      "'panNo', c.pan_no, 'cin', c.cin, 'fssai', c.fssai, 'udyam', c.udyam,",
      "has_access('shipments')",
    ]) expect(sql033, kept).toContain(kept);
  });
});
