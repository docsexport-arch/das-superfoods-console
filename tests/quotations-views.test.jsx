// The Quotations section opens on the list of quotations raised (decisions/058),
// with export, filter and column controls over the table and "New quotation"
// at the right. The form is a screen of its own, with a rail beside it.
// Class prevented: the section opening on a form instead of the work already
// done; a quotation that cannot be found, downloaded, edited or removed; the
// controls losing their spoken names; the two screens not being separate
// places, so Back cannot move between them.
import React from "react";
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { renderToString } from "react-dom/server";
import { AppCtx, QuotationsPage } from "../src/app.jsx";
import { emptyStore, quotationFromRow } from "../src/lib/db.js";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const appSource = readFileSync(join(ROOT, "src", "app.jsx"), "utf8").replace(/\r\n/g, "\n");
const page = appSource.slice(appSource.indexOf("function QuotationsPage("), appSource.indexOf("function DraftList("));

const row = (id, no, buyer, over = {}) => quotationFromRow({
  id, doc_no: no, doc_date: "2026-10-10", party_id: null, buyer_name: buyer, buyer_address: "", country: "Canada",
  shipment_term: "FOB", payment_term: "100% advance", igst: false, igst_rate: 0, total_value: 50, igst_amount: 0, grand_total: 50,
  currency: "USD", terms: "", items: [{ id: "a", product: "Sample product", hsn: "", boxQty: 10, boxRate: 5 }], updated_at: "2026-10-10T06:00:00Z", ...over,
});
const q1 = row("q1", "SFPI2627EXP123", "Sample Importers Inc.");
const q2 = row("q2", "DS-QUO-2026-0003", "Another Buyer LLC", { currency: "INR", country: "India" });

const admin = { id: "u1", name: "Sai Admin", email: "docs.export@dasfoodindia.com", role: "admin", active: true, sections: [] };
const draw = (node, quotations = [q1, q2], ctx = {}) => renderToString(
  <AppCtx.Provider value={{
    store: { ...emptyStore(), quotations, users: [admin] }, user: admin, loading: false, refresh: async () => {}, isAdmin: true, can: () => true, ...ctx,
  }}>{node}</AppCtx.Provider>).replace(/<!-- -->/g, "");

describe("the Quotations section opens on the quotations already raised", () => {
  const html = draw(<QuotationsPage />);

  it("lists every quotation with its number, buyer and value", () => {
    expect(html).toContain(">Quotations</h1>");
    for (const s of ["SFPI2627EXP123", "Sample Importers Inc.", "DS-QUO-2026-0003", "Another Buyer LLC", ">US$ 50.00</td>", ">₹ 50.00</td>"]) {
      expect(html, s).toContain(s);
    }
  });

  it("each can be downloaded as PDF or Word, edited, or deleted", () => {
    for (const no of ["SFPI2627EXP123", "DS-QUO-2026-0003"]) {
      for (const what of [`Download ${no} as PDF`, `Download ${no} as Word`, `Edit ${no}`, `Delete ${no}`]) {
        expect(html, what).toContain(`aria-label="${what}"`);
      }
    }
  });

  it("no creation form stands in front of the list", () => {
    for (const s of ["Quotation no.", "Create quotation", "Clear form", "Add product line"]) expect(html, s).not.toContain(s);
  });

  it("says how many there are, and offers a new one", () => {
    expect(html).toContain("2 quotations");
    expect(html).toMatch(/<button[^>]*>\s*<svg[\s\S]*?<\/svg>\s*New quotation<\/button>/);
  });

  it("with none raised yet it says what to do", () => {
    expect(draw(<QuotationsPage />, [])).toContain("starts the first one");
  });
});

describe("the three controls over the table", () => {
  const html = draw(<QuotationsPage />);

  it("export, filter and columns are buttons that say what they are", () => {
    for (const label of ["Export data", "Filter", "Configure columns"]) {
      expect(html, label).toContain(`aria-label="${label}"`);
      expect(html, label).toContain(`title="${label}"`);
    }
    // Each starts shut.
    expect(html.match(/aria-expanded="false"/g).length).toBeGreaterThanOrEqual(3);
  });

  it("export offers all, a month or a date range, and downloads what it counts", () => {
    for (const s of ["Export to Excel", "By month", "By date", "Download Excel", "every date"]) expect(html, s).toContain(s);
    expect(page).toContain('await exportExcel("quotations", excelColumns, forExport)');
    expect(page).toContain('logExport({ section: "quotations"');
    expect(page).toContain("const forExport = rowsInRange(store.quotations, range, (q) => q.date);");
  });

  it("the filter searches the buyer and the number, and offers the countries on file", () => {
    expect(html).toContain("Buyer or quotation no.");
    expect(html).toContain("Any country");
    for (const country of ["Canada", "India"]) expect(html, country).toContain(`<option value="${country}">${country}</option>`);
    expect(html).toContain("Raised from");
    expect(page).toContain("const rows = filterRows(store.quotations, filter, fields);");
    expect(page).toContain("search: (q) => [q.docNo, q.buyerName, q.country, q.shipmentTerm, q.paymentTerm],");
  });

  it("the columns panel lists every column, with the two that cannot be switched off", () => {
    for (const s of ["Columns", "Payment term", "Currency", "IGST", "Reset to the usual seven"]) expect(html, s).toContain(s);
    expect(html).toContain("Document (always)");
    expect(html).toContain("Buyer (always)");
    expect(page).toContain('const chooseColumns = (keys) => { setColumns(keys); writeColumns("quotations", keys); };');
  });

  it("the table starts on the usual seven columns — the rest stay off until they are ticked", () => {
    const head = html.slice(html.indexOf("<thead"), html.indexOf("</thead>"));
    for (const h of ["Document", "Date", "Buyer", "Country", "Shipment term", "Boxes", "Grand total", "Actions"]) {
      expect(head, h).toContain(`>${h}</th>`);
    }
    for (const h of ["Payment term", "Currency", "IGST", "Total"]) expect(head, h).not.toContain(`>${h}</th>`);
  });
});

describe("New quotation — the form on a screen of its own", () => {
  const html = draw(<QuotationsPage initialView="create" />);

  it("shows the form and nothing of the list", () => {
    for (const s of ["New quotation", "Quotation no.", "Buyer name", "Currency", "Add product line", "Add another term", "Create quotation"]) expect(html, s).toContain(s);
    for (const s of ["SFPI2627EXP123", "Another Buyer LLC", "Export data", "Configure columns"]) expect(html, s).not.toContain(s);
  });

  it("the way back to the list says how many are there", () => {
    expect(html).toMatch(/All quotations<span[^>]*aria-label="2 made"[^>]*>2<\/span>/);
    expect(draw(<QuotationsPage initialView="create" />, [])).toMatch(/aria-label="0 made"/);
  });

  it("the rail beside it carries the figures and both buttons", () => {
    for (const s of ["This quotation", "Product lines", "Boxes", "Grand total", "Create quotation", "Clear form"]) expect(html, s).toContain(s);
    expect(html).toContain("The number is taken at that moment.");
    expect(html).not.toMatch(/<button[^>]*>Cancel<\/button>/);
  });
});

describe("the two screens are two places", () => {
  it("the address decides: #/quotations is the list, #/quotations/new is the form", () => {
    const at = (view) => draw(<QuotationsPage />, [q1, q2], { route: { section: "quotations", view }, navigate: () => {} });
    expect(at("")).toContain("SFPI2627EXP123");
    expect(at("")).not.toContain("Create quotation");
    expect(at("new")).toContain("Create quotation");
    expect(at("new")).not.toContain("SFPI2627EXP123");
    // an address written down before the rebuild, and anything unknown, opens the list
    expect(at("list")).toContain("SFPI2627EXP123");
    expect(at("nonsense")).toContain("SFPI2627EXP123");
  });

  it("moving between them goes through the address, so Back returns", () => {
    expect(page).toContain('const setView = (next) => (routed ? navigate("quotations", next === "create" ? "new" : "") : setLocalView(next));');
  });

  it("arriving at either screen starts it clean: no half-open edit, no question waiting, no old message", () => {
    expect(page).toMatch(/arrivedAt\.current = view;\s+setEditingId\(null\); setConfirmId\(null\); setPageError\(""\); setNotice\(""\);/);
  });
});

describe("after creating or changing a quotation", () => {
  it("creating says which number it was given and where it went, and clears the form", () => {
    expect(page).toContain("made = await call(\"save_quotation\",");
    expect(page).toContain("if (!message) done((made && made.doc_no) || typed, payload);");
    expect(page).toContain("was created. It is now under`, true);");
    expect(page).toContain("setFormKey((k) => k + 1);");
    expect(page).toContain("{notice.toList && <React.Fragment> <button onClick={() => show(\"list\")} className=\"underline\">All quotations</button>.</React.Fragment>}");
  });

  it("editing happens on the list screen, and says so when saved", () => {
    expect(page).toContain("{view === \"list\" && editing && (");
    expect(page).toContain("setEditingId(null); setNotice(`Quotation ${docNo} was updated.`);");
  });

  it("deleting still asks first, and says so when done", () => {
    expect(page).toContain("<button onClick={() => remove(q)} className=\"text-xs text-[var(--status-danger)]\">Confirm</button>");
    expect(page).toContain("was removed from the list.");
  });

  it("a filter that hides everything says so instead of looking empty", () => {
    expect(page).toContain("No quotation matches the filter. Clear it to see them all.");
  });
});
