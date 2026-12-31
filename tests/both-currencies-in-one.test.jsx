// Both currencies in one graph (2026-12-31).
//
// The owner: "in analytics part can we show both INR and USD in single
// graph. I want to merge it, no need to shows in different."
//
// The merge is the conversion, which already existed; what is new is that
// a column now SHOWS where its figure came from, so "merged" can be read
// rather than taken on trust. Class prevented: a second scale creeping onto
// the chart (the one chart mistake that lets either currency be slid until
// it tells whatever story was wanted); a colour carrying a meaning that is
// written down nowhere; and rupees added to dollars anywhere at all.
//
// Every buyer and figure in this file is made up.
import React from "react";
import { describe, it, expect } from "vitest";
import { renderToString } from "react-dom/server";
import { readFileSync } from "node:fs";
import { byMonth, billedIn, readIn } from "../src/lib/analytics.js";
import { MonthBars, BilledKey } from "../src/ui.jsx";
import { fmtMoney } from "../src/lib/format.js";

const row = (over = {}) => ({
  month: "2026-11", value: 1000, boxes: 10, currency: "USD", exchangeRate: 90,
  partyId: "p1", docId: "d1", desk: "international", ...over });

const draw = (el) => renderToString(el);
const bars = (months, billed, reading = "USD") =>
  draw(<MonthBars months={months} currency={reading} money={fmtMoney} billed={billed} />);

describe("a month knows what it was billed in", () => {
  it("adds up to one figure, with the parts underneath it", () => {
    const read = readIn([
      row({ value: 1000 }),
      row({ value: 18000, currency: "INR", exchangeRate: 1 }),
    ], "USD", 90);
    const [m] = byMonth(read.rows, { from: "2026-11-01", to: "2026-11-30" });
    expect(m.value).toBe(1200);                       // 1000 + 18000/90
    expect(m.parts).toEqual({ USD: 1000, INR: 200 });
    // The parts are the figure, never more and never less.
    expect(Object.values(m.parts).reduce((a, b) => a + b, 0)).toBe(m.value);
  });

  it("names the currency being read first, then the rest, by name not by size", () => {
    const read = readIn([
      row({ value: 10, currency: "INR", exchangeRate: 1 }),
      row({ value: 9000 }),
    ], "USD", 90);
    const months = byMonth(read.rows, { from: "2026-11-01", to: "2026-11-30" });
    // INR is the smaller part and still comes second: order is fixed by the
    // currency being read, so a filter cannot repaint the colours.
    expect(billedIn(months, "USD")).toEqual(["USD", "INR"]);
    expect(billedIn(months, "INR")).toEqual(["INR", "USD"]);
  });

  it("says one currency when the desk only bills in one", () => {
    const read = readIn([row(), row({ value: 500 })], "USD", 90);
    const months = byMonth(read.rows, { from: "2026-11-01", to: "2026-11-30" });
    expect(billedIn(months, "USD")).toEqual(["USD"]);
  });

  it("counts a month with no sales as a month, not a gap", () => {
    const read = readIn([row({ month: "2026-11" }), row({ month: "2027-01" })], "USD", 90);
    const months = byMonth(read.rows, { from: "2026-11-01", to: "2027-01-31" });
    expect(months.map((m) => m.key)).toEqual(["2026-11", "2026-12", "2027-01"]);
    expect(months[1].value).toBe(0);
    expect(months[1].parts).toEqual({});
  });

  /* Reading "as invoiced" converts nothing, so a month is whatever single
     currency the page has been narrowed to. */
  it("holds the billing currency even when nothing was converted", () => {
    const read = readIn([row({ currency: "INR", value: 500 })], "doc", 0);
    const [m] = byMonth(read.rows, { from: "2026-11-01", to: "2026-11-30" });
    expect(m.parts).toEqual({ INR: 500 });
  });
});

describe("the chart", () => {
  const read = readIn([
    row({ value: 1000 }),
    row({ value: 18000, currency: "INR", exchangeRate: 1 }),
  ], "USD", 90);
  const months = byMonth(read.rows, { from: "2026-11-01", to: "2026-11-30" });
  const billed = billedIn(months, "USD");

  it("stacks one column, not two bars side by side", () => {
    const html = bars(months, billed);
    // One column: one rounded data-end, and the segment below it square.
    expect((html.match(/<path /g) || []).length).toBe(1);
    expect((html.match(/<rect /g) || []).length).toBe(1);
  });

  it("names every segment and its figure in words, for a pointer", () => {
    const html = bars(months, billed);
    expect(html).toContain("billed in USD: $1,000.00");
    expect(html).toContain("billed in INR: $200.00");
  });

  it("gives each currency its own colour, in the validated order", () => {
    const html = bars(months, billed);
    expect(html).toContain("var(--series-1)");
    expect(html).toContain("var(--series-2)");
  });

  /* One currency must look exactly like the chart that was there before:
     the house colour, one column, no legend. */
  it("is unchanged when there is only one currency", () => {
    const one = byMonth(readIn([row()], "USD", 90).rows, { from: "2026-11-01", to: "2026-11-30" });
    const html = bars(one, billedIn(one, "USD"));
    expect(html).toContain('fill="var(--accent)"');
    expect(html).not.toContain("var(--series-2)");
    expect(html).not.toContain("billed in");
  });

  it("draws one scale and one baseline, never a second axis", () => {
    const src = readFileSync(new URL("../src/ui.jsx", import.meta.url), "utf8");
    const body = src.slice(src.indexOf("export function MonthBars"), src.indexOf("export function BilledKey"));
    // One y() and one top: a second scale would need a second of each.
    expect((body.match(/const top = /g) || []).length).toBe(1);
    expect((body.match(/const y = /g) || []).length).toBe(1);
  });
});

describe("the key", () => {
  it("says which colour is which currency, and that the total is the column", () => {
    const html = draw(<BilledKey billed={["USD", "INR"]} reading="USD" />);
    expect(html).toContain("Billed in USD");
    expect(html).toContain("Billed in INR, converted");
    expect(html).toContain("One column, one total, read in USD");
  });

  /* One series needs no legend — the figures are named in the table under
     every chart whatever the colours do. */
  it("stays away when there is nothing to tell apart", () => {
    expect(draw(<BilledKey billed={["USD"]} reading="USD" />)).toBe("");
    expect(draw(<BilledKey billed={[]} reading="USD" />)).toBe("");
  });
});

describe("what the missing rate costs, said in money", () => {
  it("reports what was left out in the currency it was billed in", () => {
    const read = readIn([
      row({ value: 1000 }),
      row({ value: 4451775, currency: "INR", exchangeRate: 1 }),
    ], "USD", 0);                                     // no standing rate typed
    expect(read.dropped).toBe(1);
    expect(read.droppedBy).toEqual({ INR: 4451775 });
    // and never a rupee figure added to a dollar one
    expect(read.rows.map((r) => r.value)).toEqual([1000]);
  });

  it("leaves nothing out once the standing rate is there", () => {
    const read = readIn([
      row({ value: 1000 }),
      row({ value: 4451775, currency: "INR", exchangeRate: 1 }),
    ], "USD", 90);
    expect(read.dropped).toBe(0);
    expect(read.droppedBy).toEqual({});
    /* The rupee line leaned on the standing rate to become dollars — its
       own paperwork never carried a rupees-per-dollar rate — so it is
       counted as an estimate and said so on the page. */
    expect(read.estimated).toBe(1);
  });

  it("says it in money on the page, not only as a count of lines", () => {
    const src = readFileSync(new URL("../src/app.jsx", import.meta.url), "utf8");
    const note = src.slice(src.indexOf("function CurrencyNote"), src.indexOf("function MonthTable"));
    expect(note).toContain("read.droppedBy");
    expect(note).toContain("fmtMoney(v, c)");
    /* Since db/057 the cure is a row on the rate list, so the line offers
       the way there rather than only naming the problem. */
    expect(note).toContain('onGo("company")');
    expect(note).toContain("Company details");
  });

  /* 2026-12-31. The owner, on the panel that reported a clean conversion:
     "remove this also, no need to show there." Nothing is said when every
     line converted — but a figure that is quietly missing a sale still
     says so, because that is a wrong total, not an explanation. */
  it("says nothing at all when every line converted", () => {
    const src = readFileSync(new URL("../src/app.jsx", import.meta.url), "utf8");
    const note = src.slice(src.indexOf("function CurrencyNote"), src.indexOf("function MonthTable"));
    expect(note).toContain("if (!read.dropped) return null;");
    expect(note).not.toContain("were converted into");
    expect(note).not.toContain("never from the internet");
    expect(note).not.toContain("customs rate for their own document date");
    expect(note).not.toContain("standing rate of");
  });
});
