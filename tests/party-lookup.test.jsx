// Looking a buyer up on the overview (2026-12-19).
//
// The owner dropped the "Awaiting shipment" and "Recent activity" panels and
// asked for a search instead: "where we can search any party and find all
// related details like, open pi, created invoice, sales graph, pending
// orders and all related details."
//
// Class prevented: a figure on this page disagreeing with the table it came
// from; dollars and rupees added together into one "invoiced to date"; an
// invoice raised against two proformas counted twice, or an invoice raised
// before db/050 missed altogether; a month the buyer bought nothing in
// quietly dropped so the chart lies about the gaps; and a buyer's orders and
// figures reachable from the front page by an account with no Parties grant.
//
// Every buyer, figure and date in this file is made up.
import React from "react";
import { describe, it, expect } from "vitest";
import { renderToString } from "react-dom/server";
import { AppCtx, Overview, PartyFinder } from "../src/app.jsx";
import { emptyStore } from "../src/lib/db.js";
import { MonthBars } from "../src/ui.jsx";
import { fmtMoney } from "../src/lib/format.js";
import { findParties, invoicesFor, monthlySales, productsShipped, partyFile, daysOpen, searchKey } from "../src/lib/party-file.js";

const party = (over = {}) => ({
  id: "p1", buyerName: "Romco Trading SRL", partyCode: "EX000006", country: "Romania",
  type: "international", currency: "USD", shipmentTerm: "FOB", ...over,
});
const pi = (over = {}) => ({
  id: "pi1", partyId: "p1", docNo: "SFPI001", date: "2026-11-02", currency: "USD",
  totalBoxes: 900, grandTotal: 30084, linkedFinalInvoiceId: null, ...over,
});
const inv = (over = {}) => ({
  id: "f1", piId: "pi1", proformas: [], docNo: "SFEXP001", date: "2026-11-20",
  packingList: { totalBoxes: 900 }, commercialInvoice: { total: 30084, currency: "USD" },
  items: [], ...over,
});

describe("finding the buyer", () => {
  const list = [party(), party({ id: "p2", buyerName: "Rendic Hermanos SA", partyCode: "EX000033", country: "Chile" })];

  it("matches on name, code or country", () => {
    expect(findParties(list, "romco").map((p) => p.id)).toEqual(["p1"]);
    expect(findParties(list, "EX000033").map((p) => p.id)).toEqual(["p2"]);
    expect(findParties(list, "chile").map((p) => p.id)).toEqual(["p2"]);
  });

  it("a name that starts with what was typed comes before one that merely contains it", () => {
    const also = [...list, party({ id: "p3", buyerName: "Old Romco Holdings", partyCode: "", country: "Italy" })];
    expect(findParties(also, "romco").map((p) => p.id)).toEqual(["p1", "p3"]);
  });

  it("one letter is not a search — the panel stays quiet", () => {
    expect(findParties(list, "r")).toEqual([]);
    expect(findParties(list, "")).toEqual([]);
    expect(findParties(list, "   ")).toEqual([]);
  });
});

/* 2026-12-19: "i am able to move points by keyboard. for select i have to
   click that" — the list under the box now takes the arrow keys. */
describe("moving through the results from the keyboard", () => {
  it("the arrows walk the list and wrap round at both ends", () => {
    expect(searchKey("ArrowDown", 0, 3)).toEqual({ cursor: 1 });
    expect(searchKey("ArrowDown", 2, 3)).toEqual({ cursor: 0 });
    expect(searchKey("ArrowUp", 0, 3)).toEqual({ cursor: 2 });
    expect(searchKey("ArrowUp", 2, 3)).toEqual({ cursor: 1 });
  });

  it("Home and End jump to the ends", () => {
    expect(searchKey("Home", 2, 3)).toEqual({ cursor: 0 });
    expect(searchKey("End", 0, 3)).toEqual({ cursor: 2 });
    expect(searchKey("PageUp", 2, 3)).toEqual({ cursor: 0 });
    expect(searchKey("PageDown", 0, 3)).toEqual({ cursor: 2 });
  });

  it("Enter opens whatever is lit, and Tab does the same", () => {
    expect(searchKey("Enter", 1, 3)).toEqual({ pick: 1 });
    expect(searchKey("Tab", 2, 3)).toEqual({ pick: 2 });
  });

  /* The list shortens as you keep typing, so the lit row can fall off the
     end before the key arrives. Enter must still open something real. */
  it("Enter past the end of a shortened list opens the last row, never nothing", () => {
    expect(searchKey("Enter", 7, 2)).toEqual({ pick: 1 });
    expect(searchKey("Enter", -1, 2)).toEqual({ pick: 0 });
  });

  it("Escape clears the box, even with nothing found", () => {
    expect(searchKey("Escape", 0, 3)).toEqual({ close: true });
    expect(searchKey("Escape", 0, 0)).toEqual({ close: true });
  });

  /* Anything else must fall through and type as normal — a buyer with a
     "p" in the name is not reachable otherwise. */
  it("an ordinary key is not the list's, and neither is an arrow with nothing found", () => {
    expect(searchKey("p", 0, 3)).toBe(null);
    expect(searchKey(" ", 0, 3)).toBe(null);
    expect(searchKey("Backspace", 0, 3)).toBe(null);
    expect(searchKey("ArrowDown", 0, 0)).toBe(null);
    expect(searchKey("Enter", 0, 0)).toBe(null);
  });
});

describe("the buyer's file", () => {
  /* db/050 lets one invoice cover several proformas, and an invoice raised
     before it carries only piId. Both must be found, and neither twice. */
  it("finds an invoice by its piId or by any proforma in its list, once", () => {
    const pis = [pi(), pi({ id: "pi2", docNo: "SFPI002" })];
    const invoices = [
      inv({ id: "old", piId: "pi1", proformas: [] }),
      inv({ id: "new", piId: "pi2", proformas: [{ id: "pi1" }, { id: "pi2" }] }),
      inv({ id: "theirs", piId: "zzz", proformas: [{ id: "zzz" }] }),
    ];
    expect(invoicesFor(party(), pis, invoices).map((f) => f.id).sort()).toEqual(["new", "old"]);
  });

  it("counts open orders and shipped boxes off the same lists the tables draw", () => {
    const store = {
      ...emptyStore(),
      pis: [pi(), pi({ id: "pi2", docNo: "SFPI002", linkedFinalInvoiceId: "f1", totalBoxes: 700, grandTotal: 34208 })],
      finalInvoices: [inv({ piId: "pi2" })],
    };
    const f = partyFile(party(), store, new Date("2026-12-19T00:00:00Z"));
    expect(f.openPis.map((p) => p.docNo)).toEqual(["SFPI001"]);
    expect(f.invoices.map((i) => i.docNo)).toEqual(["SFEXP001"]);
    const got = Object.fromEntries(f.figures.map((x) => [x.label, x.value]));
    expect(got["Open order value"]).toBe(30084);
    expect(got["Boxes on order"]).toBe(900);
    expect(got["Invoiced to date"]).toBe(30084);
    expect(got["Boxes shipped"]).toBe(900);
  });

  /* The one that matters most: two currencies are never added together. */
  it("leaves the money out when the buyer's proformas are not all in one currency", () => {
    const store = { ...emptyStore(),
      pis: [pi(), pi({ id: "pi2", currency: "INR", grandTotal: 250000 })], finalInvoices: [] };
    const labels = partyFile(party({ currency: "" }), store).figures.map((x) => x.label);
    expect(labels).not.toContain("Open order value");
    expect(labels).toContain("Boxes on order");
  });

  it("says in words where the buyer stands", () => {
    const store = { ...emptyStore(), pis: [pi()], finalInvoices: [] };
    expect(partyFile(party(), store, new Date("2026-11-12T00:00:00Z")).line)
      .toBe("1 order open · oldest waiting 10 days · nothing shipped yet.");
    expect(partyFile(party(), { ...emptyStore(), pis: [], finalInvoices: [] }).line)
      .toBe("No orders open · nothing shipped yet.");
  });

  it("counts the days an order has been waiting", () => {
    expect(daysOpen("2026-12-09", new Date("2026-12-19T06:00:00Z"))).toBe(10);
    expect(daysOpen("", new Date())).toBe(0);
  });

  it("ranks what they buy by boxes actually shipped", () => {
    const got = productsShipped([
      inv({ items: [{ name: "Creamy 340g", boxQty: 100 }, { name: "Crunchy 340g", boxQty: 400 }] }),
      inv({ id: "f2", items: [{ name: "creamy 340g", boxQty: 500 }] }),
    ]);
    expect(got).toEqual([{ name: "Creamy 340g", boxes: 600 }, { name: "Crunchy 340g", boxes: 400 }]);
  });
});

describe("the sales chart", () => {
  it("keeps a month the buyer bought nothing in, at nought", () => {
    const got = monthlySales([
      inv({ id: "a", date: "2026-09-10", commercialInvoice: { total: 1000, currency: "USD" } }),
      inv({ id: "b", date: "2026-11-20", commercialInvoice: { total: 2000, currency: "USD" } }),
    ], 3);
    // British English abbreviates September to "Sept", which is what the axis shows.
    expect(got.map((m) => [m.label, m.value])).toEqual([["Sept", 1000], ["Oct", 0], ["Nov", 2000]]);
  });

  it("adds two invoices in the same month together", () => {
    const got = monthlySales([
      inv({ id: "a", date: "2026-11-02", commercialInvoice: { total: 1000, currency: "USD" } }),
      inv({ id: "b", date: "2026-11-20", commercialInvoice: { total: 2000, currency: "USD" } }),
    ], 1);
    expect(got).toEqual([{ key: "2026-11", label: "Nov", year: 2026, value: 3000 }]);
  });

  it("a buyer with nothing shipped gets no chart at all", () => {
    expect(monthlySales([])).toEqual([]);
    expect(renderToString(<MonthBars months={[]} currency="USD" money={fmtMoney} />)).toBe("");
  });

  /* One series, so one hue and no legend; columns capped and rounded only at
     the data-end; every month readable on hover even though only two carry a
     printed figure. */
  it("is drawn to the house chart rules", () => {
    const months = monthlySales([
      inv({ id: "a", date: "2026-10-02", commercialInvoice: { total: 5000, currency: "USD" } }),
      inv({ id: "b", date: "2026-11-20", commercialInvoice: { total: 12000, currency: "USD" } }),
    ], 2);
    const svg = renderToString(<MonthBars months={months} currency="USD" money={fmtMoney} />);
    expect(svg).toContain('role="img"');
    expect(svg).toContain("Shipped value by month");
    expect(svg).toContain("var(--accent)");           // one hue, from the tokens
    expect(svg).toContain("var(--line)");             // hairline gridlines
    expect(svg).not.toContain("legend");
    expect(svg).toContain("<title>Oct 2026: $5,000.00</title>");
    expect(svg).toContain("<title>Nov 2026: $12,000.00</title>");
    expect(svg).toContain("fill-[var(--muted)]");     // axis text wears a text token
    expect(svg).not.toMatch(/#[0-9a-f]{6}/i);         // no hex in a component
  });
});

describe("the overview itself", () => {
  const admin = { id: "u1", name: "Desk Hand", email: "desk@example.com", sections: null };
  const draw = (store, user = admin) => renderToString(
    <AppCtx.Provider value={{
      store: { ...emptyStore(), ...store }, user, loading: false,
      refresh: async () => {}, isAdmin: true, can: () => true,
    }}><Overview onNavigate={() => {}} /></AppCtx.Provider>).replace(/<!-- -->/g, "");

  it("neither dropped panel survives, and the search is there instead", () => {
    const html = draw({ parties: [party()], pis: [pi()], finalInvoices: [inv()], audit: [{ id: "a1", at: "2026-12-19T06:00:00Z", action: "Signed in", user: "desk@example.com", detail: "" }] });
    expect(html).toContain("Look up a buyer");
    expect(html).not.toContain("Awaiting shipment");
    expect(html).not.toContain("Recent activity");
    expect(html).not.toContain("Signed in");
  });

  it("the box is wired up as a combobox, with the first result lit", () => {
    const html = renderToString(
      <AppCtx.Provider value={{
        store: { ...emptyStore(), parties: [party(), party({ id: "p2", buyerName: "Romco Holdings", partyCode: "EX000099", country: "Italy" })] },
        user: admin, loading: false, refresh: async () => {}, isAdmin: true, can: () => true,
      }}><PartyFinder initialQuery="romco" /></AppCtx.Provider>);
    expect(html).toContain('role="combobox"');
    expect(html).toContain('role="listbox"');
    expect(html).toContain('aria-activedescendant="buyer-match-0"');
    // The first row is the one Enter would open, and it is lit to say so.
    expect(html).toMatch(/id="buyer-match-0"[^>]*aria-selected="true"/);
    expect(html).toMatch(/id="buyer-match-1"[^>]*aria-selected="false"/);
    expect(html).toContain("Enter to open");
  });

  it("no buyer is listed until one is searched for", () => {
    const html = draw({ parties: [party()], pis: [pi()], finalInvoices: [inv()] });
    expect(html).toContain("Nothing chosen yet");
    expect(html).not.toContain("SFPI001");
    expect(html).not.toContain("Romco Trading SRL");
  });
});
