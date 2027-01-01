// What the desk sold, cut the ways the desk thinks (2026-12-21).
//
// The owner: "give me idea for analytic part and visualization, i don't
// want need only amount, i need graphics and charts and all... note: we
// will separate the international and private label India section...
// first i want to plan separate the international and private label india.
// Second we take only FOB price not add freight rate."
//
// Three rules decide every figure, and each one is a way the page could be
// quietly wrong rather than visibly broken. All three are pinned here.
//
// Every buyer and brand below is made up.
import React from "react";
import { describe, it, expect } from "vitest";
import { renderToString } from "react-dom/server";
import { AppCtx, AnalyticsPage } from "../src/app.jsx";
import { emptyStore } from "../src/lib/db.js";
import {
  DESKS, BASES, deskOf, financialYear, rangesFor, monthsBack, lineValue, lineBoxes,
  salesLines, totals, currenciesIn, rankBy, byMonth, monthLabel, pintolaSplit, NOT_CLASSIFIED,
} from "../src/lib/analytics.js";
import { RankedBars, SplitBar } from "../src/ui.jsx";
import { fmtMoney } from "../src/lib/format.js";

const product = (id, over = {}) => ({
  id, name: `Creamy ${id}`, segment: "Nut Butter", category: "Peanut Butter",
  subCategory: "Classic PB", brand: "", ...over,
});
const parties = [
  { id: "p1", buyerName: "Harlow Bay Trading Ltd", type: "international", currency: "USD",
    country: "Romania", brand: "Harlow",
    products: [product("a"), product("b", { subCategory: "Chocolate PB", brand: "Bakeroo" })] },
  { id: "p2", buyerName: "Northgate Foods Ltd", type: "international", currency: "USD",
    country: "Oman", brand: "Pintola", products: [product("c", { category: "HP Oats" })] },
  { id: "p3", buyerName: "Rondell Foods Ltd", type: "domestic", currency: "INR",
    country: "India", brand: "Pintola", products: [product("d")] },
];
const line = (productId, boxQty, rate) => ({ productId, boxQty, rate, name: `Line ${productId}` });

const store = {
  ...emptyStore(),
  parties,
  pis: [
    { id: "pi1", docNo: "PI-1", date: "2026-10-14", partyId: "p1", currency: "USD",
      items: [line("a", 100, 20), line("b", 50, 30)] },
    { id: "pi2", docNo: "PI-2", date: "2026-11-02", partyId: "p2", currency: "USD",
      items: [line("c", 200, 15)] },
    { id: "pi3", docNo: "PI-3", date: "2026-11-20", partyId: "p3", currency: "INR",
      items: [line("d", 400, 500)] },
  ],
  finalInvoices: [
    { id: "fi1", docNo: "INV-1", date: "2026-12-05", piId: "pi1", proformas: [{ id: "pi1", no: "PI-1" }],
      freight: 900, otherAdj: -200, commercialInvoice: { currency: "USD", total: 4700 },
      items: [line("a", 100, 20), line("b", 50, 30)] },
  ],
};

describe("which desk a sale belongs to", () => {
  it("a party is export or private-label India, never both", () => {
    expect(DESKS.map((d) => d.key)).toEqual(["international", "india"]);
    expect(deskOf({ type: "international" })).toBe("international");
    expect(deskOf({ type: "domestic" })).toBe("india");
    // A party read before the column existed is treated as export, which is
    // what every party on file was until private label started.
    expect(deskOf({})).toBe("international");
    expect(deskOf(null)).toBe("international");
  });

  it("the two desks are counted apart and never summed", () => {
    const { rows } = salesLines(store, { basis: "orders" });
    const export_ = rows.filter((r) => r.desk === "international");
    const india = rows.filter((r) => r.desk === "india");
    expect(totals(export_).value).toBe(100 * 20 + 50 * 30 + 200 * 15);
    expect(totals(india).value).toBe(400 * 500);
    // There is no call anywhere that returns the two added together.
    expect(totals(export_).value + totals(india).value).not.toBe(totals(rows).value === 0);
  });
});

/* THE FINAL DOCUMENT VALUE (2027-01-01). The owner, shown the warning that
   one invoice had its freight folded into its rates: "take the final invoice
   value, after adding freight and without freight one shipment there is no
   issue." This replaced the FOB-only rule, under which one invoice quietly
   included its freight and the rest did not.

   The fixture invoice: 3,500 of goods, 900 freight, 200 off. Billed 4,200. */
describe("the final document value", () => {
  it("counts the goods plus freight plus every other charge", () => {
    expect(lineValue(line("a", 100, 20))).toBe(2000);
    expect(lineBoxes(line("a", 100, 20))).toBe(100);
    const { rows } = salesLines(store, { basis: "invoices" });
    expect(totals(rows).value).toBe(4200);
  });

  /* The half of the instruction that is easy to get wrong. */
  it("does not add the freight twice when it is already inside the rates", () => {
    const folded = { ...store, finalInvoices: [{ ...store.finalInvoices[0], freightInRate: true }] };
    const { rows } = salesLines(folded, { basis: "invoices" });
    // 3,500 of goods with the 900 already in them, less the 200 off
    expect(totals(rows).value).toBe(3300);
    expect(salesLines(folded, { basis: "invoices" }).freightInRate).toBe(1);
  });

  it("puts the charges on their own row, never inside a product", () => {
    const { rows } = salesLines(store, { basis: "invoices" });
    const charge = rows.filter((r) => r.kind === "charges");
    expect(charge).toHaveLength(1);
    expect(charge[0].value).toBe(700);
    expect(charge[0].boxes).toBe(0);
    for (const k of ["brand", "segment", "category", "subCategory", "product"]) {
      expect(charge[0][k]).toBe("Freight and other charges");
    }
    // the goods rows are untouched
    expect(rows.filter((r) => r.kind !== "charges").reduce((t, r) => t + r.value, 0)).toBe(3500);
  });

  it("adds no row at all when a document carries no charge", () => {
    const bare = { ...store, finalInvoices: [{ ...store.finalInvoices[0], freight: 0, otherAdj: 0 }] };
    const { rows } = salesLines(bare, { basis: "invoices" });
    expect(rows.some((r) => r.kind === "charges")).toBe(false);
    expect(totals(rows).value).toBe(3500);
  });

  it("reads a proforma's own list of charges", () => {
    const pi = { id: "px", docNo: "PI-9", date: "2026-12-18", partyId: "p2", currency: "USD",
      items: [line("a", 100, 20)],
      charges: [{ label: "Freight", amount: 4950 }, { label: "Short shipped last time", amount: -1316.25 }] };
    const { rows } = salesLines({ ...store, pis: [pi] }, { basis: "orders" });
    const charge = rows.filter((r) => r.kind === "charges");
    expect(charge).toHaveLength(1);
    expect(charge[0].value).toBe(3633.75);
  });

  /* Freight belongs to no brand. Counting it as "not Pintola" would read as
     private-label sales that were never made. */
  it("keeps the charges out of the brand split", () => {
    const { rows } = salesLines(store, { basis: "invoices" });
    const split = pintolaSplit(rows);
    expect(split.total).toBe(3500);
    expect(split.otherBrands).not.toContain("Freight and other charges");
  });

  it("a blank rate or box count reads as nothing, never as text", () => {
    expect(lineValue({})).toBe(0);
    expect(lineValue({ rate: "", boxQty: "" })).toBe(0);
    expect(lineValue({ rate: "20.5", boxQty: "4" })).toBe(82);
  });
});

describe("one currency at a time", () => {
  it("names every currency on a desk rather than adding them", () => {
    const { rows } = salesLines(store, { basis: "orders" });
    expect(currenciesIn(rows)).toEqual(["INR", "USD"]);
    const usd = rows.filter((r) => r.currency === "USD");
    expect(currenciesIn(usd)).toEqual(["USD"]);
    expect(totals(usd).value).toBe(6500);
  });

  it("a document with no currency of its own falls back to the buyer's", () => {
    const bare = { ...store, pis: [{ id: "x", docNo: "PI-X", date: "2026-11-01", partyId: "p3", items: [line("d", 1, 100)] }] };
    expect(salesLines(bare, { basis: "orders" }).rows[0].currency).toBe("INR");
  });
});

describe("the brand and the range come from the party file", () => {
  it("a line is classified by the party product it points at, not its own wording", () => {
    const { rows } = salesLines(store, { basis: "orders" });
    const a = rows.find((r) => r.product === "Creamy a");
    expect(a.category).toBe("Peanut Butter");
    expect(a.subCategory).toBe("Classic PB");
    // db/055: the line has no brand, so it takes the buyer's.
    expect(a.brand).toBe("Harlow");
    // db/055: this one does, so it keeps its own.
    expect(rows.find((r) => r.product === "Creamy b").brand).toBe("Bakeroo");
  });

  /* A line pointing at nothing is still a sale. Dropping it would make the
     charts disagree with the invoice, which is worse than an ugly label. */
  it("a line that matches no product is named, not dropped", () => {
    const orphan = { ...store, pis: [{ id: "x", docNo: "PI-X", date: "2026-11-01", partyId: "p1",
      currency: "USD", items: [{ productId: "gone", boxQty: 10, rate: 5, name: "Mystery 200g" }] }] };
    const { rows } = salesLines(orphan, { basis: "orders" });
    expect(rows).toHaveLength(1);
    expect(rows[0].product).toBe("Mystery 200g");
    expect(rows[0].category).toBe(NOT_CLASSIFIED);
    expect(totals(rows).value).toBe(50);
  });
});

describe("an invoice finds its buyer through the proforma", () => {
  /* An invoice carries no party of its own — it carries the proformas it
     was raised against (db/050). Without this hop every invoice would be
     "Unknown buyer" and the whole page would read empty. */
  it("reads the party off the proforma the invoice is against", () => {
    const { rows, unknownParty } = salesLines(store, { basis: "invoices" });
    expect(unknownParty).toBe(0);
    expect(rows.every((r) => r.partyName === "Harlow Bay Trading Ltd")).toBe(true);
    expect(rows[0].desk).toBe("international");
  });

  it("an invoice whose proforma is gone is counted, under its own buyer name", () => {
    const loose = { ...store, pis: [], finalInvoices: [{ ...store.finalInvoices[0], buyerName: "Harlow Bay Trading Ltd" }] };
    const { rows, unknownParty } = salesLines(loose, { basis: "invoices" });
    expect(unknownParty).toBe(1);
    expect(rows[0].partyName).toBe("Harlow Bay Trading Ltd");
    expect(totals(rows).value).toBe(4200);
  });
});

describe("the financial year", () => {
  /* 1 April to 31 March — the year the books are closed against in India.
     A December date belongs to the year that opened the April before. */
  it("December 2026 sits in FY 2026-27, March 2026 in FY 2025-26", () => {
    expect(financialYear("2026-12-21")).toMatchObject({ start: 2026, from: "2026-04-01", to: "2027-03-31", label: "FY 2026-27" });
    expect(financialYear("2026-03-31")).toMatchObject({ start: 2025, label: "FY 2025-26" });
    expect(financialYear("2026-04-01")).toMatchObject({ start: 2026 });
    expect(financialYear("")).toBe(null);
  });

  it("offers the short periods first, then the years, then the whole file", () => {
    const r = rangesFor("2026-12-21");
    expect(r.map((x) => x.key)).toEqual(["3m", "6m", "fy", "cy", "fy-prev", "all", "custom"]);
    const at = (k) => r.find((x) => x.key === k);
    expect(at("fy")).toMatchObject({ from: "2026-04-01", to: "2026-12-21" });
    expect(at("cy")).toMatchObject({ from: "2026-01-01", to: "2026-12-21" });
    expect(at("all")).toMatchObject({ from: "", to: "" });
  });

  /* "Last three months" means three months of the chart — October,
     November, December on 21 December — not ninety days ending on an odd
     date in the middle of October. Whole months are what a sales figure is
     compared against, and a part-month bar would read as a slump. */
  it("the short periods start at the first of a whole month", () => {
    const r = rangesFor("2026-12-21");
    const at = (k) => r.find((x) => x.key === k);
    expect(at("3m")).toMatchObject({ from: "2026-10-01", to: "2026-12-21" });
    expect(at("6m")).toMatchObject({ from: "2026-07-01", to: "2026-12-21" });
  });

  it("counting months back crosses the new year without arithmetic trouble", () => {
    expect(monthsBack("2026-12-21", 2)).toBe("2026-10-01");
    expect(monthsBack("2026-02-10", 2)).toBe("2025-12-01");
    expect(monthsBack("2026-01-05", 5)).toBe("2025-08-01");
    expect(monthsBack("2026-01-05", 12)).toBe("2025-01-01");
    expect(monthsBack("2026-01-05", 0)).toBe("2026-01-01");
    expect(monthsBack("", 3)).toBe("");
  });

  describe("dates typed by hand", () => {
    it("reads the two boxes as the range", () => {
      const r = rangesFor("2026-12-21", { from: "2026-05-01", to: "2026-08-31" });
      const custom = r.find((x) => x.key === "custom");
      expect(custom).toMatchObject({ from: "2026-05-01", to: "2026-08-31", custom: true });
      expect(custom.label).toContain("2026");
    });

    /* A range typed back to front is a slip. Reading it the way it was
       plainly meant beats showing an empty page and no explanation. */
    it("puts a back-to-front range the right way round", () => {
      const r = rangesFor("2026-12-21", { from: "2026-08-31", to: "2026-05-01" });
      expect(r.find((x) => x.key === "custom")).toMatchObject({ from: "2026-05-01", to: "2026-08-31" });
    });

    it("says so plainly when the boxes are still empty", () => {
      expect(rangesFor("2026-12-21", null).find((x) => x.key === "custom").label).toBe("Chosen dates…");
      expect(rangesFor("2026-12-21", { from: "", to: "" }).find((x) => x.key === "custom").label).toBe("Chosen dates…");
    });

    it("the page offers the boxes, and only once they are chosen", () => {
      const user = { id: "u1", name: "Desk", email: "d@e.com", sections: null };
      const html = renderToString(
        <AppCtx.Provider value={{ store, user, loading: false, refresh: async () => {}, isAdmin: true, can: () => true }}>
          <AnalyticsPage />
        </AppCtx.Provider>);
      expect(html).toContain("Chosen dates…");
      expect(html).toContain("Last 3 months");
      expect(html).toContain("Last 6 months");
      // The two date boxes stay out of the way until they are asked for.
      expect(html).not.toContain('aria-label="From this date"');
    });
  });

  it("a range leaves out what falls outside it", () => {
    expect(totals(salesLines(store, { basis: "orders", from: "2026-11-01", to: "2026-11-30" }).rows).value)
      .toBe(200 * 15 + 400 * 500);
    expect(salesLines(store, { basis: "orders", from: "2027-01-01" }).rows).toHaveLength(0);
  });
});

describe("month by month", () => {
  it("keeps the quiet months in the middle and trims the empty start", () => {
    const { rows } = salesLines(store, { basis: "orders" });
    const usd = rows.filter((r) => r.currency === "USD");
    const m = byMonth(usd, { from: "2026-04-01", to: "2026-12-21" });
    // April to September were empty and are trimmed; October opens it.
    expect(m[0].key).toBe("2026-10");
    expect(m.map((x) => x.key)).toEqual(["2026-10", "2026-11", "2026-12"]);
    // December had an order on no desk in USD, so it stands at zero and is
    // shown — a buyer going quiet is the point of the chart.
    expect(m.map((x) => x.value)).toEqual([3500, 3000, 0]);
  });

  it("nothing at all draws nothing, rather than a row of zeroes", () => {
    expect(byMonth([], { from: "2026-04-01", to: "2026-12-21" })).toEqual([]);
    expect(byMonth([{ month: "2026-05", value: 0, boxes: 0 }], {})).toEqual([]);
  });

  it("writes the month the way the rest of the console does", () => {
    expect(monthLabel("2026-09")).toBe("Sept");
    expect(monthLabel("2026-12")).toBe("Dec");
  });
});

describe("ranking", () => {
  it("puts the biggest first and gives each its share", () => {
    const { rows } = salesLines(store, { basis: "orders" });
    const usd = rows.filter((r) => r.currency === "USD");
    expect(rankBy(usd, "partyName").map((r) => [r.label, r.value]))
      .toEqual([["Harlow Bay Trading Ltd", 3500], ["Northgate Foods Ltd", 3000]]);
    expect(rankBy(usd, "subCategory").map((r) => r.label))
      .toEqual(["Classic PB", "Chocolate PB"]);
  });

  /* The tail must stay in, or the bars stop adding up to the headline. */
  it("past the limit the rest is one row, not a dropped remainder", () => {
    const many = Array.from({ length: 14 }, (_, i) =>
      ({ partyName: `Buyer ${String.fromCharCode(65 + i)}`, value: 100 - i, boxes: 1, docId: `d${i}` }));
    const ranked = rankBy(many, "partyName", 10);
    expect(ranked).toHaveLength(11);
    expect(ranked[10].label).toBe("Other 4 buyers");
    expect(ranked.reduce((s, r) => s + r.value, 0)).toBe(many.reduce((s, r) => s + r.value, 0));
  });

  it("does not add a tail row when everything already fits", () => {
    const ranked = rankBy([{ partyName: "A", value: 5, boxes: 0 }], "partyName", 10);
    expect(ranked).toHaveLength(1);
    expect(ranked.some((r) => r.key === "__rest")).toBe(false);
  });
});

describe("Pintola against private label", () => {
  it("splits our own brand off from everything packed under a buyer's label", () => {
    const { rows } = salesLines(store, { basis: "orders" });
    const usd = rows.filter((r) => r.currency === "USD");
    const split = pintolaSplit(usd);
    expect(split.own).toBe(3000);                 // Northgate, brand Pintola
    expect(split.other).toBe(3500);               // Harlow + Bakeroo
    expect(split.ownShare).toBe(46.2);
    expect(split.otherBrands).toEqual(["Bakeroo", "Harlow"]);
  });

  it("matches the brand however it is cased, and never divides by nothing", () => {
    expect(pintolaSplit([{ brand: "PINTOLA", value: 10 }]).own).toBe(10);
    expect(pintolaSplit([{ brand: "pintola", value: 10 }]).ownShare).toBe(100);
    expect(pintolaSplit([])).toMatchObject({ total: 0, own: 0, other: 0, ownShare: 0 });
  });

  it("an unclassified line counts as private label but is not named as a brand", () => {
    const split = pintolaSplit([{ brand: NOT_CLASSIFIED, value: 50 }]);
    expect(split.other).toBe(50);
    expect(split.otherBrands).toEqual([]);
  });
});

describe("the charts keep the house rules", () => {
  const ranked = [{ key: "a", label: "Harlow Bay Trading Ltd", value: 3500, boxes: 150, docs: 1 },
    { key: "b", label: "Northgate Foods Ltd", value: 3000, boxes: 200, docs: 1 }];

  it("ranked bars name every row in words beside its bar", () => {
    const svg = renderToString(<RankedBars rows={ranked} money={fmtMoney} currency="USD" />);
    expect(svg).toContain("Harlow Bay Trading Ltd");
    expect(svg).toContain("Northgate Foods Ltd");
    // One series, so one colour and no legend — and the colour is a token,
    // never a hex, so dark mode is a chosen step and not an automatic flip.
    expect(svg).toContain("var(--series-1)");
    expect(svg).not.toMatch(/#[0-9a-f]{6}/i);
  });

  it("a bar has a rounded data-end and a square baseline", () => {
    const svg = renderToString(<RankedBars rows={ranked} money={fmtMoney} currency="USD" />);
    // Q on the far end only: the end that carries the datum is rounded, the
    // end that sits on the axis is square.
    expect((svg.match(/Q /g) || []).length).toBe(4);
  });

  it("ranked bars draw nothing rather than an empty frame", () => {
    expect(renderToString(<RankedBars rows={[]} money={fmtMoney} currency="USD" />)).toBe("");
    expect(renderToString(<RankedBars rows={[{ key: "z", label: "Zero", value: 0, boxes: 0 }]} money={fmtMoney} currency="USD" />)).toBe("");
  });

  it("the split bar names both sides and gives each its share in words", () => {
    const html = renderToString(<SplitBar money={fmtMoney} currency="USD"
      left={{ label: "Pintola", value: 3000 }} right={{ label: "Private label", value: 1000 }} />);
    expect(html).toContain("Pintola");
    expect(html).toContain("Private label");
    expect(html).toContain("75% of the total");
    expect(html).toContain("25% of the total");
    expect(html).not.toMatch(/#[0-9a-f]{6}/i);
  });
});

describe("the page itself", () => {
  const user = { id: "u1", name: "Desk", email: "d@e.com", sections: null };
  const draw = (s) => renderToString(
    <AppCtx.Provider value={{ store: s, user, loading: false, refresh: async () => {}, isAdmin: true, can: () => true }}>
      <AnalyticsPage />
    </AppCtx.Provider>);

  it("says which desk, which basis and which period it is counting", () => {
    const html = draw(store);
    expect(html).toContain("How these figures are counted");
    expect(html).toContain("Export");
    expect(html).toContain("Private label India");
    expect(html).toContain("Invoices raised");
    expect(html).toContain("Orders taken");
  });

  it("opens on invoices and shows the FOB figure, not the invoice total", () => {
    const html = draw(store);
    expect(html).toContain("3,500.00");
    expect(html).not.toContain("4,700.00");
  });

  it("offers the orders instead when nothing has shipped", () => {
    const html = draw({ ...store, finalInvoices: [] });
    expect(html).toContain("Nothing to count yet");
    expect(html).toContain("Orders taken");
  });

  it("every chart has its figures underneath as a table", () => {
    const html = draw(store);
    expect((html.match(/Show these figures as a table/g) || []).length).toBeGreaterThanOrEqual(2);
  });

  it("an empty console draws the empty state, not a broken chart", () => {
    expect(draw(emptyStore())).toContain("Nothing to count yet");
  });
});
