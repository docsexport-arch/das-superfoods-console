// The invoice number and date are typed by the desk, one number goes on all
// three export documents, and there is no round off anywhere (db/030,
// decisions/048). Class prevented: the three documents carrying three
// different numbers; a typed number repeating one already in use, or holding
// characters a GST invoice number may not; a round-off row creeping back onto
// a document or into a total; a typo in a number that can never be corrected.
//
// Every buyer, figure and bank value in this file is made up.
import React from "react";
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { renderToString } from "react-dom/server";
import { AppCtx, ShipmentForm, ShipmentDocuments } from "../src/app.jsx";
import { emptyStore, shipmentFromRow } from "../src/lib/db.js";
import { shipmentCompany, shipmentModel, taxInvoiceTotals, taxInvoiceRows, shipmentWordModel } from "../src/lib/shipment-docs.js";
import { shipmentTotals } from "../src/lib/money.js";
import { SHIPMENT_KEYS } from "../src/lib/payloads.js";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const text = (...p) => readFileSync(join(ROOT, ...p), "utf8").replace(/\r\n/g, "\n");
const sql030 = text("db", "030_typed_invoice_number_and_no_round_off.sql");
const appSource = text("src", "app.jsx");
const form = appSource.slice(appSource.indexOf("function ShipmentForm("), appSource.indexOf("/* The shipment's three documents"));

const line = { id: "l1", name: "Peanut Butter Creamy 340g", hsn: "20081100", boxQty: 240, rate: 17.77, mrp: 0,
  netWt: 1.36, grossWt: 1.52, packsPerBox: 4, weightPerPackG: 340, packWeightUnit: "g",
  batchNo: "B-2291", mfgDate: "2026-10-01", expDate: "2027-09-30", inrRate: 1571.22, inrAmount: 377092.8 };
const pi = {
  id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa", docNo: "SFPI2627EXP70031", date: "2026-10-03", type: "international", currency: "USD",
  buyerName: "Crosschannel Imports Inc.", buyerAddress: "Newark, NJ", consigneeName: "Crosschannel Logistics",
  portOfLoading: "Mundra", destinationPort: "New York", shipmentTerm: "FOB", items: [line],
};
// One number on all three documents, as db/030 now stores it.
const s = shipmentFromRow({
  id: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb", doc_no: "SF2627EXP70040", tax_doc_no: "SF2627EXP70040", commercial_doc_no: "SF2627EXP70040",
  doc_date: "2026-12-04", proforma_id: pi.id, proforma_no: pi.docNo, proforma_date: "2026-10-03",
  buyer_name: pi.buyerName, buyer_address: pi.buyerAddress, order_no: "PO-77", order_date: "2026-10-01",
  exchange_rate: 88.42, container_no: "MSCU-1", vehicle_no: "GJ01AB1234", customs_seal: "CS-1", line_seal: "LS-2",
  port_of_loading: "Mundra", incoterm: "FOB", gst_percent: 5, round_off: 0, freight: 0, other_adjustment: 0, other_reason: "",
  tax_invoice: { consignee: "TO THE ORDER", currency: "INR", total: 377092.8, gst: 18854.64, roundOff: 0, grandTotal: 395947.44 },
  commercial_invoice: { consignee: "Crosschannel Logistics", currency: "USD", total: 4264.8 },
  packing_list: { totalBoxes: 240, totalPacks: 960, netWeight: 326.4, grossWeight: 364.8 },
  company_snapshot: { name: "Example Foods Pvt. Ltd.", address: "1 Sample Road, Testville" },
  items: [line], updated_at: "2026-12-04T09:30:00+00:00",
});
const company = shipmentCompany(s.company, {});
const admin = { id: "u1", name: "Sai Admin", email: "docs.export@dasfoodindia.com", role: "admin", active: true, sections: [] };
const draw = (node) => renderToString(
  <AppCtx.Provider value={{
    store: { ...emptyStore(), pis: [pi], finalInvoices: [s], users: [admin] },
    user: admin, loading: false, refresh: async () => {}, isAdmin: true, can: () => true,
  }}>{node}</AppCtx.Provider>).replace(/<!-- -->/g, "");

describe("the number and date are typed (db/030)", () => {
  it("the form asks for both, at the head, and says the number is shared", () => {
    const html = draw(<ShipmentForm pi={pi} onSave={async () => {}} onCancel={() => {}} error="" />);
    expect(html).toContain("Invoice no.");
    expect(html).toContain("Invoice date");
    // behind the round "!" beside the heading now (decisions/065)
    expect(html).toContain("One number goes on the commercial invoice, the export invoice and the packing list.");
    // and it stands before the marks and numbers
    expect(html.indexOf("Invoice no.")).toBeLessThan(html.indexOf("Container no."));
  });

  it("both are sent to the database, and a draft keeps them", () => {
    expect(SHIPMENT_KEYS).toContain("docNo");
    expect(SHIPMENT_KEYS).toContain("docDate");
    expect(form).toContain("piId: pi.id, piIds, docNo, docDate, items,");
    // the same description raises the shipment and saves the draft
    expect(form).toContain("await onSaveDraft({ title: `${pi.docNo} · ${pi.buyerName}`, refId: pi.id, payload: current() });");
  });

  it("editing opens with the number and date it has, and may correct them", () => {
    const html = draw(<ShipmentForm pi={pi} editing={s} onSave={async () => {}} onCancel={() => {}} error="" />);
    expect(html).toContain('value="SF2627EXP70040"');
    expect(html).toContain('value="2026-12-04"');
    expect(html).toContain("The number and date can be corrected here");
  });

  it("the database checks a typed number and gives the same one to all three documents", () => {
    expect(sql030).toContain("v_no_in    text    := btrim(coalesce(p ->> 'docNo', ''))");
    expect(sql030).toContain("v_date     date    := public._date(p ->> 'docDate', 'Invoice date')");
    // the GST rule: 16 characters, letters, digits, - and /
    expect(sql030).toContain("if length(v_no_in) > 16 or v_no_in !~ '^[A-Za-z0-9][A-Za-z0-9/-]*$' then");
    expect(sql030).toContain("where upper(btrim(doc_no)) = upper(v_no_in) and id is distinct from v_id and deleted_at is null");
    expect(sql030).toContain("values (v_no, v_no, v_no, coalesce(v_date, public.ist_today())");
    // the suffixes are gone
    expect(sql030).not.toContain("v_no || '-TAX'");
    expect(sql030).not.toContain("v_no || '-COM'");
  });

  it("an empty number still gets one from the old series, stepping over anything typed by hand", () => {
    expect(sql030).toContain("v_no := public._alloc_doc_no('final');");
    expect(sql030).toContain("exit when not exists (select 1 from public.shipments where upper(btrim(doc_no)) = upper(v_no) and deleted_at is null);");
  });

  it("a deleted invoice frees its number again, as a proforma does", () => {
    expect(sql030).toContain("create unique index if not exists shipments_doc_no_live_ci");
    expect(sql030).toContain("on public.shipments (upper(btrim(doc_no))) where deleted_at is null;");
    expect(sql030).toContain("alter table public.shipments drop constraint if exists shipments_doc_no_key;");
  });

  it("all three printed documents carry the one number", () => {
    const printed = renderToString(<ShipmentDocuments s={s} pi={pi} company={company} />).replace(/<!-- -->/g, "");
    expect(printed.match(/SF2627EXP70040/g)).toHaveLength(3);
    expect(printed).not.toContain("-TAX");
    expect(printed).not.toContain("-COM");
    // and so does the Word file's description
    expect(shipmentWordModel(s, pi, company).pages.map((p) => p.details[0][1]))
      .toEqual(["SF2627EXP70040", "SF2627EXP70040", "SF2627EXP70040"]);
  });
});

describe("no round off anywhere (db/030)", () => {
  it("the database neither reads it nor adds it", () => {
    expect(sql030).toContain("v_round    numeric := 0;");
    expect(sql030).not.toContain("p ->> 'roundOff'");
    expect(SHIPMENT_KEYS).not.toContain("roundOff");
  });

  it("the form no longer asks for it", () => {
    const html = draw(<ShipmentForm pi={pi} onSave={async () => {}} onCancel={() => {}} error="" />);
    expect(html).not.toContain("Round off");
    expect(form).not.toContain("setRoundOff");
  });

  it("the grand total is the taxable value plus IGST, and nothing else", () => {
    const t = shipmentTotals({ items: [line], type: "international", currency: "USD", exchangeRate: 88.42,
      gstPercent: 5, freight: 0, otherAdj: 0, commercialCurrency: "USD" });
    expect(t.docTotal).toBe(4264.8);
    // The rupee figures line by line, as the database stores them (db/031):
    // 17.77 × 88.42 = 1,571.2234 → ₹1,571.22 a carton; 240 × 1,571.22 =
    // ₹3,77,092.80; IGST 5% = ₹18,854.64.
    expect(t.inrTotal).toBe(377092.8);
    expect(t.gst).toBe(18854.64);
    expect(t.grandTotal).toBe(Math.round((t.inrTotal + t.gst) * 100) / 100);
  });

  it("no document prints a round-off row", () => {
    const m = shipmentModel(s, pi);
    expect(taxInvoiceTotals(m).map((r) => r[0])).toEqual([
      "Taxable value (₹)", "IGST @ 5%", "GRAND TOTAL (₹)", "Exchange Rate (1 USD = ₹)",
    ]);
    expect(JSON.stringify(taxInvoiceRows(s, pi, company))).not.toMatch(/round off/i);
    expect(renderToString(<ShipmentDocuments s={s} pi={pi} company={company} />)).not.toMatch(/Round off/i);
  });
});
