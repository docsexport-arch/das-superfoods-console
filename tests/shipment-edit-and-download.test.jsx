// Editing a shipment and downloading its three export documents (db/016, 030,
// 031; decisions/016, 047, 049). Class prevented: the PDF, the Word file and
// the Excel giving different figures; a document re-doing the arithmetic and
// drifting from the stored totals; printed lines that do not add up to the
// figure under them; an edit moving an invoice number, date or the company
// block; a create-only entry point being turned into an edit; a bank detail
// guessed.
//
// Every buyer, figure and bank value in this file is made up.
import React from "react";
import { describe, it, expect } from "vitest";
import { readFileSync, readdirSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { renderToString } from "react-dom/server";
import { AppCtx, ShipmentsPage, ShipmentForm, ShipmentDocuments } from "../src/app.jsx";
import { emptyStore, shipmentFromRow } from "../src/lib/db.js";
import {
  shipmentModel, shipmentCompany, shipmentDocModel, taxInvoiceRows, commercialInvoiceRows, packingListRows, shipmentSheets,
  SHIPMENT_PRICE_WIDTHS, SHIPMENT_PACKING_WIDTHS,
} from "../src/lib/shipment-docs.js";
import { defangRows } from "../src/lib/excel.js";
import { SHIPMENT_KEYS, RPC_CONTRACT, pick } from "../src/lib/payloads.js";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const sql016 = readFileSync(join(ROOT, "db", "016_edit_shipment.sql"), "utf8").replace(/\r\n/g, "\n");
// save_shipment has been rewritten twice (db/030, db/031), so the newest
// definition is the live one; create_shipment and raise_from_draft still stand
// as db/016 wrote them.
const sql031 = readFileSync(join(ROOT, "db", "031_export_document_fields.sql"), "utf8").replace(/\r\n/g, "\n");
const fn = (name, from = sql016) => new RegExp("create or replace function public\\." + name + "\\([\\s\\S]*?\\n\\$\\$;").exec(from)[0];
const appSource = readFileSync(join(ROOT, "src", "app.jsx"), "utf8");

// 240 × 17.77 = 4,264.80; + 120 freight = 4,384.80 USD.
// In rupees, line by line as the database stores them (db/031): the rate is
// 17.77 × 83.25 = 1,479.3525 → ₹1,479.35, so the line is 240 × 1,479.35 =
// ₹3,55,044.00; + 120 × 83.25 = ₹9,990.00 freight = ₹3,65,034.00 taxable;
// IGST 5% = ₹18,251.70; grand total ₹3,83,285.70.
const line = (over = {}) => ({ id: "l1", name: "Peanut Butter Creamy 340g", hsn: "20081100", boxQty: 240, rate: 17.77, mrp: 0,
  netWt: 1.36, grossWt: 1.52, packsPerBox: 4, weightPerPackG: 340, packWeightUnit: "g",
  batchNo: "B-2291", mfgDate: "2026-10-01", expDate: "2027-09-30", inrRate: 1479.35, inrAmount: 355044, ...over });
const pi = {
  id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa", docNo: "PI/25-26/014", date: "2026-10-03", type: "international", currency: "USD",
  buyerName: "Crosschannel Imports Inc.", buyerAddress: "Newark, NJ", consigneeName: "Crosschannel Logistics", consigneeAddress: "Port Newark",
  consigneeOptions: ["Crosschannel Logistics", "Crosschannel Imports Inc."], portOfLoading: "Mundra", destinationPort: "New York",
  shipmentTerm: "CIF", paymentTerm: "30 days against documents",
  buyerOrderNo: "PO-77", buyerOrderDate: "2026-10-01", items: [line({ boxQty: 250, batchNo: undefined })], linkedFinalInvoiceId: "ssssssss",
};
const shipmentRow = (over = {}) => ({
  id: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb", doc_no: "DS-INV-2026-0007", tax_doc_no: "DS-INV-2026-0007", commercial_doc_no: "DS-INV-2026-0007",
  doc_date: "2026-10-06", proforma_id: pi.id, proforma_no: pi.docNo, proforma_date: "2026-10-03",
  buyer_name: pi.buyerName, buyer_address: pi.buyerAddress, order_no: "PO-77", order_date: "2026-10-01",
  exchange_rate: 83.25, container_no: "MSKU7654321", vehicle_no: "GJ01AB1234", customs_seal: "CS-1", line_seal: "LS-2",
  port_of_loading: "Mundra", incoterm: "CIF", gst_percent: 5, round_off: 0, freight: 120, other_adjustment: 0, other_reason: "",
  shipping_bill_no: "7701234", shipping_bill_date: "2026-10-05", pre_carriage: "Road", port_of_receipt: "Rajkot", exporter_ref: "EXP/REF/22",
  tax_invoice: { consignee: "TO THE ORDER", currency: "INR", total: 365034, gst: 18251.7, roundOff: 0, grandTotal: 383285.7 },
  commercial_invoice: { consignee: "Crosschannel Logistics", currency: "USD", total: 4384.8 },
  packing_list: { totalBoxes: 240, totalPacks: 960, netWeight: 326.4, grossWeight: 364.8, grandTotal: 691.2 },
  company_snapshot: { name: "Example Foods Pvt. Ltd.", address: "1 Sample Road, Testville", gstNo: "24AAAAA0000A1Z5", iecCode: "0312345678",
    accountName: "EXAMPLE FOODS PRIVATE LIMITED", bankName: "Sample Bank", bankBranch: "Sample Bank Main Branch, Testville", accountNo: "00123456789012", swift: "SAMPINBBXXX" },
  items: [line()], updated_at: "2026-10-06T09:30:00+00:00", ...over,
});
const s = shipmentFromRow(shipmentRow());
const company = shipmentCompany(s.company, {});
const round2 = (n) => Math.round((n + Number.EPSILON) * 100) / 100;

const admin = { id: "u1", name: "Sai Admin", email: "docs.export@dasfoodindia.com", role: "admin", active: true, sections: [] };
const draw = (node, extra = {}) => renderToString(
  <AppCtx.Provider value={{
    store: { ...emptyStore(), pis: [pi], finalInvoices: [s], users: [admin], ...extra },
    user: admin, loading: false, refresh: async () => {}, isAdmin: true, can: () => true,
  }}>{node}</AppCtx.Provider>).replace(/<!-- -->/g, "");
const find = (rows, label) => rows.find((r) => r.some((c) => String(c).startsWith(label)));

describe("one reading of the shipment", () => {
  const m = shipmentModel(s, pi);

  it("prices the lines in the currency of the proforma, by rate for an international one", () => {
    expect(m).toMatchObject({ intl: true, currency: "USD", subtotal: 4264.8, freight: 120, docTotal: 4384.8, exchangeRate: 83.25, converted: true, incoterm: "CIF" });
    expect(m.lines[0]).toMatchObject({ no: 1, boxes: 240, units: 960, price: 17.77, amount: 4264.8, net: 326.4, gross: 364.8, batchNo: "B-2291" });
    // and says how the goods are packed, and what one box weighs
    expect(m.lines[0]).toMatchObject({ pack: "340 g × 4", netPerBox: 1.36, grossPerBox: 1.52 });
  });

  it("takes every total from what the database stored, not from its own sums", () => {
    const odd = shipmentModel(shipmentFromRow(shipmentRow({ tax_invoice: { consignee: "X", total: 1, gst: 2, grandTotal: 6 },
      commercial_invoice: { consignee: "Y", currency: "USD", total: 9 }, packing_list: { totalBoxes: 7, totalPacks: 8, netWeight: 1.5, grossWeight: 2.5 } })), pi);
    expect(odd.tax).toMatchObject({ total: 1, gst: 2, grandTotal: 6 });
    expect(odd.commercial.total).toBe(9);
    expect(odd.packing).toEqual({ boxes: 7, units: 8, net: 1.5, gross: 2.5 });
  });

  it("reads each line's rupee rate and amount from the line itself (db/031)", () => {
    expect(m.lines[0]).toMatchObject({ inrRate: 1479.35, inrAmount: 355044 });
    expect(m.inrSubtotal).toBe(355044);
  });

  it("so the printed lines add up to the taxable value, and that value to the grand total", () => {
    expect(round2(m.inrSubtotal + m.freight * m.exchangeRate)).toBe(m.tax.total);
    expect(round2(m.tax.total * m.tax.gstPercent / 100)).toBe(m.tax.gst);
    expect(round2(m.tax.total + m.tax.gst)).toBe(m.tax.grandTotal);
    // no round off anywhere (db/030)
    expect(JSON.stringify(m)).not.toMatch(/roundOff/);
  });

  it("a line invoiced before db/031 carries no rupee figures, so they are worked out the same way", () => {
    const older = shipmentModel(shipmentFromRow(shipmentRow({ items: [line({ inrRate: undefined, inrAmount: undefined })] })), pi);
    expect(older.lines[0]).toMatchObject({ inrRate: 1479.35, inrAmount: 355044 });
  });

  it("a private-label shipment is priced by MRP, in rupees, with no conversion", () => {
    const inrPi = { ...pi, type: "domestic", currency: "INR" };
    const d = shipmentModel(shipmentFromRow(shipmentRow({ exchange_rate: 1, freight: 0, items: [line({ boxQty: 10, rate: 0, mrp: 1500, inrRate: 1500, inrAmount: 15000 })],
      tax_invoice: { consignee: "TO THE ORDER", total: 15000, gst: 750, grandTotal: 15750 }, commercial_invoice: { consignee: "X", currency: "INR", total: 15000 } })), inrPi);
    expect(d).toMatchObject({ intl: false, currency: "INR", subtotal: 15000, docTotal: 15000, converted: false });
    expect(d.commercial.converted).toBe(false);
  });

  it("without the proforma it refuses, rather than guessing the pricing basis or the currency", () => {
    expect(() => shipmentModel(s, null)).toThrow(/PI\/25-26\/014.*could not be loaded/);
  });
});

describe("the company block on a shipment's documents", () => {
  it("is the one stored on the shipment", () => {
    expect(company).toMatchObject({ accountName: "EXAMPLE FOODS PRIVATE LIMITED", bankBranch: "Sample Bank Main Branch, Testville", swift: "SAMPINBBXXX" });
  });

  it("a shipment invoiced before the profile had account name and branch takes just those two from the profile", () => {
    const old = shipmentCompany({ name: "Old Name Ltd", bankName: "Sample Bank", accountNo: "001" }, { name: "New Name Ltd", bankName: "Other Bank", accountName: "EXAMPLE BENEFICIARY", bankBranch: "Main Branch" });
    expect(old).toMatchObject({ name: "Old Name Ltd", bankName: "Sample Bank", accountNo: "001", accountName: "EXAMPLE BENEFICIARY", bankBranch: "Main Branch" });
  });

  it("a value stored on the shipment wins, even a blank one — nothing is back-filled over it", () => {
    expect(shipmentCompany({ accountName: "", bankBranch: "" }, { accountName: "LATER NAME", bankBranch: "Later Branch" })).toMatchObject({ accountName: "", bankBranch: "" });
    expect(shipmentCompany(null, null)).toMatchObject({ accountName: "", bankBranch: "" });
  });
});

describe("the Excel workbook — one sheet per document", () => {
  const com = commercialInvoiceRows(s, pi, company), tax = taxInvoiceRows(s, pi, company), pack = packingListRows(s, pi, company);

  it("has the three sheets, in the order they are printed", () => {
    expect(shipmentSheets(s, pi, company).map((x) => x.name)).toEqual(["Commercial Invoice", "Export Invoice", "Packing List"]);
    for (const r of [...com, ...tax]) expect(r.length).toBeLessThanOrEqual(SHIPMENT_PRICE_WIDTHS.length);
    for (const r of pack) expect(r.length).toBeLessThanOrEqual(SHIPMENT_PACKING_WIDTHS.length);
  });

  it("every sheet carries the one invoice number, and every number and date is labelled", () => {
    for (const [sheet, what] of [[com, "Invoice"], [tax, "Invoice"], [pack, "Packing List"]]) {
      expect(sheet).toContainEqual([`${what} No`, "DS-INV-2026-0007", "", `${what} Date`, "06/10/2026"]);
      expect(sheet).toContainEqual(["P.I. No", "PI/25-26/014", "", "P.I. Date", "03/10/2026"]);
      expect(sheet).toContainEqual(["Buyer's Order No", "PO-77", "", "Order Date", "01/10/2026"]);
      // how the goods travel, said the same way on all three (spec 2)
      expect(sheet).toContainEqual(["Shipment", "Pre-carriage by: Road", "Port of receipt: Rajkot", "Port of loading: Mundra",
        "Port of discharge: New York", "Terms of delivery: CIF", "Payment terms: 30 days against documents"]);
      // and the declaration and the bank details (spec 1.5)
      expect(sheet).toContainEqual(["We declare that this Invoice shows the actual price of goods described and that all particulars are true and correct."]);
      expect(sheet).toContainEqual(["Bank details for transfer"]);
    }
    // "Final destination" is gone from every document (spec 2)
    expect(JSON.stringify([com, tax, pack])).not.toMatch(/final destination/i);
  });

  it("the exchange rate is on the export invoice alone, under its totals and not in its heading", () => {
    const row = tax.findIndex((r) => r[0] === "Exchange Rate (1 USD = ₹)");
    expect(row).toBeGreaterThan(tax.findIndex((r) => r[0] === "GRAND TOTAL (₹)"));
    expect(tax[row]).toContain("83.25");
    expect(JSON.stringify(com)).not.toMatch(/Exchange Rate/);
    expect(JSON.stringify(pack)).not.toMatch(/Exchange Rate/);
  });

  // The owner's answer of 2026-12-05 (decisions/052): an invoice does not
  // carry the shipping bill or the exporter's reference. The fixture above
  // still has all three stored on the shipment, so if a document ever picked
  // one up again this would catch it.
  it("shows the shipping bill and the exporter's reference on no document at all", () => {
    const everything = JSON.stringify([com, tax, pack]);
    expect(everything).not.toMatch(/shipping bill/i);
    expect(everything).not.toMatch(/exporter'?s ref/i);
    expect(everything).not.toContain("7701234");
    expect(everything).not.toContain("EXP/REF/22");
  });

  it("the export invoice is the one that names us as the maker, and takes TO THE ORDER as its consignee", () => {
    expect(tax).toContainEqual(["Manufacturer/Exporter"]);
    expect(tax).toContainEqual(["Supply Meant for Export with Payment of Integrated Tax (IGST)"]);
    expect(tax).toContainEqual(["Consignee", "TO THE ORDER"]);
    // the buyer is named on every document — it is who is billed (spec 2)
    expect(tax).toContainEqual(["Buyer", "Crosschannel Imports Inc.", "Newark, NJ"]);
    for (const sheet of [com, pack]) expect(sheet).toContainEqual(["Exporter"]);
  });

  it("the lines carry the marks, the batch, the HSN, the pack and the weights of one box", () => {
    const head = com.findIndex((r) => r[0] === "Marks & Nos. / Container No.");
    expect(com[head]).toEqual(["Marks & Nos. / Container No.", "Batch No. / MFG / Best before", "HSN Code",
      "Description of Goods", "Packing", "Qty (Box)", "Rate (USD) / Per Carton", "Amount (USD)"]);
    expect(com[head + 1]).toEqual([
      "Container MSKU7654321 / Custom seal CS-1 / Vehicle GJ01AB1234 / Line seal LS-2",
      "B-2291 / MFG 01/10/2026 / Best before 30/09/2027", "20081100",
      "Peanut Butter Creamy 340g / NET Wt. 1.360 Kgs, Gr wt 1.520 Kgs",
      "340 g × 4", "240", "US$ 17.77", "4,264.80"]);
  });

  it("the commercial invoice ends on the incoterm's grand total, in the currency the lines are priced in", () => {
    const at = com.findIndex((r) => r[0] === "Total");
    expect(com.slice(at, at + 3)).toEqual([
      ["Total", "", "", "", "", "240", "", "4,264.80"],
      ["Freight (USD)", "", "", "", "", "", "", "120.00"],
      ["GRAND TOTAL CIF", "", "", "", "", "", "", "4,384.80"],
    ]);
    expect(find(com, "Amount in words")[0]).toBe("Amount in words: CIF US Dollars four thousand three hundred eighty four and eighty cents only");
    const bank = com.findIndex((r) => r[0] === "Bank details for transfer");
    expect(com.slice(bank + 1, bank + 6)).toEqual([
      ["Account Name:", "EXAMPLE FOODS PRIVATE LIMITED"], ["Bank:", "Sample Bank"], ["Branch:", "Sample Bank Main Branch, Testville"],
      ["Account Number:", "00123456789012"], ["Swift Code:", "SAMPINBBXXX"],
    ]);
    expect(typeof defangRows(com).find((r) => r[0] === "Account Number:")[1]).toBe("string");
  });

  it("a commercial invoice issued in rupees for a dollar proforma prices the lines in dollars and converts under them", () => {
    const inr = shipmentFromRow(shipmentRow({ commercial_invoice: { consignee: "Crosschannel Logistics", currency: "INR", total: 365034 } }));
    const rows = commercialInvoiceRows(inr, pi, company);
    expect(rows).toContainEqual(["Exchange rate (₹ per USD)", "", "", "", "", "", "", "83.25"]);
    expect(rows).toContainEqual(["Total (INR)", "", "", "", "", "", "", "3,65,034.00"]);
    expect(find(rows, "Amount in words")[0]).toMatch(/^Amount in words: CIF Rupees three lakh sixty five thousand thirty four only$/);
  });

  it("the export invoice runs from its own rupee lines to the grand total", () => {
    const head = tax.findIndex((r) => r[0] === "Marks & Nos. / Container No.");
    expect(tax[head][6]).toBe("Rate (INR) / Per Carton");
    expect(tax[head + 1].slice(6)).toEqual(["₹ 1,479.35", "3,55,044.00"]);
    expect(tax.slice(head + 2, head + 7)).toEqual([
      ["Total Amount", "", "", "", "", "240", "", "3,55,044.00"],
      ["Freight (₹)", "", "", "", "", "", "", "9,990.00"],
      ["Taxable value (₹)", "", "", "", "", "", "", "3,65,034.00"],
      ["IGST @ 5%", "", "", "", "", "", "", "18,251.70"],
      ["GRAND TOTAL (₹)", "", "", "", "", "", "", "3,83,285.70"],
    ]);
    expect(find(tax, "Amount in words")[0]).toBe("Amount in words: Rupees three lakh eighty three thousand two hundred eighty five and seventy paise only");
    expect(JSON.stringify(tax)).not.toMatch(/round off/i);
  });

  it("every document says the weights the packing list says", () => {
    for (const sheet of [com, tax, pack]) {
      expect(sheet).toContainEqual(["NET WEIGHT: 326.400 KGS"]);
      expect(sheet).toContainEqual(["GROSS WEIGHT: 364.800 KGS"]);
    }
  });

  it("the packing list gives boxes AND units and the weights, and asks for the set back", () => {
    const head = pack.findIndex((r) => r[0] === "Marks & Nos. / Container No.");
    expect(pack[head].slice(6)).toEqual(["Qty (Nos)", "Net Wt. (Kgs)", "Gross Wt. (Kgs)"]);
    expect(pack[head + 1].slice(5)).toEqual(["240", "960", "326.400", "364.800"]);
    expect(pack[head + 2]).toEqual(["Grand Total", "", "", "", "", "240", "960", "326.400", "364.800"]);
    expect(pack).toContainEqual(["TOTAL CARTONS: 240"]);
    expect(pack).toContainEqual(["Please seal & sign and return to us by Email/Fax."]);
    // A packing list carries no prices.
    expect(JSON.stringify(pack)).not.toMatch(/17\.77|4,264\.80|Rate \(|Amount \(/);
  });

  it("every sheet's bank block ends with the IFSC, when the profile holds one", () => {
    const withIfsc = shipmentCompany({ ...s.company, ifsc: "SAMP0000001" }, {});
    const sheets = shipmentSheets(s, pi, withIfsc);
    for (const sheet of sheets) {
      const at = sheet.rows.findIndex((r) => r[0] === "Swift Code:");
      expect(at, sheet.name).toBeGreaterThan(-1);
      expect(sheet.rows[at + 1], sheet.name).toEqual(["IFSC Code:", "SAMP0000001"]);
    }
    // and a shipment whose profile has none says nothing about it
    const without = shipmentCompany({ ...s.company, ifsc: "" }, {});
    expect(JSON.stringify(shipmentSheets(s, pi, without).map((x) => x.rows))).not.toMatch(/IFSC/i);
  });

  it("a shipment invoiced before db/039 takes the code from the profile today", () => {
    const { ifsc, ...older } = { ...s.company, ifsc: "SAMP0000001" };
    expect(shipmentCompany(older, { ifsc: "HDFC0000123" }).ifsc).toBe("HDFC0000123");
    // but a stored value, even a blank one, still wins
    expect(shipmentCompany({ ...older, ifsc: "" }, { ifsc: "HDFC0000123" }).ifsc).toBe("");
  });
});

describe("the printed set — three pages", () => {
  const html = draw(<ShipmentDocuments s={s} pi={pi} company={company} />);
  const pages = html.split('<div class="doc house">').slice(1);

  it("is three documents, each its own page, in the order they are printed", () => {
    expect(pages).toHaveLength(3);
    expect(pages[0]).toContain("<h1>Commercial Invoice</h1>");
    expect(pages[1]).toContain("<h1>Export Invoice</h1>");
    expect(pages[2]).toContain("<h1>Packing List</h1>");
    expect(readFileSync(join(ROOT, "src", "tokens.css"), "utf8")).toMatch(/#print-portal \.doc \+ \.doc \{ break-before: page;/);
  });

  it("says what the workbook says", () => {
    for (const x of ["Exporter", "DS-INV-2026-0007", "PI/25-26/014", "Buyer&#x27;s Order No", "Crosschannel Imports Inc.",
      "Pre-carriage by: Road", "Port of receipt: Rajkot", "Container MSKU7654321", "Custom seal CS-1", "Line seal LS-2",
      "NET Wt. 1.360 Kgs, Gr wt 1.520 Kgs", "340 g × 4", "US$ 17.77", "4,264.80",
      "Freight (USD)", "GRAND TOTAL CIF", "4,384.80", "NET WEIGHT: 326.400 KGS",
      "CIF US Dollars four thousand three hundred eighty four and eighty cents only",
      "We declare that this Invoice shows the actual price"]) expect(pages[0], x).toContain(x);
    for (const x of ["Manufacturer/Exporter", "Supply Meant for Export with Payment of Integrated Tax (IGST)",
      "Exchange Rate (1 USD = ₹)", "TO THE ORDER", "Rate (INR)", "₹ 1,479.35", "3,55,044.00",
      "Taxable value (₹)", "IGST @ 5%", "18,251.70", "GRAND TOTAL (₹)", "3,83,285.70"]) expect(pages[1], x).toContain(x);
    for (const x of ["B-2291", "MFG 01/10/2026", "Best before 30/09/2027", "960", "326.400", "364.800",
      "TOTAL CARTONS: 240", "Please seal &amp; sign and return to us by Email/Fax."]) expect(pages[2], x).toContain(x);
    expect(pages[2]).not.toMatch(/17\.77|4,264\.80/);
    // this fixture's profile carries no IFSC, so no document shows a line for it
    expect(html).not.toMatch(/IFSC/i);
    expect(html).not.toMatch(/round off/i);
  });

  it("the bank details are on all three, and one that is not on file prints as missing", () => {
    expect(pages.filter((p) => p.includes("Bank details for transfer"))).toHaveLength(3);
    const bare = draw(<ShipmentDocuments s={s} pi={pi} company={shipmentCompany({ name: "Example Foods" }, {})} />);
    expect(bare).toContain("Account Name:</span> —");
    expect(bare).toContain("Account Number:</span> —");
  });
});

describe("the shipments list and the edit form", () => {
  it("every shipment offers View set, Edit and Download", () => {
    const html = draw(<ShipmentsPage />);
    expect(html).toMatch(/<th[^>]*>Actions<\/th>/);
    expect(html).toContain("View set");
    expect(html).toMatch(/aria-label="Edit DS-INV-2026-0007"/);
    expect(html).toMatch(/aria-label="Download DS-INV-2026-0007"/);
  });

  it("the edit form opens with the shipment as it stands, and saves rather than generates", () => {
    const html = draw(<ShipmentForm pi={pi} editing={s} onSave={async () => {}} onCancel={() => {}} error="" />);
    expect(html).toContain("Edit shipment DS-INV-2026-0007");
    expect(html).toContain("The number and date can be corrected here");
    for (const v of ["83.25", "MSKU7654321", "GJ01AB1234", "CS-1", "LS-2", "B-2291", "2027-09-30", "240", "120", "TO THE ORDER",
      // and how the goods reach the port (db/031); the shipping bill and the
      // exporter's ref are not asked for at all (decisions/052)
      "Road", "Rajkot"]) {
      expect(html, v).toMatch(new RegExp(`value="${v}"`));
    }
    expect(html).toMatch(/<option value="Crosschannel Logistics" selected="">/);
    expect(html).toContain("Save changes");
    expect(html).not.toContain("Generate document set");
    expect(html).not.toContain("Save draft");
  });

  it("asks how the goods reach the port, with pre-carriage by road and IGST at 5%", () => {
    const html = draw(<ShipmentForm pi={pi} onSave={async () => {}} onCancel={() => {}} error="" />);
    for (const label of ["Pre-carriage by", "Port of receipt", "IGST % (export invoice)"]) expect(html, label).toContain(label);
    expect(html).toMatch(/value="Road"/);
    expect(html).toMatch(/value="5"/);
    for (const k of ["preCarriage", "portOfReceipt"]) expect(SHIPMENT_KEYS, k).toContain(k);
  });

  it("does not ask for the shipping bill or the exporter's reference (decisions/052)", () => {
    const html = draw(<ShipmentForm pi={pi} onSave={async () => {}} onCancel={() => {}} error="" />);
    for (const label of ["Shipping bill no.", "Shipping bill date", "Exporter&#x27;s ref"]) {
      expect(html, label).not.toContain(label);
    }
    expect(html).not.toContain("7701234");
    expect(html).not.toContain("EXP/REF/22");
    for (const k of ["shippingBillNo", "shippingBillDate", "exporterRef"]) {
      expect(SHIPMENT_KEYS, k).not.toContain(k);
    }
  });

  it("the consignee already on the shipment stays on offer even if the proforma no longer lists it", () => {
    const other = shipmentFromRow(shipmentRow({ commercial_invoice: { consignee: "Somebody Else FZE", currency: "USD", total: 4384.8 } }));
    const html = draw(<ShipmentForm pi={pi} editing={other} onSave={async () => {}} onCancel={() => {}} error="" />);
    expect(html).toMatch(/<option value="Somebody Else FZE" selected="">/);
  });

  it("an edit carries the id and the version it was opened from; a new shipment carries neither", () => {
    expect(s.updatedAt).toBe("2026-10-06T09:30:00+00:00");
    for (const k of ["id", "expectedUpdatedAt", "piId", "items"]) expect(SHIPMENT_KEYS).toContain(k);
    expect(Object.keys(pick({ id: undefined, expectedUpdatedAt: undefined, piId: "p", items: [] }, SHIPMENT_KEYS)).sort()).toEqual(["items", "piId"]);
    // db/050 added the container keys, which are read off each container of
    // the list rather than off the payload's top level.
    expect(RPC_CONTRACT.save_shipment.slice(0, SHIPMENT_KEYS.length)).toEqual(SHIPMENT_KEYS);
    expect(RPC_CONTRACT.create_shipment).toBeUndefined();
    expect(appSource).toContain('call("save_shipment"');
    expect(appSource).not.toContain('call("create_shipment"');
  });
});

describe("what the database does with an edit", () => {
  const body = fn("save_shipment", sql031);
  const update = /update public\.shipments set([\s\S]*?)returning \* into v_row;/.exec(body)[1];

  it("only from the version that was opened, with the row locked", () => {
    expect(body).toMatch(/from public\.shipments where id = v_id and deleted_at is null for update;/);
    expect(body).toMatch(/v_old\.updated_at <> \(p ->> 'expectedUpdatedAt'\)::timestamptz/);
    expect(body).toContain("has_access('shipments')");
  });

  it("does not move the proforma, the buyer, the author or the company block", () => {
    expect(update).not.toMatch(/\b(proforma_id|proforma_no|proforma_date|buyer_name|buyer_address|order_no|order_date|company_snapshot|created_by|created_at)\s*=/);
    // The number and the date are typed by hand (db/030), so an edit may
    // correct them — but only when one is typed; otherwise they stand.
    for (const column of ["doc_no", "tax_doc_no", "commercial_doc_no"]) {
      expect(update).toMatch(new RegExp(`\\b${column}\\s*=\\s*case when v_no_in <> '' then v_no_in else ${column} end`));
    }
    expect(update).toContain("doc_date  = coalesce(v_date, doc_date)");
    expect(body).toContain("'Shipment edited', 'shipment', v_row.id::text");
    expect(body).toContain("to_jsonb(v_old), to_jsonb(v_row)");
  });

  it("works every total out once, for invoicing and editing alike, and takes no new number on an edit", () => {
    for (const once of ["into v_boxes, v_packs, v_net, v_gross, v_base",
      "v_inr_total := round(v_inr_base + (v_freight + v_other) * v_exch, 2);",
      "'grandTotal', v_inr_total + v_gst + v_round", "'currency', v_com_cur, 'total', v_com_total", "'grandTotal', v_net + v_gross"]) {
      expect(body.split(once), once).toHaveLength(2);
    }
    // the rupee figures are worked out once and stored on the line (db/031)
    expect(body).toContain("jsonb_build_object('inrRate', r, 'inrAmount', round(public._num(e ->> 'boxQty') * r, 2)) order by ord");
    expect(body).not.toContain("v_inr_total := round(v_doc_total * v_exch, 2);");
    expect(update).toContain("tax_invoice = v_tax_doc, commercial_invoice = v_com_doc, packing_list = v_pack");
    // The edit returns before the number is allocated.
    expect(body.indexOf("return jsonb_build_object('id', v_row.id, 'doc_no', v_row.doc_no);")).toBeLessThan(body.indexOf("v_no := public._alloc_doc_no('final');"));
    const defined = readdirSync(join(ROOT, "db")).filter((f) => f.endsWith(".sql"))
      .filter((f) => /^create or replace function public\.save_shipment\(/m.test(readFileSync(join(ROOT, "db", f), "utf8")));
    // db/030 to db/033 rewrote it; the last file in the ledger is the live
    // one. db/032 widened the company block it freezes; db/033 put the freight
    // inside the rates.
    expect(defined).toEqual(["016_edit_shipment.sql", "030_typed_invoice_number_and_no_round_off.sql",
      "031_export_document_fields.sql", "032_company_profile_details.sql", "033_freight_into_rate.sql",
      // db/036 gave it the invoice's own payment term (decisions/064); db/039
      // froze the IFSC onto the company block it stores (decisions/068).
      // db/040 gave it the document format, frozen with the company block;
      // db/041 made that format a named shape, copied from the party master.
      "036_shipment_payment_term.sql", "039_shipment_snapshot_ifsc.sql", "040_document_format.sql",
      "041_named_document_shapes.sql", "042_document_line_fills.sql"]);
  });

  it("stores what the export documents carry of their own, on both branches", () => {
    expect(update).toContain("shipping_bill_no = v_sb_no, shipping_bill_date = v_sb_date, pre_carriage = v_pre");
    expect(update).toContain("port_of_receipt = v_receipt, exporter_ref = v_ref");
    expect(body).toContain("v_sb_no, v_sb_date, v_pre, v_receipt, v_ref,");
    expect(sql031).toContain("add column if not exists shipping_bill_no   text not null default ''");
  });

  it("the company block on a new shipment has account name and branch, and no IFSC", () => {
    expect(body).toContain("'accountName', c.account_name, 'bankBranch', c.bank_branch,");
    expect(body).not.toMatch(/ifsc/i);
  });

  it("the two entry points that only create cannot be turned into an edit", () => {
    for (const name of ["create_shipment", "raise_from_draft"]) {
      expect(fn(name), name).toContain("public.save_shipment(p - 'id' - 'expectedUpdatedAt')");
      expect(fn(name), name).toMatch(/has_access\(/);
    }
    expect(fn("create_shipment")).not.toMatch(/insert into|update public/);
    expect(fn("raise_from_draft")).toContain("public.save_proforma(p - 'id' - 'expectedUpdatedAt')");
  });
});

// The heading of the three international documents (decisions/053), against
// the owner's own two screenshots: the letterhead, the title, and six numbers.
// Class prevented: anything at all creeping back into the heading — a PAN, a
// shipping bill, an exchange rate, a licence number.
describe("the heading of a document", () => {
  const m = () => shipmentDocModel(s, pi, company);

  it("ends the letterhead with the GSTIN and the I.E. Code, and nothing else", () => {
    expect(m().companyIds).toBe("GSTIN No.: 24AAAAA0000A1Z5   I.E. Code: 0312345678");
  });

  it("carries no PAN, no FSSAI, no UDYAM and no CIN on any document", () => {
    const everything = JSON.stringify(shipmentDocModel(s, pi,
      { ...company, panNo: "AAAAA0000A", cin: "U15400GJ2010PTC000000", udyam: "UDYAM-GJ-00-0000000", fssai: "10000000000000" }))
      + shipmentSheets(s, pi, company).map((sh) => JSON.stringify(sh.rows)).join("");
    expect(everything).not.toMatch(/pan no/i);
    expect(everything).not.toMatch(/udyam/i);
    expect(everything).not.toMatch(/fssai/i);
    expect(everything).not.toMatch(/\bcin\b/i);
  });

  it("gives each document the six numbers the owner listed, in that order", () => {
    const [com, tax, pack] = m().pages.map((p) => p.details);
    const numbers = (label) => [[`${label} No`, "DS-INV-2026-0007"], [`${label} Date`, "06/10/2026"],
      ["P.I. No", "PI/25-26/014"], ["P.I. Date", "03/10/2026"],
      ["Buyer's Order No", "PO-77"], ["Order Date", "01/10/2026"]];
    expect(com).toEqual(numbers("Invoice"));
    expect(tax).toEqual(numbers("Invoice"));
    // the packing list numbers itself a packing list, though the number is the same
    expect(pack).toEqual(numbers("Packing List"));
  });

  it("says no carton total inside the description of goods, on any document", () => {
    const docs = m();
    expect(JSON.stringify(docs.pages.map((p) => p.lines))).not.toMatch(/carton/i);
    // the boxes are still counted in the Qty column, under it, and on the
    // packing list (decisions/054)
    expect(docs.pages[0].totals.flat().map((c) => String(c.text))).toContain("240");
    expect(docs.pages[2].notes[0]).toBe("TOTAL CARTONS: 240");
  });

  it("puts the pack alone in the packing column, not the product's name again", () => {
    const named = shipmentFromRow(shipmentRow({
      items: [{ ...shipmentRow().items[0], name: "Peanut Butter Creamy 340g",
        secondaryName: "Peanut Butter Creamy 340g 340g x 12 Jar" }],
    }));
    for (const page of shipmentDocModel(named, pi, company).pages) {
      expect(page.lines[0][4]).toBe("340g x 12 Jar");
    }
  });

  it("names the consignee with its full address on all three documents", () => {
    const [com, tax, pack] = m().pages.map((p) => p.left[1]);
    expect(com).toEqual({ label: "Consignee", lines: ["Crosschannel Logistics", "Port Newark"], nameFirst: true });
    expect(pack).toEqual(com);
    // TO THE ORDER is a bank's endorsement, not a company: it has no address
    expect(tax).toEqual({ label: "Consignee", lines: ["TO THE ORDER"], nameFirst: true });
  });

  it("gives the buyer's own address when the buyer is its own consignee", () => {
    const own = shipmentFromRow(shipmentRow({
      commercial_invoice: { consignee: "Crosschannel Imports Inc.", currency: "USD", total: 4384.8 },
      tax_invoice: { ...shipmentRow().tax_invoice, consignee: "Crosschannel Imports Inc." },
    }));
    for (const page of shipmentDocModel(own, pi, company).pages) {
      expect(page.left[1].lines).toEqual(["Crosschannel Imports Inc.", "Newark, NJ"]);
    }
  });

  it("names an alternative consignee by name alone rather than giving it somebody else's address", () => {
    const other = shipmentFromRow(shipmentRow({
      commercial_invoice: { consignee: "Somebody Else FZE", currency: "USD", total: 4384.8 },
    }));
    expect(shipmentDocModel(other, pi, company).pages[0].left[1].lines).toEqual(["Somebody Else FZE"]);
  });

  it("carries the consignee's address into the Excel sheets too", () => {
    const rows = commercialInvoiceRows(s, pi, company);
    expect(rows).toContainEqual(["Consignee", "Crosschannel Logistics", "Port Newark"]);
  });

  it("gives each document the title the owner listed, the IGST line under the export invoice's", () => {
    expect(m().pages.map((p) => [p.title, p.subtitle])).toEqual([
      ["Commercial Invoice", ""],
      ["Export Invoice", "Supply Meant for Export with Payment of Integrated Tax (IGST)"],
      ["Packing List", ""],
    ]);
  });

  it("keeps the exchange rate out of the heading and under the export invoice's totals", () => {
    const docs = m();
    expect(JSON.stringify(docs.pages.map((p) => p.details))).not.toMatch(/exchange/i);
    expect(docs.pages[1].totals.flat().map((c) => String(c.text))).toContain("Exchange Rate (1 USD = ₹)");
    expect(docs.pages[1].totals.flat().map((c) => String(c.text))).toContain("83.25");
  });

  it("prints no exchange rate at all on an invoice already in rupees", () => {
    const rupees = { ...s, exchangeRate: 1, commercialInvoice: { ...s.commercialInvoice, currency: "INR" } };
    const inr = { ...pi, currency: "INR" };
    const docs = shipmentDocModel(rupees, inr, company);
    expect(JSON.stringify(docs.pages)).not.toMatch(/exchange rate/i);
  });
});
