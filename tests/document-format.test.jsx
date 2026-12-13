// A buyer's documents take the shape that buyer needs (db/040, decisions/069).
//
// Class prevented: a buyer-by-buyer change written into the document builder
// as a name; a hidden column leaving the rows one cell out of step with the
// headings, or a totals row spanning the wrong width; a format set for one
// buyer reaching another; an invoice already raised changing shape when the
// party master is edited later; a half-typed line reaching a document.
//
// Every buyer, figure and bank value in this file is made up.
import React from "react";
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { renderToString } from "react-dom/server";
import { AppCtx, ShipmentDocuments, ShipmentForm, PartyForm } from "../src/app.jsx";
import { emptyStore, shipmentFromRow } from "../src/lib/db.js";
import { shipmentCompany, shipmentDocModel, shipmentSheets, shipmentLines } from "../src/lib/shipment-docs.js";
import { docFormat, DOC_BLOCKS, DOC_PLACES, FILL_IN } from "../src/lib/doc-format.js";
import { SHIPMENT_KEYS, PARTY_KEYS } from "../src/lib/payloads.js";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const sql = readFileSync(join(ROOT, "db", "040_document_format.sql"), "utf8").replace(/\r\n/g, "\n");

const line = { id: "l1", name: "Sample Butter 340g", hsn: "20081100", boxQty: 240, rate: 17.77, mrp: 0,
  netWt: 1.36, grossWt: 1.52, packsPerBox: 4, weightPerPackG: 340, packWeightUnit: "g",
  batchNo: "B-2291", mfgDate: "2026-10-01", expDate: "2027-09-30", inrRate: 1479.35, inrAmount: 355044 };
const pi = {
  id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa", docNo: "PI/25-26/014", date: "2026-10-03", type: "international",
  currency: "USD", partyId: "pppppppp-pppp-4ppp-8ppp-pppppppppppp",
  buyerName: "Pareli Trading House", buyerAddress: "Kathmandu, Nepal", consigneeName: "Pareli Trading House",
  consigneeAddress: "Kathmandu, Nepal", consigneeOptions: [], portOfLoading: "Raxaul", destinationPort: "Birgunj",
  shipmentTerm: "CIF", paymentTerm: "Against documentary credit", items: [line],
};
// The four lines a Nepal shipment under a letter of credit carries, exactly as
// the desk asked for them: three to fill in by hand, one already written.
const NEPAL = {
  hide: ["marks", "batch", "receipt"],
  extra: [
    { label: "Documentary Credit No.", value: "", place: "details" },
    { label: "Date", value: "", place: "details" },
    { label: "", value: "STANDARD CHARTERED BANK NEPAL LIMITED", place: "details" },
    { label: "Consignment Note", value: "", place: "foot" },
  ],
};
const row = (over = {}) => ({
  id: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb", doc_no: "DS-INV-2026-0007", tax_doc_no: "DS-INV-2026-0007",
  commercial_doc_no: "DS-INV-2026-0007", doc_date: "2026-10-06", proforma_id: pi.id, proforma_no: pi.docNo,
  proforma_date: "2026-10-03", buyer_name: pi.buyerName, buyer_address: pi.buyerAddress,
  exchange_rate: 83.25, container_no: "MSKU7654321", vehicle_no: "GJ01AB1234", customs_seal: "CS-1", line_seal: "LS-2",
  port_of_loading: "Raxaul", incoterm: "CIF", gst_percent: 5, round_off: 0, freight: 120, other_adjustment: 0,
  other_reason: "", pre_carriage: "Road", port_of_receipt: "Rajkot",
  tax_invoice: { consignee: "TO THE ORDER", currency: "INR", total: 365034, gst: 18251.7, grandTotal: 383285.7 },
  commercial_invoice: { consignee: "Pareli Trading House", currency: "USD", total: 4384.8 },
  packing_list: { totalBoxes: 240, totalPacks: 960, netWeight: 326.4, grossWeight: 364.8 },
  company_snapshot: { name: "Example Foods Pvt. Ltd.", address: "1 Sample Road, Testville",
    accountName: "EXAMPLE FOODS PRIVATE LIMITED", bankName: "Sample Bank", accountNo: "0012345", swift: "SAMPINBB" },
  items: [line], updated_at: "2026-10-06T09:30:00+00:00", ...over,
});
const plain = shipmentFromRow(row());
const nepal = shipmentFromRow(row({ doc_format: NEPAL }));
const company = shipmentCompany(plain.company, {});
const admin = { id: "u1", name: "Sai Admin", email: "sai@example.com", role: "admin", active: true, sections: [] };
const draw = (node, extra = {}) => renderToString(
  <AppCtx.Provider value={{
    store: { ...emptyStore(), pis: [pi], finalInvoices: [plain], users: [admin], ...extra },
    user: admin, loading: false, refresh: async () => {}, isAdmin: true, can: () => true,
  }}>{node}</AppCtx.Provider>).replace(/<!-- -->/g, "");

describe("the format itself", () => {
  it("keeps only blocks and places the console knows, and drops an empty line", () => {
    expect(docFormat({ hide: ["batch", "invented"], extra: [
      { label: " Date ", place: "details" },
      { label: "", value: "", place: "foot" },
      { label: "Nowhere", place: "margin" },
    ] })).toEqual({ hide: ["batch"], extra: [{ label: "Date", value: "", place: "details" }] });
  });

  it("is the plain documents when there is nothing there at all", () => {
    for (const nothing of [undefined, null, {}, "", { hide: "batch" }]) {
      expect(docFormat(nothing)).toEqual({ hide: [], extra: [] });
    }
  });

  it("carries at most ten lines, in both the console and the database", () => {
    const eleven = Array.from({ length: 11 }, (_, i) => ({ label: `Line ${i}`, place: "foot" }));
    expect(docFormat({ extra: eleven }).extra).toHaveLength(10);
    expect(sql).toMatch(/jsonb_array_length\(v_extra\) > 10/);
    expect(sql).toMatch(/at most ten extra lines/);
  });

  it("names the same blocks and places the database accepts", () => {
    for (const b of DOC_BLOCKS) expect(sql, b.id).toContain(`'${b.id}'`);
    for (const p of DOC_PLACES) expect(sql, p.id).toContain(`'${p.id}'`);
    expect(sql).toMatch(/in \('marks', 'batch', 'receipt'\)/);
    expect(sql).toMatch(/in \('details', 'shipment', 'foot'\)/);
  });
});

describe("a shipment with no format of its own", () => {
  it("draws exactly what it drew before db/040", () => {
    const m = shipmentDocModel(plain, pi, company);
    expect(m.pages[0].columns.map((c) => c.label)).toEqual([
      "Marks & Nos. / Container No.", "Batch No. / MFG / Best before", "HSN Code", "Description of Goods",
      "Packing", "Qty (Box)", "Rate (USD) / Per Carton", "Amount (USD)"]);
    expect(m.pages[0].totals[0][0]).toMatchObject({ span: 5 });
    expect(m.pages[0].totals[1][0]).toMatchObject({ span: 7 });
    expect(shipmentLines(plain, pi)[0]).toBe("Pre-carriage by: Road");
  });
});

describe("the Pareli invoice: three blocks off, four lines of its own", () => {
  const m = shipmentDocModel(nepal, pi, company);

  it("leaves the marks and the batch columns off every page, headings and cells together", () => {
    for (const page of m.pages) {
      expect(page.columns.map((c) => c.label), page.title).not.toContain("Marks & Nos. / Container No.");
      expect(page.columns.map((c) => c.label), page.title).not.toContain("Batch No. / MFG / Best before");
      // the rows still have one cell per heading — the whole point of the pairing
      for (const cells of page.lines) expect(cells, page.title).toHaveLength(page.columns.length);
    }
  });

  it("narrows the totals rows by the two columns that went", () => {
    expect(m.pages[0].totals[0][0]).toMatchObject({ span: 3 });
    expect(m.pages[0].totals[1][0]).toMatchObject({ span: 5 });
    expect(m.pages[2].totals[0][0]).toMatchObject({ span: 3 });
    // a totals row still reaches the last column
    for (const page of m.pages) {
      for (const r of page.totals) {
        expect(r.reduce((n, c) => n + (c.span || 1), 0), page.title).toBe(page.columns.length);
      }
    }
  });

  it("says nothing about the container, the seals or the port of receipt", () => {
    const html = draw(<ShipmentDocuments s={nepal} pi={pi} company={company} />);
    for (const gone of ["MSKU7654321", "CS-1", "LS-2", "GJ01AB1234", "Port of receipt", "Pre-carriage", "B-2291", "Best before"]) {
      expect(html, gone).not.toContain(gone);
    }
    // what travel information remains is the part that matters to a buyer
    expect(html).toContain("Port of loading: Raxaul");
    expect(html).toContain("Terms of delivery: CIF");
  });

  it("prints the credit block with the numbers, a rule where nothing is typed", () => {
    const html = draw(<ShipmentDocuments s={nepal} pi={pi} company={company} />);
    expect(html).toContain("Documentary Credit No.");
    expect(html).toContain(FILL_IN);
    expect(html).toContain("STANDARD CHARTERED BANK NEPAL LIMITED");
    // a line with nothing typed in it carries a rule, not an em dash
    const details = m.pages[0].details;
    expect(details).toContainEqual(["Documentary Credit No.", FILL_IN]);
    expect(details).toContainEqual(["Date", FILL_IN]);
    expect(details).toContainEqual(["", "STANDARD CHARTERED BANK NEPAL LIMITED"]);
    // the numbers that are always there come first
    expect(details[0][0]).toBe("Invoice No");
  });

  it("prints the consignment note under the table, on all three pages", () => {
    for (const page of m.pages) {
      expect(page.notes, page.title).toContain(`Consignment Note ${FILL_IN}`);
      // after the weights, not before them
      expect(page.notes.indexOf(`Consignment Note ${FILL_IN}`)).toBeGreaterThan(
        page.notes.findIndex((n) => n.startsWith("GROSS WEIGHT")));
    }
  });

  it("says the same in Excel, and reserves no column width for what is gone", () => {
    const sheets = shipmentSheets(nepal, pi, company);
    const text = JSON.stringify(sheets.map((x) => x.rows));
    expect(text).toContain("Documentary Credit No.");
    expect(text).toContain("STANDARD CHARTERED BANK NEPAL LIMITED");
    expect(text).not.toContain("MSKU7654321");
    expect(text).not.toContain("B-2291");
    expect(sheets[0].widths).toHaveLength(sheets[0].rows.find((r) => r[0] === "HSN Code").length);
    expect(sheets[2].widths).toHaveLength(7);
  });
});

describe("where a format lives and how it travels", () => {
  it("is a key on the party and on the shipment, so both can carry one", () => {
    expect(PARTY_KEYS).toContain("docFormat");
    expect(SHIPMENT_KEYS).toContain("docFormat");
  });

  it("is frozen onto an invoice when it is raised, from the party master", () => {
    expect(sql).toMatch(/select pa\.doc_format from public\.parties pa where pa\.id = v_pi\.party_id/);
    // and an edit that carries no format leaves the frozen one alone
    expect(sql).toMatch(/doc_format = case when p \? 'docFormat' then public\._doc_format\(p -> 'docFormat'\) else doc_format end/);
  });

  it("so editing the party master later does not reshape an invoice already raised", () => {
    // Two invoices for the same buyer, drawn from their own stored formats and
    // from nothing else: the documents never look the party up.
    expect(shipmentDocModel(plain, pi, company).pages[0].columns.map((c) => c.label))
      .toContain("Batch No. / MFG / Best before");
    expect(shipmentDocModel(nepal, pi, company).pages[0].columns.map((c) => c.label))
      .not.toContain("Batch No. / MFG / Best before");
    expect(readFileSync(join(ROOT, "src", "lib", "shipment-docs.js"), "utf8")).not.toContain("parties");
  });

  it("starts a new invoice from the buyer's format, and an edit from the invoice's", () => {
    const party = { id: pi.partyId, buyerName: pi.buyerName, docFormat: NEPAL, products: [], consigneeOptions: [] };
    const fresh = draw(<ShipmentForm pi={pi} onSave={() => {}} onCancel={() => {}} />, { parties: [party] });
    expect(fresh).toContain("What these documents show");
    // the buyer's three switches arrive ticked
    expect((fresh.match(/checked=""/g) || []).length).toBeGreaterThanOrEqual(3);
    expect(fresh).toContain("Documentary Credit No.");
  });

  it("offers the same panel in the party master", () => {
    const blank = draw(<PartyForm tab="international" onSave={() => {}} onCancel={() => {}} />);
    expect(blank).toContain("What these documents show");
    // an ampersand reaches the page escaped, as every heading on it does
    const shown = (html, t) => html.includes(t.replace(/&/g, "&amp;"));
    for (const b of DOC_BLOCKS) expect(shown(blank, b.title), b.id).toBe(true);
    // a buyer with nothing set reads as the plain documents, and offers no
    // "where it goes" list until there is a line to place
    expect(blank).toContain("None. The documents carry what they always have.");
    for (const pl of DOC_PLACES) expect(shown(blank, pl.title), pl.id).toBe(false);

    const saved = { id: pi.partyId, type: "international", buyerName: pi.buyerName, buyerAddress: pi.buyerAddress,
      consigneeName: "", consigneeAddress: "", country: "Nepal", currency: "USD", shipmentTerm: "CIF",
      paymentTerm: "", conditions: "", portOfLoading: "Raxaul", destinationPort: "Birgunj",
      consigneeOptions: [], altBuyers: [], products: [], docFormat: NEPAL };
    const html = draw(<PartyForm tab="international" initial={saved} onSave={() => {}} onCancel={() => {}} />);
    for (const pl of DOC_PLACES) expect(shown(html, pl.title), pl.id).toBe(true);
    expect(html).toContain("STANDARD CHARTERED BANK NEPAL LIMITED");
  });
});

describe("the document builder names no buyer", () => {
  it("decides by format, never by who the invoice is for", () => {
    const docs = readFileSync(join(ROOT, "src", "lib", "shipment-docs.js"), "utf8");
    expect(docs).not.toMatch(/pareli/i);
    expect(docs).not.toMatch(/nepal/i);
    // every switch is read through the one helper
    // two for each column that can go — its heading and its cell — plus the
    // travel lines and the two Excel widths: every one through the one helper
    expect((docs.match(/hides\(fmt, /g) || []).length).toBe(7);
    expect(docs.match(/docFormat\(/g)).toHaveLength(4);
  });
});
