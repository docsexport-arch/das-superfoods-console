// What can be invoiced sits in a band across the top of the Invoice page
// (decisions/061): at most three tiles, then a tile counting the rest, and
// "Show all" opens every one of them as a list. Class prevented: a queue that
// grows the page until the invoices are off the screen; a proforma waiting
// out of sight with nothing saying how many there are; a draft someone
// started being ranked below work nobody has touched; a band still sitting
// there when nothing is waiting.
import React from "react";
import { describe, it, expect } from "vitest";
import { renderToString } from "react-dom/server";
import { AppCtx, WaitingBand } from "../src/app.jsx";
import { emptyStore } from "../src/lib/db.js";
import { waitingText, daysSince } from "../src/lib/format.js";

const admin = { id: "u1", name: "Sai Admin", email: "docs.export@dasfoodindia.com", role: "admin", active: true, sections: [] };
const pi = (n, date, over = {}) => ({
  id: `p${n}`, docNo: `PI/25-26/0${n}`, date, type: "international", currency: "USD",
  buyerName: `Buyer ${n}`, grandTotal: 1000 * n, totalBoxes: 100 * n, linkedFinalInvoiceId: null, ...over,
});
// Raised on different days: 01 is the oldest, 06 the newest.
const many = [
  pi(1, "2026-10-01"), pi(2, "2026-10-08"), pi(3, "2026-10-15"),
  pi(4, "2026-11-02"), pi(5, "2026-11-20"), pi(6, "2026-11-28"),
];
const draft = { id: "d1", kind: "shipment", refId: "p6", title: "Buyer 6", savedBy: "docs.export@dasfoodindia.com", updatedAt: "2026-11-29T05:30:00Z", payload: {} };

const draw = (node) => renderToString(
  <AppCtx.Provider value={{ store: { ...emptyStore(), users: [admin] }, user: admin, loading: false, refresh: async () => {}, isAdmin: true, can: () => true }}>
    {node}
  </AppCtx.Provider>).replace(/<!-- -->/g, "");
const band = (openPis, props = {}) => draw(
  <WaitingBand openPis={openPis} draftFor={() => null} onOpen={() => {}} onDiscard={() => {}}
    confirmDraftId={null} onConfirmDraft={() => {}} {...props} />);

describe("how long something has waited", () => {
  const now = new Date("2026-12-11T06:00:00Z");
  it("is counted in whole days, in words", () => {
    expect(waitingText("2026-11-07", now)).toBe("waiting 34 days");
    expect(waitingText("2026-12-10", now)).toBe("waiting 1 day");
    expect(waitingText("2026-12-11", now)).toBe("raised today");
  });

  it("a date in the future has not waited, and no date says nothing at all", () => {
    expect(waitingText("2027-01-01", now)).toBe("raised today");
    expect(waitingText("", now)).toBe("");
    expect(daysSince("not a date", now)).toBe(null);
  });
});

describe("three or fewer waiting", () => {
  const html = band(many.slice(0, 2));

  it("one tile each, and nothing counting a remainder", () => {
    expect(html).toContain("Waiting to be invoiced");
    expect(html).toContain("Buyer 1");
    expect(html).toContain("Buyer 2");
    expect(html).not.toContain("more waiting");
    expect(html).not.toContain("Show all");
  });

  it("each tile carries the value, the boxes and how long it has waited", () => {
    expect(html).toContain("$1,000.00");
    expect(html).toContain("100 boxes");
    expect(html).toMatch(/waiting \d+ days|raised today|waiting 1 day/);
    expect(html).toContain("Create invoice");
  });

  it("the band can be folded away, and says how many it is hiding", () => {
    expect(html).toContain("Hide");
    expect(band(many.slice(0, 2), { initialView: "hidden" })).toContain("Show 2");
    expect(band(many.slice(0, 2), { initialView: "hidden" })).not.toContain("Buyer 1");
  });
});

describe("more than three waiting", () => {
  const html = band(many);

  it("three tiles, then one tile counting the rest", () => {
    expect(html).toContain("+3");
    expect(html).toContain("more waiting");
    expect(html).toContain("Show all 6");
  });

  it("the three shown are the ones that have waited longest", () => {
    for (const name of ["Buyer 1", "Buyer 2", "Buyer 3"]) expect(html, name).toContain(name);
    for (const name of ["Buyer 4", "Buyer 5", "Buyer 6"]) expect(html, name).not.toContain(name);
  });

  it("a draft comes first, however new it is — someone has already started it", () => {
    const withDraft = draw(
      <WaitingBand openPis={many} draftFor={(id) => (id === "p6" ? draft : null)} onOpen={() => {}} onDiscard={() => {}}
        confirmDraftId={null} onConfirmDraft={() => {}} />);
    expect(withDraft).toContain("Buyer 6");                 // newest, but it has a draft
    expect(withDraft).not.toContain("Buyer 3");             // pushed into the "+3 more"
    expect(withDraft).toContain("Continue draft");
    expect(withDraft).toContain("Draft saved by docs.export@dasfoodindia.com");
    expect(withDraft.indexOf("Buyer 6")).toBeLessThan(withDraft.indexOf("Buyer 1"));
  });
});

describe("Show all — the band as a list", () => {
  const html = band(many, { initialView: "list" });

  it("every one of them, with its own search box and the way back", () => {
    for (const n of [1, 2, 3, 4, 5, 6]) expect(html, `Buyer ${n}`).toContain(`Buyer ${n}`);
    expect(html).toContain('aria-label="Find a proforma waiting to be invoiced"');
    expect(html).toContain("Show fewer");
  });

  it("it scrolls inside itself, so the invoices below are never pushed away", () => {
    const eight = [...many, pi(7, "2026-12-01"), pi(8, "2026-12-03")];
    const long = band(eight, { initialView: "list" });
    expect(long).toContain("overflow-y-auto");
    expect(long).toContain("max-h-[22rem]");
    expect(long).toContain("8 of 8 · scroll for the rest");
  });

  it("with six or fewer there is nothing to scroll for and it says nothing", () => {
    expect(html).not.toContain("scroll for the rest");
    expect(band(many.slice(0, 4), { initialView: "list" })).not.toContain("scroll for the rest");
  });

  it("each row offers the same action as its tile", () => {
    expect(html.match(/Create invoice/g)).toHaveLength(6);
  });
});

describe("nothing waiting", () => {
  it("there is no band at all — not a heading, not an empty box", () => {
    expect(band([])).toBe("");
  });
});
