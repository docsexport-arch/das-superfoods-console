// The Search box (⌘K) walks from the keyboard too (2026-12-19).
//
// The owner, after the buyer look-up got arrow keys: "Our last to last
// chnage not applicable every where, please see and amend it every where."
//
// Class prevented: the two search boxes in the console behaving differently
// — one you can walk with the arrows and one you cannot — and Enter opening
// a result that is past the thirty the box actually draws.
//
// Every buyer and document number below is made up.
import React from "react";
import { describe, it, expect } from "vitest";
import { renderToString } from "react-dom/server";
import { AppCtx, CommandPalette } from "../src/app.jsx";
import { emptyStore } from "../src/lib/db.js";

const sections = [
  { key: "overview", label: "Overview" },
  { key: "parties", label: "Party creation" },
  { key: "proforma", label: "Proforma invoices" },
];
const party = (id, buyerName, country) => ({ id, buyerName, country, type: "international", currency: "USD" });
const store = {
  ...emptyStore(),
  parties: [party("p1", "Romco Trading SRL", "Romania"), party("p2", "Rondell Foods Ltd", "United Kingdom")],
  pis: [{ id: "pi1", docNo: "SFPI2627EXP058", buyerName: "Romco Trading SRL", partyId: "p1", currency: "USD" }],
};
const user = { id: "u1", name: "Desk", email: "d@e.com", sections: null };

const draw = (open = true) => renderToString(
  <AppCtx.Provider value={{ store, user, loading: false, refresh: async () => {}, isAdmin: true, can: () => true }}>
    <CommandPalette open={open} onClose={() => {}} onNavigate={() => {}} sections={sections} />
  </AppCtx.Provider>);

describe("the Search box takes the same keys as the buyer look-up", () => {
  it("is a combobox over a listbox, with the first result lit", () => {
    const html = draw();
    expect(html).toContain('role="combobox"');
    expect(html).toContain('role="listbox"');
    expect(html).toContain('aria-activedescendant="palette-result-0"');
    expect(html).toMatch(/id="palette-result-0"[^>]*aria-selected="true"/);
    expect(html).toMatch(/id="palette-result-1"[^>]*aria-selected="false"/);
  });

  it("says which keys work, as the buyer look-up does", () => {
    expect(draw()).toContain("Enter to open");
  });

  /* The lit row carries the same inset terracotta bar as the buyer look-up,
     so the highlight reads the same in both places. */
  it("lights the row with a bar set inside its edge, which shifts no text", () => {
    expect(draw()).toContain("shadow-[inset_2px_0_0_var(--accent)]");
  });

  it("still finds sections, parties and documents, and draws nothing when shut", () => {
    const html = draw();
    expect(html).toContain("Party creation");
    expect(html).toContain("Romco Trading SRL");
    expect(html).toContain("SFPI2627EXP058");
    expect(draw(false)).toBe("");
  });

  /* The box draws at most thirty rows. The keys are given that same list, so
     Enter can never open a result that is not on screen. */
  it("never offers more rows than it draws", () => {
    const many = { ...store, parties: Array.from({ length: 60 }, (_, i) => party(`x${i}`, `Buyer ${i} Ltd`, "Romania")) };
    const html = renderToString(
      <AppCtx.Provider value={{ store: many, user, loading: false, refresh: async () => {}, isAdmin: true, can: () => true }}>
        <CommandPalette open onClose={() => {}} onNavigate={() => {}} sections={sections} />
      </AppCtx.Provider>);
    expect(html).toContain('id="palette-result-29"');
    expect(html).not.toContain('id="palette-result-30"');
  });
});
