// The Reports section (decisions/062): one place to take the console's data
// out as Excel, and the record of every download made anywhere in it.
// Class prevented: a report that silently leaves out a column the desk needs;
// a kind filter that drops invoices because a shipment carries no kind of its
// own; a quotation vanishing from a report because it is neither
// International nor Private label; a download log that can be written in
// someone else's name, or that stands between the desk and its file.
//
// Every buyer, number and figure in this file is made up.
import React from "react";
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { renderToString } from "react-dom/server";
import { AppCtx, AnalyticsPage, ReportsPage } from "../src/app.jsx";
import { emptyStore } from "../src/lib/db.js";
import {
  REPORT_PARTS, REPORT_KINDS, REPORT_COLUMNS, LOG_COLUMNS,
  rowsFor, reportCounts, reportSheets, reportWhat, invoiceKind, coverRows,
} from "../src/lib/reports.js";
import { ALL_DATES } from "../src/lib/table-view.js";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const read = (...p) => readFileSync(join(ROOT, ...p), "utf8").replace(/\r\n/g, "\n");
const appSource = read("src", "app.jsx");
const page = appSource.slice(appSource.indexOf("function ReportsPage("), appSource.indexOf("/* ------------------------------------------------------------- company */"));
const migration = read("db", "034_export_log.sql");

const admin = { id: "u1", name: "Sai Admin", email: "sai@example.com", role: "admin", active: true, sections: [] };
const item = { id: "i1", name: "Sample product 340g", boxQty: 100, packsPerBox: 4, rate: 10 };
const quotation = (over = {}) => ({ id: "q1", docNo: "DS-QT-2026-0001", date: "2026-10-04", buyerName: "Example Importers Inc.",
  country: "United Arab Emirates", shipmentTerm: "CIF", paymentTerm: "TT", currency: "USD",
  items: [item], totalValue: 1000, igstAmt: 0, grandTotal: 1000, ...over });
const pi = (over = {}) => ({ id: "p1", docNo: "PI/25-26/011", date: "2026-10-08", type: "international", currency: "USD",
  buyerName: "Test Trading LLC", consigneeName: "", buyerOrderNo: "PO-1", buyerOrderDate: "2026-10-01",
  portOfLoading: "Mundra", destinationPort: "Jebel Ali", shipmentTerm: "CIF", paymentTerm: "TT",
  items: [item], totalBoxes: 100, totalValue: 1000, grandTotal: 1000, linkedFinalInvoiceId: null, ...over });
const invoice = (over = {}) => ({ id: "f1", docNo: "DS-INV-2026-0007", date: "2026-11-06", piId: "p1", piNo: "PI/25-26/011",
  piDate: "2026-10-08", buyerName: "Test Trading LLC", containerNo: "MSKU7654321", portOfLoading: "Mundra", incoterm: "CIF",
  exchangeRate: 83.25, packingList: { totalBoxes: 100, totalPacks: 400, netWeight: 136, grossWeight: 152 },
  taxInvoice: { total: 100000, gst: 5000, grandTotal: 105000 }, commercialInvoice: { total: 1200, currency: "USD" }, ...over });

const store = (over = {}) => ({
  ...emptyStore(), users: [admin],
  quotations: [quotation()],
  pis: [pi(), pi({ id: "p2", docNo: "PI/25-26/012", type: "domestic", currency: "INR", date: "2026-11-02" })],
  finalInvoices: [invoice(), invoice({ id: "f2", docNo: "DS-INV-2026-0008", piId: "p2", piNo: "PI/25-26/012", date: "2026-11-20" })],
  ...over,
});

const draw = (node, s = store(), can = () => true) => renderToString(
  <AppCtx.Provider value={{ store: s, user: admin, loading: false, refresh: async () => {}, isAdmin: true, can }}>
    {node}
  </AppCtx.Provider>).replace(/<!-- -->/g, "");

describe("what a report carries", () => {
  it("the three lists, each with every one of its columns", () => {
    expect(REPORT_PARTS.map((p) => p.key)).toEqual(["quotations", "proforma", "invoices"]);
    // A report is the record copy: more columns than any list screen shows.
    expect(REPORT_COLUMNS.quotations.length).toBeGreaterThanOrEqual(12);
    expect(REPORT_COLUMNS.proforma.length).toBeGreaterThanOrEqual(16);
    expect(REPORT_COLUMNS.invoices.length).toBeGreaterThanOrEqual(16);
    for (const key of Object.keys(REPORT_COLUMNS)) {
      for (const c of REPORT_COLUMNS[key]) {
        expect(typeof c.label, key).toBe("string");
        expect(typeof c.value, `${key}/${c.label}`).toBe("function");
      }
    }
  });

  it("figures go out as numbers, so Excel can add them up", () => {
    const row = REPORT_COLUMNS.invoices.find((c) => c.label === "Grand total (INR)").value(invoice());
    expect(row).toBe(105000);
    expect(REPORT_COLUMNS.quotations.find((c) => c.label === "Boxes").value(quotation())).toBe(100);
    // A missing packing list reads as zero, not as a crash.
    expect(REPORT_COLUMNS.invoices.find((c) => c.label === "Boxes").value({ })).toBe(0);
  });

  it("the first sheet says what was asked for and by whom", () => {
    const rows = coverRows({ when: "11/12/2026 17:00", actor: "sai@example.com", range: ALL_DATES,
      kind: "", picked: ["quotations", "proforma", "invoices"], counts: { quotations: 1, proforma: 2, invoices: 2 } });
    const flat = rows.map((r) => r.join(" ")).join("\n");
    expect(flat).toContain("sai@example.com");
    expect(flat).toContain("every date");
    expect(flat).toContain("Both kinds");
    expect(flat).toContain("Quotations 1");
    expect(flat).toContain("Invoices 2");
  });
});

describe("the dates and the kind", () => {
  const s = store();

  it("everything, when nothing is narrowed", () => {
    expect(reportCounts(s, ALL_DATES, "", ["quotations", "proforma", "invoices"]))
      .toEqual({ quotations: 1, proforma: 2, invoices: 2 });
  });

  it("a month keeps only what was raised in it", () => {
    const november = { ...ALL_DATES, mode: "month", month: "2026-11" };
    expect(reportCounts(s, november, "", ["quotations", "proforma", "invoices"]))
      .toEqual({ quotations: 0, proforma: 1, invoices: 2 });
  });

  it("an invoice takes the kind of the proforma it was raised against", () => {
    expect(invoiceKind(invoice(), s.pis)).toBe("international");
    expect(invoiceKind(invoice({ piId: "p2", piNo: "PI/25-26/012" }), s.pis)).toBe("domestic");
    // No proforma behind it: no kind, so a kind-narrowed report leaves it out
    // rather than filing it under a guess.
    expect(invoiceKind(invoice({ piId: "gone", piNo: "GONE" }), s.pis)).toBe("");
    expect(rowsFor("invoices", { ...s, finalInvoices: [invoice({ piId: "gone", piNo: "GONE" })] }, ALL_DATES, "international")).toHaveLength(0);
  });

  it("a kind narrows proforma and invoices but never quotations", () => {
    expect(rowsFor("proforma", s, ALL_DATES, "domestic").map((p) => p.docNo)).toEqual(["PI/25-26/012"]);
    expect(rowsFor("invoices", s, ALL_DATES, "domestic").map((f) => f.docNo)).toEqual(["DS-INV-2026-0008"]);
    // A quotation is not marked either way: narrowing by kind must not make
    // it disappear from the report that asked for quotations.
    expect(rowsFor("quotations", s, ALL_DATES, "domestic")).toHaveLength(1);
  });

  it("only the ticked lists become sheets, and the cover sheet is always first", () => {
    const { sheets, total } = reportSheets(s, { range: ALL_DATES, kind: "", picked: ["invoices"], when: "now", actor: "sai@example.com" });
    expect(sheets.map((x) => x.name)).toEqual(["Report", "Invoices"]);
    expect(total).toBe(2);
    expect(sheets[1].columns).toBe(REPORT_COLUMNS.invoices);
  });

  it("the log line says which lists the report held", () => {
    expect(reportWhat(["quotations", "proforma", "invoices"])).toBe("Report — everything");
    expect(reportWhat(["invoices"])).toBe("Report — invoices");
  });
});

describe("the Reports page", () => {
  it("offers the three lists, the dates, the kind and a count before it sends", () => {
    const html = draw(<ReportsPage />);
    for (const s of ["Build a report", "Quotations", "Proforma invoices", "Invoices",
      "By month", "By date", "Both kinds", "Private label / India", "Download report", "row"]) {
      expect(html, s).toContain(s);
    }
  });

  it("shows the downloads already made, with who, when, how many and the file", () => {
    const s = store({ exports: [
      { id: 1, at: "2026-12-10T05:30:00+00:00", actor: "sai@example.com", section: "quotations",
        fileName: "quotations-2026-12-10.xlsx", rowCount: 14, span: "November 2026", kind: "" },
      { id: 2, at: "2026-12-11T06:00:00+00:00", actor: "desk@example.com", section: "Report — everything",
        fileName: "das-superfoods-report-2026-12-11.xlsx", rowCount: 51, span: "every date", kind: "International" },
    ] });
    const html = draw(<ReportsPage />, s);
    expect(html).toContain("Downloads so far");
    expect(html).toContain("quotations-2026-12-10.xlsx");
    expect(html).toContain("desk@example.com");
    expect(html).toContain("Report — everything");
    expect(html).toContain("November 2026");
    expect(html).toContain("51");
  });

  it("with nothing downloaded yet it says where downloads come from", () => {
    expect(draw(<ReportsPage />)).toContain("No Excel download has been made yet");
  });

  it("an account without any of the three lists is told so, not shown an empty form", () => {
    const html = draw(<ReportsPage />, store(), () => false);
    expect(html).toContain("holds none of");
    expect(html).not.toContain("Download report");
  });

  it("the download itself is logged, with the dates and the kind it was narrowed to", () => {
    expect(page).toContain("exportReport(\"das-superfoods-report\", sheets)");
    expect(page).toContain("logExport({ section: reportWhat(picked)");
    expect(page).toContain("span: rangeLabel(range)");
  });

  it("the log can itself be taken out as Excel", () => {
    expect(LOG_COLUMNS.map((c) => c.label)).toEqual(["When", "Who", "What", "Rows", "Dates", "Kind", "File"]);
    expect(page).toContain('exportExcel("downloads", LOG_COLUMNS, logRows)');
  });
});

describe("the log cannot be forged or lost", () => {
  it("the browser never writes the table — an RPC stamps the row with the caller", () => {
    expect(migration).toContain("create or replace function public.log_export(");
    expect(migration).toContain("security definer");
    expect(migration).toContain("values (auth.uid()");
    expect(migration).not.toMatch(/create policy export_log_insert/);
    expect(read("src", "lib", "db.js")).toContain('call("log_export"');
  });

  it("a log that cannot be written does not undo a download", () => {
    const db = read("src", "lib", "db.js");
    const fn = db.slice(db.indexOf("export async function logExport("), db.indexOf("/* ------------------------------------------------------------------ reads */"));
    expect(fn).toContain("catch");
    expect(fn).toContain("the file is already downloaded");
  });

  it("nobody can edit or delete a line of it, admin included", () => {
    expect(migration).not.toMatch(/for (update|delete)/);
    expect(migration).toContain("No update, no delete");
  });

  it("only the Reports grant sees the whole desk's downloads", () => {
    expect(migration).toContain("using (public.has_access('analytics') or actor_id = auth.uid())");
  });
});
