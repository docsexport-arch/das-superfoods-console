// Reading the desk in one currency (db/056, 2026-12-21).
//
// The owner: "export market value in dollars, and our some client do
// payment on INR, so give me idea for what to do, generally as in export
// department i need value in USD, for sales part. so how you convert value
// from INR to USD".
//
// This is live on the export desk, not a hypothetical. Pareli Business
// House is an EXPORT buyer billed in rupees — ₹42,71,775 on one proforma —
// while every other export buyer is billed in dollars. Ranked without
// converting, Pareli towers over everyone and the chart says the wrong
// thing about who matters.
//
// The rule these tests defend: A DOCUMENT NEVER CHANGES CURRENCY.
// Converting is a way of reading, never a rewrite, and a converted figure
// always admits it was converted.
//
// Every buyer below is made up.
import React from "react";
import { describe, it, expect } from "vitest";
import { renderToString } from "react-dom/server";
import { readFileSync } from "node:fs";
import { AppCtx, AnalyticsPage } from "../src/app.jsx";
import { emptyStore, proformaFromRow, companyFromRow } from "../src/lib/db.js";
import { PROFORMA_KEYS, COMPANY_KEYS } from "../src/lib/payloads.js";
import { EXPECTED_MIGRATION } from "../src/lib/migrations.js";
import {
  MONEY_VIEWS, rupeesPerUnit, valueIn, readIn, salesLines, totals, rankBy,
  pipeline, openOrderAges, attention, daysBetween, AGE_BUCKETS, pintolaSplit,
} from "../src/lib/analytics.js";
import { Donut, Pipeline, TwoSeriesTrend, AgeBars, BrandSplit } from "../src/ui.jsx";
import { fmtMoney } from "../src/lib/format.js";

const sql = readFileSync("db/056_one_currency_to_read_in.sql", "utf8").replace(/\r\n/g, "\n");
const RATE = 84;
const row = (over = {}) => ({ currency: "USD", exchangeRate: 0, value: 1000, ...over });

describe("which rate, and where it came from", () => {
  it("the document's own rate wins, and it means rupees per unit", () => {
    expect(rupeesPerUnit({ currency: "USD", exchangeRate: 83.2 }, RATE))
      .toEqual({ rate: 83.2, source: "document" });
  });

  /* A rupee document is its own rate by definition. This is a fact, not a
     guess, so it never leans on the standing rate. */
  it("a rupee document is always rate 1, from itself", () => {
    expect(rupeesPerUnit({ currency: "INR", exchangeRate: 0 }, RATE))
      .toEqual({ rate: 1, source: "document" });
  });

  it("the standing rate is the fallback, and is named as one", () => {
    expect(rupeesPerUnit({ currency: "USD", exchangeRate: 0 }, RATE))
      .toEqual({ rate: RATE, source: "standing" });
  });

  it("with no rate anywhere it says so rather than guessing", () => {
    expect(rupeesPerUnit({ currency: "USD", exchangeRate: 0 }, 0))
      .toEqual({ rate: 0, source: "none" });
    expect(valueIn(row({ exchangeRate: 0 }), "INR", 0)).toBe(null);
  });
});

describe("converting a figure", () => {
  it("leaves a figure alone when it is already in the currency asked for", () => {
    expect(valueIn(row(), "USD", RATE)).toBe(1000);
    expect(valueIn(row({ currency: "INR", value: 84000 }), "INR", RATE)).toBe(84000);
    // "As invoiced" never converts anything at all.
    expect(valueIn(row({ currency: "INR", value: 84000 }), "doc", RATE)).toBe(84000);
  });

  it("dollars into rupees at the document's rate", () => {
    expect(valueIn(row({ exchangeRate: 83.2 }), "INR", RATE)).toBe(83200);
  });

  it("rupees into dollars at the standing rate", () => {
    expect(valueIn(row({ currency: "INR", value: 84000, exchangeRate: 1 }), "USD", RATE)).toBe(1000);
  });

  /* The real case: Pareli at ₹42,71,775 on the export desk. Converted it is
     about $50,854 — which puts it fourth, not first. */
  it("puts the rupee buyer in its real place among the dollar buyers", () => {
    const rows = [
      { partyName: "Pareli Business House", currency: "INR", exchangeRate: 1, value: 4271775, docId: "a", boxes: 0 },
      { partyName: "Monteagle International", currency: "USD", exchangeRate: 84, value: 209683, docId: "b", boxes: 0 },
      { partyName: "Crosschannel Imports", currency: "USD", exchangeRate: 84, value: 184320, docId: "c", boxes: 0 },
    ];
    // Unconverted, the rupee buyer wrongly leads.
    expect(rankBy(rows, "partyName")[0].label).toBe("Pareli Business House");
    // Read in dollars, the order is right.
    const read = readIn(rows, "USD", RATE);
    const ranked = rankBy(read.rows, "partyName");
    expect(ranked.map((r) => r.label)).toEqual([
      "Monteagle International", "Crosschannel Imports", "Pareli Business House"]);
    expect(ranked[2].value).toBe(50854.46);
  });
});

describe("a converted figure admits it was converted", () => {
  it("counts what was converted and what leaned on the standing rate", () => {
    const read = readIn([
      row({ currency: "INR", value: 84000, exchangeRate: 1 }),
      row({ exchangeRate: 83.2 }),
      row({ exchangeRate: 0 }),
      row({ currency: "USD", exchangeRate: 84 }),
    ], "USD", RATE);
    expect(read.converted).toBe(1);   // only the rupee line changed currency
    /* Corrected 2026-12-31. This used to expect 0, which said the figure was
       exact. It is not: a rupee line's own rate is 1 — a rupee is a rupee —
       so turning those rupees into DOLLARS needs a rupees-per-dollar rate
       the document never carried, and the only one there is is the standing
       rate from Company details. It is an estimate and the page now says so. */
    expect(read.estimated).toBe(1);
    expect(read.dropped).toBe(0);
    expect(read.rows).toHaveLength(4);
  });

  it("leaves out what it cannot convert, and says how much", () => {
    const read = readIn([
      row({ currency: "INR", value: 8400, exchangeRate: 1 }),
      row({ currency: "GBP", value: 500, exchangeRate: 0 }),
    ], "USD", 0);
    expect(read.dropped).toBe(2);
    expect(read.rows).toHaveLength(0);
  });

  it("keeps what the figure was before, so the paper can still be checked", () => {
    const [out] = readIn([row({ currency: "INR", value: 84000, exchangeRate: 1 })], "USD", RATE).rows;
    expect(out.value).toBe(1000);
    expect(out.asInvoiced).toBe(84000);
    expect(out.invoicedIn).toBe("INR");
    expect(out.currency).toBe("USD");
  });

  it("offers exactly three ways to read, and as-invoiced is one of them", () => {
    expect(MONEY_VIEWS.map((v) => v.key)).toEqual(["doc", "USD", "INR"]);
  });
});

describe("db/056 itself", () => {
  it("adds the rate to the order and the standing rate to the company", () => {
    expect(sql).toContain("alter table public.proformas add column if not exists exchange_rate");
    expect(sql).toContain("alter table public.company_profile add column if not exists usd_rate");
    expect(PROFORMA_KEYS).toContain("exchangeRate");
    expect(COMPANY_KEYS).toContain("usdRate");
    expect(proformaFromRow({ exchange_rate: "83.2000" }).exchangeRate).toBe(83.2);
    expect(companyFromRow({ usd_rate: "84.0000" }).usdRate).toBe(84);
    // A row read before the column existed is 0, not undefined.
    expect(proformaFromRow({}).exchangeRate).toBe(0);
  });

  it("fills in the one rate that is a fact, and no others", () => {
    expect(sql).toContain("update public.proformas set exchange_rate = 1");
    expect(sql).toContain("where exchange_rate = 0 and currency = 'INR'");
  });

  it("a save without the key leaves the rate alone", () => {
    expect(sql).toContain("exchange_rate = case when p ? ''exchangeRate''");
    expect(sql).toContain("usd_rate = case when p ? ''usdRate''");
  });

  it("every anchored rewrite is proved before it is run", () => {
    expect(sql.match(/raise exception 'anchor \d not found'/g)).toHaveLength(4);
    expect(sql).toContain("insert into public.app_schema_migrations (id, name) values (56,");
    expect(EXPECTED_MIGRATION).toBeGreaterThanOrEqual(56);
  });

  /* The decision worth defending in writing: no live rate. */
  it("says in writing why the rate never comes from the internet", () => {
    expect(sql).toMatch(/NOT here: a live rate from the internet/);
  });
});

/* ------------------------------------------------------- the new panels */
const party = (id, name, type, currency, over = {}) =>
  ({ id, buyerName: name, type, currency, country: "Oman", brand: "Pintola",
     products: [{ id: `${id}p`, name: "Creamy 340g", segment: "Nut Butter",
       category: "Peanut Butter", subCategory: "Classic PB", brand: "" }], ...over });
const line = (productId, boxQty, rate) => ({ productId, boxQty, rate, name: "Creamy 340g" });
const store = {
  ...emptyStore(),
  company: { ...emptyStore().company, usdRate: RATE },
  parties: [party("p1", "Harlow Bay Trading Ltd", "international", "USD"),
            party("p2", "Rondell Foods Ltd", "international", "INR", { country: "India" })],
  quotations: [{ id: "q1", docNo: "Q-1", date: "2026-05-02" }, { id: "q2", docNo: "Q-2", date: "2026-06-02" }],
  pis: [
    { id: "pi1", docNo: "PI-1", date: "2026-06-14", partyId: "p1", currency: "USD",
      exchangeRate: 84, totalValue: 4000, items: [line("p1p", 200, 20)] },
    { id: "pi2", docNo: "PI-2", date: "2026-07-01", partyId: "p2", currency: "INR",
      exchangeRate: 1, totalValue: 168000, items: [line("p2p", 200, 840)] },
  ],
  finalInvoices: [
    { id: "f1", docNo: "INV-1", date: "2026-08-01", piId: "pi1", proformas: [{ id: "pi1", no: "PI-1" }],
      exchangeRate: 84, commercialInvoice: { currency: "USD", total: 4000 }, items: [line("p1p", 200, 20)] },
  ],
};

describe("the order pipeline", () => {
  it("counts quoted, ordered and invoiced, and keeps them in that order", () => {
    const stages = pipeline(store, { view: "USD", standing: RATE })("international");
    expect(stages.map((s) => s.key)).toEqual(["quoted", "ordered", "invoiced"]);
    expect(stages[0].count).toBe(2);
    expect(stages[1].count).toBe(2);
    expect(stages[1].value).toBe(6000);   // $4,000 + ₹168,000 read as $2,000
    expect(stages[2].count).toBe(1);
    expect(stages[2].value).toBe(4000);
  });

  it("a stage has no value where the documents carry none", () => {
    expect(pipeline(store, {})("international")[0].noValue).toBe(true);
  });
});

describe("orders still waiting", () => {
  /* The export desk's version of an abandoned cart: a proforma taken but
     never shipped, getting older. */
  it("buckets the open orders by age and leaves the shipped ones out", () => {
    const { buckets, open, oldest } = openOrderAges(store, { now: "2026-12-21", desk: "international", view: "USD", standing: RATE });
    expect(open).toBe(1);                      // PI-1 shipped; PI-2 did not
    expect(oldest.docNo).toBe("PI-2");
    expect(oldest.days).toBe(173);
    const over90 = buckets.find((b) => b.key === "90+");
    expect(over90.count).toBe(1);
    expect(over90.value).toBe(2000);           // ₹168,000 read in dollars
  });

  it("the buckets run youngest to oldest and the last one has no ceiling", () => {
    expect(AGE_BUCKETS.map((b) => b.key)).toEqual(["0-30", "30-60", "60-90", "90+"]);
    expect(AGE_BUCKETS[3].max).toBe(Infinity);
  });

  it("counts days plainly, and refuses a date it cannot read", () => {
    expect(daysBetween("2026-12-01", "2026-12-21")).toBe(20);
    expect(daysBetween("2026-12-21", "2026-12-01")).toBe(0);
    expect(daysBetween("", "2026-12-21")).toBe(null);
  });
});

describe("worth a look", () => {
  it("every item is a fact on file and says what to do about it", () => {
    const out = attention(store, { now: "2026-12-21", desk: "international", view: "USD", standing: RATE });
    const stale = out.find((a) => a.key === "stale");
    expect(stale.title).toContain("waited over 90 days");
    expect(stale.body).toContain("PI-2");
    expect(stale.body).toMatch(/Ship it, or close the proforma/);
  });

  it("names the documents that cannot be read in dollars from their own paper", () => {
    const noRate = { ...store, pis: [{ ...store.pis[0], exchangeRate: 0 }] };
    const out = attention(noRate, { now: "2026-12-21", desk: "international" });
    expect(out.some((a) => a.key === "no-rate")).toBe(true);
  });

  it("says nothing when there is nothing to say", () => {
    expect(attention(emptyStore(), { now: "2026-12-21" })).toEqual([]);
  });
});

describe("the new charts keep the house rules", () => {
  const parts = [{ key: "a", label: "Peanut Butter", value: 6000 }, { key: "b", label: "HP Oats", value: 2000 }];

  it("the ring names each part in words and carries the total in the hole", () => {
    const html = renderToString(<Donut parts={parts} total={8000} totalLabel="USD" money={fmtMoney} currency="USD" />);
    expect(html).toContain("Peanut Butter");
    expect(html).toContain("HP Oats");
    expect(html).toContain("75%");
    expect(html).toContain("USD");
  });

  it("the two-series trend draws one axis, never two", () => {
    const months = [{ key: "2026-06", label: "Jun", year: "26", a: 4000, b: 0 },
      { key: "2026-07", label: "Jul", year: "26", a: 2000, b: 4000 }];
    const html = renderToString(<TwoSeriesTrend months={months} names={["Ordered", "Invoiced"]} money={fmtMoney} currency="USD" />);
    expect(html).toContain("Ordered");
    expect(html).toContain("Invoiced");
    // Two series, so a legend is present — identity is never colour alone.
    expect(html).toContain("var(--series-1)");
    expect(html).toContain("var(--series-2)");
    expect(html).not.toMatch(/#[0-9a-f]{6}/i);
  });

  it("the pipeline shows what share of each stage survived", () => {
    const html = renderToString(<Pipeline money={fmtMoney} currency="USD" stages={[
      { key: "a", label: "Ordered", count: 4, value: 1000 },
      { key: "b", label: "Invoiced", count: 2, value: 400 }]} />);
    expect(html).toContain("1. Ordered");
    expect(html).toContain("2. Invoiced");
    expect(html).toContain("40%");
  });

  it("every new chart draws nothing rather than an empty frame", () => {
    expect(renderToString(<Donut parts={[]} money={fmtMoney} currency="USD" totalLabel="USD" />)).toBe("");
    expect(renderToString(<Pipeline stages={[]} money={fmtMoney} currency="USD" />)).toBe("");
    expect(renderToString(<TwoSeriesTrend months={[]} names={["a", "b"]} money={fmtMoney} currency="USD" />)).toBe("");
    expect(renderToString(<AgeBars buckets={[]} money={fmtMoney} currency="USD" />)).toBe("");
  });
});

describe("the page reads the desk in one money", () => {
  const user = { id: "u1", name: "Desk", email: "d@e.com", sections: null };
  const draw = (s) => renderToString(
    <AppCtx.Provider value={{ store: s, user, loading: false, refresh: async () => {}, isAdmin: true, can: () => true }}>
      <AnalyticsPage />
    </AppCtx.Provider>);

  /* 2026-12-31. The owner: "Remove the Marked USD and INR option from
     this." The switch offering dollars / rupees / each document in its own
     money is gone. The DESK decides: export sells abroad and is read in
     dollars, private-label India sells in India and is read in rupees.
     Nobody can put the export desk into rupees by accident, and the "each
     in its own currency" reading — which could only ever show one currency
     at a time — is the thing the rate list (db/057) was built to replace. */
  it("reads the export desk in dollars, with no switch to read it otherwise", () => {
    const html = draw(store);
    expect(html).toContain("read in USD");
    expect(html).not.toContain("All in USD");
    expect(html).not.toContain("As invoiced");
    expect(html).not.toContain("All in INR");
    expect(html).not.toContain("Which currency to read in");
  });

  it("reads private-label India in rupees, by the same rule", () => {
    const src = readFileSync(new URL("../src/app.jsx", import.meta.url), "utf8");
    const page = src.slice(src.indexOf("function AnalyticsPage()"), src.indexOf("function CurrencyNote("));
    expect(page).toContain('const view = desk === "india" ? "INR" : "USD";');
    // nothing on this page can set it: there is no setter left to call
    expect(page).not.toContain("setView(");
  });

  it("says in writing that the rate comes from the document, not the internet", () => {
    expect(draw(store)).toMatch(/never from the internet/);
  });

  /* 2026-12-31. The owner marked two tiles and said "remove this marked
     values", then "in pintola share cell, add apportion with private and
     pintola share and showing %". Average order was the shipped value
     divided by the invoice count, which says little when one shipment can
     be ten times another; boxes counted cartons across products of
     different sizes, so it added nothing the value did not already say. */
  it("carries four tiles, without average order or boxes", () => {
    const html = draw(store);
    expect(html).not.toContain("Average order");
    // "Boxes" is still a column head in the tables below; it is the TILE
    // that is gone, so look for the tile's own markup.
    const tiles = html.slice(0, html.indexOf("Orders against invoices"));
    expect(tiles).not.toContain(">Boxes<");
    for (const tile of ["Shipped value", "Buyers", "Open orders", ">Pintola<", ">Private label<"]) {
      expect(html).toContain(tile);
    }
    // four tiles sit four across, not three and a gap
    expect(html).toContain("lg:grid-cols-4");
  });

  it("shows both sides of the split, each with its own percentage", () => {
    const html = draw(store);
    expect(html).toMatch(/>\d+(\.\d+)?%</);
    expect(html).not.toContain("rest is private label");
  });

  /* The owner drew it on paper: each brand name over its own percentage
     over its own money, with a rule down the middle. Two columns, not one
     heading and a pair of bare figures — nobody should have to work out
     which money belongs to which share. */
  it("gives each brand its own column, split by a full-height rule", () => {
    const html = draw(store);
    expect(html).toContain(">Pintola<");
    expect(html).toContain(">Private label<");
    expect(html).toContain("border-l border-[var(--rule)] pl-4");
    expect(html).toContain("grid grid-cols-2");
  });

  it("carries the panels the owner asked for", () => {
    const html = draw(store);
    for (const panel of ["The order pipeline", "Orders against invoices", "Where the range sits",
      "Where the goods went", "Orders still waiting", "Worth a look", "Pintola against private label"]) {
      expect(html).toContain(panel);
    }
  });
});

/* The two shares are printed side by side now, so they have to add up on
   screen. Rounding each from the raw total can print 33.3% and 66.8%. */
describe("the Pintola split adds up", () => {
  const line = (brand, value) => ({ brand, value });

  it("gives both shares, and they come to a hundred", () => {
    const s = pintolaSplit([line("Pintola", 2), line("Puregro", 1)]);
    expect(s.ownShare).toBe(66.7);
    expect(s.otherShare).toBe(33.3);
    expect(s.ownShare + s.otherShare).toBe(100);
  });

  it("holds at a third and two thirds, where naive rounding breaks", () => {
    const s = pintolaSplit([line("Pintola", 1), line("Bakeroo", 2)]);
    expect(s.ownShare + s.otherShare).toBe(100);
  });

  it("is all Pintola when nothing else sold", () => {
    const s = pintolaSplit([line("Pintola", 500)]);
    expect(s.ownShare).toBe(100);
    expect(s.otherShare).toBe(0);
  });

  it("is all private label when no Pintola sold", () => {
    const s = pintolaSplit([line("Puregro", 500)]);
    expect(s.ownShare).toBe(0);
    expect(s.otherShare).toBe(100);
  });

  it("says nothing rather than guessing when there are no sales", () => {
    const s = pintolaSplit([]);
    expect(s.ownShare).toBe(0);
    expect(s.otherShare).toBe(0);
  });

  it("keeps the money behind each share", () => {
    const s = pintolaSplit([line("Pintola", 70000), line("Puregro", 30000)]);
    expect(s.own).toBe(70000);
    expect(s.other).toBe(30000);
  });
});

/* The tile the owner drew (2026-12-31): two columns, each a brand over its
   own percentage over its own money, with a rule down the middle. */
describe("the brand tile has two halves", () => {
  const draw = (sides) => renderToString(<BrandSplit sides={sides} />);
  const both = [
    { name: "Pintola", share: "82.3%", money: "$71,344.16" },
    { name: "Private label", share: "17.7%", money: "$15,389.61" },
  ];

  it("keeps each brand's figure beside its own money", () => {
    const html = draw(both);
    const left = html.slice(0, html.indexOf("Private label"));
    expect(left).toContain("82.3%");
    expect(left).toContain("$71,344.16");
    expect(left).not.toContain("17.7%");
  });

  it("draws the rule on the second column only, so it sits between them", () => {
    const html = draw(both);
    expect((html.match(/border-l border-\[var\(--rule\)\]/g) || []).length).toBe(1);
  });

  it("holds its shape when a share is nothing at all", () => {
    const html = draw([
      { name: "Pintola", share: "100%", money: "$46,231.32" },
      { name: "Private label", share: "0%", money: "$0.00" },
    ]);
    expect(html).toContain("100%");
    expect(html).toContain("0%");
    expect(html).toContain("$0.00");
  });

  it("truncates a long name rather than breaking the two columns", () => {
    const html = draw(both);
    expect((html.match(/truncate/g) || []).length).toBe(4);
    expect(html).toContain('title="Pintola"');
  });

  it("draws nothing when given nothing", () => {
    expect(draw([])).toBe('<div class="grid grid-cols-2"></div>');
  });
});
