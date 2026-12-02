// The proforma's header block and its shipment details (decisions/015, as
// rearranged by decisions/038). Class prevented: a number or date printed with
// no label saying what it is; an order number and its date run together; a
// "Currency: USD" line the owner asked to be rid of; capitals forced by style;
// the PDF and the Excel disagreeing about any of it.
import React from "react";
import { describe, it, expect } from "vitest";
import { renderToString } from "react-dom/server";
import { ProformaDocument } from "../src/app.jsx";
import { proformaSheetRows, proformaModel } from "../src/lib/documents.js";

const pi = (over = {}) => ({
  id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa", docNo: "1", date: "2026-10-06", type: "domestic",
  buyerName: "Sample Buyer Ltd", buyerAddress: "Mumbai", consigneeName: "Sample Foods Pvt Ltd", consigneeAddress: "Bhandup, Mumbai",
  currency: "INR", shipmentTerm: "Ex- Factory", paymentTerm: "50% advance and rest 50% against goods received.",
  buyerOrderNo: "-", buyerOrderDate: "2026-10-05", conditions: "", additionalDetails: "",
  totalBoxes: 10, totalValue: 0, taxableValue: 15000, taxRate: 5, taxAmount: 750, grandTotal: 15750,
  items: [{ id: "l1", name: "Private Label PB 1kg", hsn: "20081100", boxQty: 10, rate: 0, mrp: 1500, packsPerBox: 6 }], ...over,
});
const usd = (over = {}) => pi({ type: "international", currency: "USD", shipmentTerm: "FOB", totalValue: 177.7, grandTotal: 177.7,
  items: [{ id: "l1", name: "Peanut Butter Creamy 340g", hsn: "20081100", boxQty: 10, rate: 17.77, mrp: 0, packsPerBox: 6 }], ...over });
const print = (p) => renderToString(<ProformaDocument pi={p} company={{}} />).replace(/<!-- -->/g, "");
// The header's label/value rows, as printed.
const details = (html) => [...html.matchAll(/<tr><td class="muted">([^<]*)<\/td><td>(.*?)<\/td><\/tr>/g)].map((m) => [m[1], m[2].replace(/<[^>]+>/g, "")]);

describe("the header block says what each thing is", () => {
  it("the number is labelled PI No., the date PI date — the number in bold", () => {
    const html = print(pi());
    expect(details(html).slice(0, 2)).toEqual([["PI No.", "1"], ["PI date", "06/10/2026"]]);
    expect(html).toContain('<td class="muted">PI No.</td><td><b>1</b></td>');
  });

  it("the buyer's order number and its date are two labelled rows, in that order, after the PI's own", () => {
    expect(details(print(pi({ docNo: "PI/25-26/014", buyerOrderNo: "PO-77" })))).toEqual([
      ["PI No.", "PI/25-26/014"], ["PI date", "06/10/2026"], ["Buyer order no.", "PO-77"], ["Buyer order date", "05/10/2026"],
    ]);
  });

  it("a proforma with no buyer order prints neither order row", () => {
    expect(details(print(pi({ buyerOrderNo: "" })))).toEqual([["PI No.", "1"], ["PI date", "06/10/2026"]]);
  });

  it("the Excel sheet uses the same labels, and leaves out the order row when there is none", () => {
    const rows = proformaSheetRows(pi({ docNo: "PI/25-26/014", buyerOrderNo: "PO-77" }), {});
    expect(rows).toContainEqual(["PI No.", "PI/25-26/014", "", "PI date", "06/10/2026"]);
    expect(rows).toContainEqual(["Buyer order no.", "PO-77", "", "Buyer order date", "05/10/2026"]);
    expect(proformaSheetRows(pi({ buyerOrderNo: "" }), {}).some((r) => r[0] === "Buyer order no.")).toBe(false);
  });
});

describe("the shipment details — and no currency line", () => {
  it("shipment and payment terms are labelled, in the third box beside the parties", () => {
    const m = proformaModel(pi(), {});
    expect(m.shipment.label).toBe("Shipment details");
    expect(m.shipment.rows).toEqual([["Shipment terms", "Ex- Factory"], ["Payment terms", "50% advance and rest 50% against goods received."]]);
    expect(print(pi())).toContain('<span class="muted">Shipment terms:</span> Ex- Factory');
  });

  it("neither a dollar nor a rupee proforma prints a Currency line (decisions/038)", () => {
    for (const p of [pi(), usd()]) {
      expect(print(p)).not.toMatch(/Currency:/);
      expect(proformaSheetRows(p, {}).some((r) => r[0] === "Currency")).toBe(false);
    }
  });

  it("the currency is where it means something: the price and amount headings, the grand total, the words", () => {
    const d = print(usd());
    expect(d).toContain(">Rate / box (USD)</th>");
    expect(d).toContain(">Amount (USD)</th>");
    expect(d).toContain("Grand total (USD)");
    expect(d).toMatch(/Amount in words: U\.S\. DOLLARS One Hundred Seventy-Seven And Seventy Cents Only\./);
    const r = print(pi());
    expect(r).toContain(">MRP / box (INR)</th>");
    expect(r).toContain(">Taxable value (INR)</th>");
    expect(r).toContain("Grand total (INR)");
    expect(r).toMatch(/Amount in words: INDIAN RUPEES Fifteen Thousand Seven Hundred Fifty Only\./);
  });

  it("the Excel sheet labels its columns the same way", () => {
    expect(proformaSheetRows(usd(), {})).toContainEqual(["Sr. no.", "Description of goods", "HSN code", "Boxes", "Units", "Rate / box (USD)", "Amount (USD)"]);
    expect(proformaSheetRows(pi(), {})).toContainEqual(["Sr. no.", "Description of goods", "HSN code", "Boxes", "Units", "MRP / box (INR)", "Taxable value (INR)"]);
    expect(proformaSheetRows(pi(), {})).toContainEqual(["Shipment terms", "Ex- Factory", "", "Payment terms", "50% advance and rest 50% against goods received."]);
  });
});

describe("sentence case throughout (decisions/038)", () => {
  const css = require("node:fs").readFileSync(require("node:path").join(__dirname, "..", "src", "tokens.css"), "utf8");
  const word = require("node:fs").readFileSync(require("node:path").join(__dirname, "..", "src", "lib", "word.js"), "utf8");

  it("the printed proforma turns off every capitals rule the shared document style has", () => {
    expect(css).toMatch(/#print-portal \.doc\.pi h1 \{ text-transform: none;/);
    expect(css).toMatch(/#print-portal \.doc\.pi th \{ text-transform: none;/);
    expect(print(pi())).toContain('<div class="doc pi">');
  });

  it("the Word proforma asks for no capitals anywhere", () => {
    const builder = word.slice(word.indexOf("export function buildProformaDocx("), word.indexOf("export const quotationWordName"));
    expect(builder).not.toMatch(/caps: true/);
    expect(builder).toContain("priceTable(m.columns, m.lines, m.totals, { caps: false })");
  });

  it("every label the proforma prints is in sentence case — no word after the first is capitalised (PI No. keeps its usual form)", () => {
    const m = proformaModel(pi({ buyerOrderNo: "PO-1", portOfLoading: "Mundra" }), {});
    const labels = [m.title, ...m.details.map((d) => d[0]), ...m.parties.map((p) => p.label), m.shipment.label,
      ...m.shipment.rows.map((r) => r[0]), ...m.columns.map((c) => c.label.replace(/\((USD|INR)\)/, "")), m.bank.title, ...m.bank.rows.map((r) => r[0]), m.signatory];
    for (const l of labels.filter((x) => x !== "PI No.")) expect(l.split(/\s+/).slice(1).filter((w) => /^[A-Z][a-z]/.test(w)), l).toEqual([]);
    expect(labels.some((l) => l === l.toUpperCase() && /[A-Z]{3}/.test(l))).toBe(false);
  });
});
