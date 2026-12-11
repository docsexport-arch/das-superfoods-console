// The invoice list carries the same three controls as the quotation and
// proforma lists (decisions/060). Class prevented: the three lists drifting
// into different behaviour; an invoice that cannot be found by its container
// or the proforma it was raised against; a filtered-away list that looks like
// an empty console; a column choice that leaves a row with no number or buyer
// on it; one list's column choice overwriting another's.
//
// Every buyer, number and figure in this file is made up.
import React from "react";
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { renderToString } from "react-dom/server";
import { AppCtx, ShipmentsPage } from "../src/app.jsx";
import { emptyStore, shipmentFromRow } from "../src/lib/db.js";
import { INVOICE_COLUMNS, INVOICE_COLUMNS_DEFAULT } from "../src/lib/table-view.js";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const appSource = readFileSync(join(ROOT, "src", "app.jsx"), "utf8").replace(/\r\n/g, "\n");
const page = appSource.slice(appSource.indexOf("function ShipmentsPage("), appSource.indexOf("function AnalyticsPage("));

const line = { id: "l1", name: "Sample product 340g", hsn: "20081100", boxQty: 240, rate: 17.77, mrp: 0,
  netWt: 1.36, grossWt: 1.52, packsPerBox: 4, weightPerPackG: 340, packWeightUnit: "g" };
const pi = (over = {}) => ({
  id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa", docNo: "PI/25-26/014", date: "2026-10-03", type: "international", currency: "USD",
  buyerName: "Example Importers Inc.", buyerAddress: "", consigneeName: "", portOfLoading: "", destinationPort: "",
  shipmentTerm: "CIF", paymentTerm: "", items: [line], linkedFinalInvoiceId: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb", ...over,
});
const shipment = (over = {}) => shipmentFromRow({
  id: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb", doc_no: "DS-INV-2026-0007", tax_doc_no: "DS-INV-2026-0007", commercial_doc_no: "DS-INV-2026-0007",
  doc_date: "2026-10-06", proforma_id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa", proforma_no: "PI/25-26/014", proforma_date: "2026-10-03",
  buyer_name: "Example Importers Inc.", buyer_address: "", order_no: "PO-77", order_date: "2026-10-01",
  exchange_rate: 83.25, container_no: "MSKU7654321", vehicle_no: "", customs_seal: "", line_seal: "",
  port_of_loading: "Mundra", incoterm: "CIF", gst_percent: 5, round_off: 0, freight: 0, other_adjustment: 0, other_reason: "",
  tax_invoice: { consignee: "TO THE ORDER", currency: "INR", total: 365034, gst: 18251.7, roundOff: 0, grandTotal: 383285.7 },
  commercial_invoice: { consignee: "", currency: "USD", total: 4384.8 },
  packing_list: { totalBoxes: 240, totalPacks: 960, netWeight: 326.4, grossWeight: 364.8 },
  company_snapshot: {}, items: [line], updated_at: "2026-10-06T09:30:00+00:00", ...over,
});
const intl = shipment();
const indian = shipment({
  id: "cccccccc-cccc-4ccc-8ccc-cccccccccccc", doc_no: "DS-INV-2026-0008", proforma_id: "dddddddd-dddd-4ddd-8ddd-dddddddddddd",
  proforma_no: "PI/25-26/015", buyer_name: "Test Foods Pvt Ltd", container_no: "", doc_date: "2026-11-18",
  commercial_invoice: { consignee: "", currency: "INR", total: 105000 },
});
const indianPi = pi({ id: "dddddddd-dddd-4ddd-8ddd-dddddddddddd", docNo: "PI/25-26/015", type: "domestic", currency: "INR",
  buyerName: "Test Foods Pvt Ltd", linkedFinalInvoiceId: "cccccccc-cccc-4ccc-8ccc-cccccccccccc" });

const admin = { id: "u1", name: "Sai Admin", email: "docs.export@dasfoodindia.com", role: "admin", active: true, sections: [] };
const draw = (node, finalInvoices = [intl, indian], pis = [pi(), indianPi]) => renderToString(
  <AppCtx.Provider value={{
    store: { ...emptyStore(), pis, finalInvoices, users: [admin] },
    user: admin, loading: false, refresh: async () => {}, isAdmin: true, can: () => true,
  }}>{node}</AppCtx.Provider>).replace(/<!-- -->/g, "");

describe("the three controls over the invoice list", () => {
  const html = draw(<ShipmentsPage />);

  it("export, filter and columns are there, named, and shut", () => {
    for (const label of ["Export data", "Filter", "Configure columns"]) {
      expect(html, label).toContain(`aria-label="${label}"`);
      expect(html, label).toContain(`title="${label}"`);
    }
    expect(html.match(/aria-expanded="false"/g).length).toBeGreaterThanOrEqual(3);
  });

  it("the lone Excel button it replaces is gone", () => {
    expect(page).not.toContain('<ExcelButton name="shipments"');
    expect(page).toContain('await exportExcel("shipments", excelColumns, forExport)');
    // Every download writes a line of the Reports log (decisions/062).
    expect(page).toContain('logExport({ section: "shipments"');
  });

  it("the filter searches the buyer, the invoice, the proforma and the container", () => {
    expect(html).toContain("Buyer, invoice, proforma or container no.");
    expect(page).toContain("search: (fi) => [fi.docNo, fi.buyerName, fi.piNo, fi.containerNo],");
  });

  it("an invoice takes its kind from the proforma it was raised against", () => {
    expect(page).toContain("const kindOf = (fi) => { const its = piOf(fi); return its ? its.type : \"\"; };");
    expect(page).toContain("choice: kindOf,");
    expect(html).toContain("Both kinds");
    expect(html).toContain('<option value="domestic">Private label / India</option>');
  });

  it("export by month or date range, and by kind, counting before it sends", () => {
    for (const s of ["Export to Excel", "By month", "By date", "Download Excel", "every date"]) expect(html, s).toContain(s);
    expect(page).toContain("const forExport = rowsForExport(invoices, range, fields);");
  });

  it("the column panel lists all thirteen, with Invoice and Buyer fixed", () => {
    for (const s of ["Columns", "Container", "IGST (INR)", "Commercial value", "Exchange rate", "Reset to the usual eight"]) {
      expect(html, s).toContain(s);
    }
    expect(html).toContain("Invoice (always)");
    expect(html).toContain("Buyer (always)");
    expect(INVOICE_COLUMNS).toHaveLength(13);
    expect(INVOICE_COLUMNS_DEFAULT).toHaveLength(8);
  });

  it("the table starts on the usual eight; container, IGST and the rest wait to be ticked", () => {
    const head = html.slice(html.indexOf("<thead"), html.indexOf("</thead>"));
    for (const h of ["Invoice", "Date", "Buyer", "Against", "Boxes", "Units", "Net / gross kg", "Grand total (INR)", "Actions"]) {
      expect(head, h).toContain(`>${h}</th>`);
    }
    for (const h of ["Container", "IGST (INR)", "Commercial value", "Exchange rate", "Invoice total (INR)"]) {
      expect(head, h).not.toContain(`>${h}</th>`);
    }
  });

  it("each list remembers its own columns, under its own name", () => {
    expect(page).toContain('readColumns("invoices", INVOICE_COLUMNS, INVOICE_COLUMNS_DEFAULT)');
    expect(page).toContain('const chooseColumns = (keys) => { setColumns(keys); writeColumns("invoices", keys); };');
    for (const name of ['"quotations"', '"proforma"', '"invoices"']) {
      expect(appSource, name).toContain(`writeColumns(${name}, keys)`);
    }
  });
});

describe("what the invoice list says about itself", () => {
  it("says how many invoices have been raised, and counts one as one", () => {
    expect(draw(<ShipmentsPage />)).toContain("2 invoices raised");
    expect(draw(<ShipmentsPage />, [intl], [pi()])).toContain("1 invoice raised");
  });

  it("a filter that hides everything says so, instead of looking empty", () => {
    expect(page).toContain("No invoice matches the filter. Clear it to see them all.");
    expect(page).toContain("<button onClick={() => setFilter(EMPTY_FILTER)} className=\"underline\">Clear filter</button>");
  });

  it("with none raised it still says what to do first", () => {
    // Nothing invoiced, but a proforma is waiting: it points at the band.
    expect(draw(<ShipmentsPage />, [], [pi({ linkedFinalInvoiceId: null })]))
      .toContain("pick one of the proforma waiting above to raise the first");
    // Nothing invoiced and nothing waiting: it points at the Proforma section.
    expect(draw(<ShipmentsPage />, [], [])).toContain("raise one under Proforma first");
  });

  it("the rows still carry View set, Edit, Delete and Download", () => {
    const html = draw(<ShipmentsPage />);
    expect(html).toContain("View set");
    for (const what of ["Edit DS-INV-2026-0007", "Delete DS-INV-2026-0007", "Download DS-INV-2026-0007"]) {
      expect(html, what).toContain(`aria-label="${what}"`);
    }
  });
});
