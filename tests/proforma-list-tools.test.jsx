// The proforma list carries the same three controls as the quotation list
// (decisions/059): export by month or date range, a filter, and a column
// chooser. Class prevented: the two lists drifting into different behaviour;
// a control that works on all proforma while the screen shows only the open
// ones; a filtered-away list that looks like an empty console; a column
// choice that leaves a row with no number or buyer on it.
import React from "react";
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { renderToString } from "react-dom/server";
import { AppCtx, ProformaPage } from "../src/app.jsx";
import { emptyStore, proformaFromRow } from "../src/lib/db.js";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const appSource = readFileSync(join(ROOT, "src", "app.jsx"), "utf8").replace(/\r\n/g, "\n");
const page = appSource.slice(appSource.indexOf("function ProformaPage("), appSource.indexOf("function ShipmentForm("));
const ui = readFileSync(join(ROOT, "src", "ui.jsx"), "utf8").replace(/\r\n/g, "\n");

const row = (over = {}) => ({
  id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa", doc_no: "PI/25-26/014", doc_date: "2026-10-06", type: "domestic", party_id: null,
  quotation_ref: "", buyer_name: "Sample Foods Pvt Ltd", buyer_address: "", consignee_name: "", consignee_address: "", consignee_options: [],
  port_of_loading: "", destination_port: "", shipment_term: "", payment_term: "", conditions: "",
  currency: "INR", order_no: "PO-7781", order_date: "2026-10-01", additional_details: "",
  total_boxes: 1600, total_value: 0, taxable_value: 1000, tax_rate: 5, tax_amount: 50, grand_total: 1050,
  items: [{ id: "l1", name: "Sample product", boxQty: 1600, rate: 0, mrp: 100, packsPerBox: 12 }],
  shipment_id: null, updated_at: "2026-10-06T11:53:08.262805+00:00", ...over,
});
const openPi = proformaFromRow(row());
const exportPi = proformaFromRow(row({
  id: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb", doc_no: "PI/25-26/015", type: "international",
  buyer_name: "Example Importers Inc.", currency: "USD", doc_date: "2026-11-20", order_no: "PO-9002",
}));

const admin = { id: "u1", name: "Sai Admin", email: "docs.export@dasfoodindia.com", role: "admin", active: true, sections: [] };
const draw = (node, pis = [openPi, exportPi]) => renderToString(
  <AppCtx.Provider value={{
    store: { ...emptyStore(), pis, users: [admin] }, user: admin, loading: false, refresh: async () => {}, isAdmin: true, can: () => true,
  }}>{node}</AppCtx.Provider>).replace(/<!-- -->/g, "");

describe("the three controls over the proforma list", () => {
  const html = draw(<ProformaPage />);

  it("export, filter and columns are there, named, and shut", () => {
    for (const label of ["Export data", "Filter", "Configure columns"]) {
      expect(html, label).toContain(`aria-label="${label}"`);
      expect(html, label).toContain(`title="${label}"`);
    }
    expect(html.match(/aria-expanded="false"/g).length).toBeGreaterThanOrEqual(3);
  });

  it("it is the one component every list uses, so none of them can drift", () => {
    expect(ui).toContain("export function ListTools({");
    expect(page).toContain("<ListTools");
    expect(appSource.match(/<ListTools/g)).toHaveLength(3);   // quotations, proforma, invoice
  });

  it("export offers all, a month or a date range, and counts before it sends", () => {
    for (const s of ["Export to Excel", "By month", "By date", "Download Excel", "every date"]) expect(html, s).toContain(s);
    expect(page).toContain('await exportExcel("proforma-invoices", excelColumns, forExport)');
    expect(page).toContain('logExport({ section: "proforma"');
  });

  it("the filter searches the buyer, the proforma number and the order number", () => {
    expect(html).toContain("Buyer, proforma no. or order no.");
    expect(page).toContain("search: (pi) => [pi.docNo, pi.buyerName, pi.buyerOrderNo, pi.type],");
  });

  it("the kind can be narrowed to International or Private label", () => {
    expect(html).toContain("Either kind");
    expect(html).toContain('<option value="international">International</option>');
    expect(html).toContain('<option value="domestic">Private label / India</option>');
  });

  it("the export can be narrowed to one kind as well as to a month or dates", () => {
    // The same two kinds the filter offers, plus both together.
    expect(html).toContain("Both kinds");
    expect(html.match(/International/g).length).toBeGreaterThanOrEqual(2);
    expect(page).toContain('exportChoices={PROFORMA_KINDS} exportAnyLabel="Both kinds"');
    expect(page).toContain("const forExport = rowsForExport(list, range, fields);");
    // What is counted says which kind it counted.
    expect(page).toContain("rangeText={exportKind ? `${exportKind.label} · ${rangeLabel(range)}` : rangeLabel(range)}");
  });

  it("the filter and the export offer the same two kinds, from one list", () => {
    expect(appSource).toContain("const PROFORMA_KINDS = [");
    expect(page).toContain("choices={PROFORMA_KINDS}");
  });

  it("every control works on what the tab is showing, not on every proforma ever raised", () => {
    expect(page).toContain("const rows = filterRows(list, filter, fields);");
    expect(page).toContain("const forExport = rowsForExport(list, range, fields);");
    expect(page).toContain("total={list.length} matching={rows.length}");
  });

  it("the column panel lists all eleven, with Document and Buyer fixed", () => {
    for (const s of ["Columns", "Order no.", "Order date", "Currency", "Reset to the usual eight"]) expect(html, s).toContain(s);
    expect(html).toContain("Document (always)");
    expect(html).toContain("Buyer (always)");
    expect(page).toContain('const chooseColumns = (keys) => { setColumns(keys); writeColumns("proforma", keys); };');
  });

  it("the table starts on the usual eight; the order and currency columns wait to be ticked", () => {
    const head = html.slice(html.indexOf("<thead"), html.indexOf("</thead>"));
    for (const h of ["Document", "Date", "Buyer", "Type", "Boxes", "Units", "Value", "Status", "Actions"]) {
      expect(head, h).toContain(`>${h}</th>`);
    }
    for (const h of ["Order no.", "Order date", "Currency"]) expect(head, h).not.toContain(`>${h}</th>`);
  });
});

describe("what the list says about itself", () => {
  it("says how many are open, and the Open and All tabs still work", () => {
    const html = draw(<ProformaPage />);
    expect(html).toContain("2 proforma invoices open");
    expect(html).toContain(">Open</button>");
    expect(html).toContain(">All</button>");
  });

  it("one proforma is not called one proforma invoices", () => {
    expect(draw(<ProformaPage />, [openPi])).toContain("1 proforma invoice open");
  });

  it("a filter that hides everything says so, instead of looking empty", () => {
    expect(page).toContain("No proforma matches the filter. Clear it to see them all.");
    expect(page).toContain("<button onClick={() => setFilter(EMPTY_FILTER)} className=\"underline\">Clear filter</button>");
  });

  it("the rows still carry Edit, Delete and Download", () => {
    const html = draw(<ProformaPage />);
    for (const what of ["Edit PI/25-26/014", "Delete PI/25-26/014", "Download PI/25-26/014"]) {
      expect(html, what).toContain(`aria-label="${what}"`);
    }
  });
});
