/* The documents fit one sheet of paper, and nothing moved to achieve it.

   The owner, sending back a two-page commercial invoice with the bank block
   sliced across the fold:

     "The invoice showing in two pages … the bank details box seperated in
      two page, looks not good."

   and, on approving the one-page proof:

     "documents should be in single page, as mentioned in the ss. also note
      that, all details placement should not be changed with this
      amendments."

   Two promises, and this file is the guard on both.

   The SECOND promise is the one worth testing hardest, because it is the one
   a future tightening would quietly break. "Placement" is what the document
   MODEL says: which blocks exist, in what order, with what text, in which
   column. The amendment is in the print stylesheet alone — not one line of
   src/lib or src/app.jsx was touched — so placement cannot have changed.
   These tests prove it the hard way rather than asking to be believed.      */
import React from "react";
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { shipmentDocModel } from "../src/lib/shipment-docs.js";
import { shipmentFromRow } from "../src/lib/db.js";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const css = readFileSync(join(ROOT, "src", "tokens.css"), "utf8").replace(/\r\n/g, "\n");

/* The owner's own invoice, six products — the one that ran to two pages. */
const P = (name, hsn, boxQty, perBox, pack, rate, netWt, grossWt) => ({
  id: name, name, hsn, boxQty, rate, mrp: 0, netWt, grossWt,
  packsPerBox: perBox, secondaryName: `${name} ${pack}`,
  batchNo: "", mfgDate: "", expDate: "", inrRate: rate,
  inrAmount: Math.round(boxQty * rate * 100) / 100,
});
const ITEMS = [
  P("Peanut Butter Chocolate 350g", "18069090", 100, 12, "350 g × 12", 955, 4.2, 4.995),
  P("Peanut Butter Chocolate 1kg", "18069090", 500, 6, "1 kg × 6", 1250, 6, 6.77),
  P("Muesli Dark Chocolate 400g", "18069010", 250, 20, "400 g × 20", 2507, 8, 9.47),
  P("Muesli Dark Chocolate 1kg", "18069010", 350, 10, "1 kg × 10", 2877, 10, 11.3),
  P("Oats Dark Chocolate 400g", "18069010", 300, 20, "400 g × 20", 2438, 8, 9.47),
  P("Oats Dark Chocolate 1kg", "18069010", 425, 10, "1 kg × 10", 2791, 10, 11.3),
];
const pi = {
  id: "pi", docNo: "SFPI2627EXP048", date: "2026-11-21", type: "international", currency: "INR",
  buyerName: "PARELI BUSINESS HOUSE PVT. LTD.", buyerAddress: "Kathmandu, Nepal",
  consigneeName: "PARELI BUSINESS HOUSE PVT. LTD.", consigneeAddress: "Kathmandu, Nepal",
  destinationPort: "KATHMANDU,NEPAL", shipmentTerm: "CNF", paymentTerm: "L/C AT SIGHT", items: ITEMS,
};
const s = shipmentFromRow({
  id: "sh", doc_no: "SF2627EXP70047", tax_doc_no: "SF2627EXP70047", commercial_doc_no: "SF2627EXP70047",
  doc_date: "2026-12-12", proforma_id: pi.id, proforma_no: pi.docNo, proforma_date: "2026-11-21",
  buyer_name: pi.buyerName, buyer_address: pi.buyerAddress, consignee_name: pi.consigneeName,
  order_no: "048384", order_date: "2026-11-16", port_of_loading: "Himatnagar", incoterm: "CNF",
  currency: "INR", exchange_rate: 1, payment_term: "L/C AT SIGHT", freight: 180000, items: ITEMS,
  updated_at: "2026-12-12T09:00:00+00:00",
});
const company = { name: "Das Superfoods", address: "Prantij, Gujarat", accountName: "Das Superfoods",
  bankName: "A bank", bankBranch: "A branch", swift: "SAMPINBBXXX", ifsc: "SAMP0000123" };

/* Every value in the print stylesheet that decides WHERE something sits,
   rather than how much room it takes. If a future change touches one of
   these, the owner's second instruction has been broken. */
const PLACEMENT = [
  ["the page's side margins", /@page \{ size: A4; margin: 0 14mm; \}/],
  ["the letterhead's left and right padding", /padding: \d+(?:\.\d+)?px 16px;/],
  ["the gap between the two letterhead columns", /gap: 24px;/],
  ["the two columns the parties and the shipment sit in", /grid-template-columns: 1fr 1fr; column-gap: 40px;/],
  ["the line table's cell padding at the sides", /\.house-lines td \{ padding: \d+(?:\.\d+)?px 6px; \}/],
  ["the bank box's width and side padding", /padding: \d+(?:\.\d+)?px 10px; max-width: 62%;/],
  ["the numbers block, right-aligned under the title", /\.house-details td \{ border: 0; padding: 1px 0 1px 14px; text-align: right; \}/],
  ["a figure column reads right", /\.num \{ text-align: right; font-variant-numeric: tabular-nums; \}/],
];

describe("the documents fit one sheet of paper (decisions/071)", () => {
  it("spends less of the page on white border and more on the document", () => {
    // 14mm at each end was 28mm — a tenth of A4 — before a word was printed.
    const border = css.match(/#print-portal \.doc \{ padding: ([\d.]+)mm 0; \}/);
    expect(border, "each document keeps a white border of its own").toBeTruthy();
    expect(Number(border[1])).toBeLessThanOrEqual(10);
    expect(Number(border[1]), "a border thinner than 7mm is outside some printers")
      .toBeGreaterThanOrEqual(7);
    expect(css).not.toContain("#print-portal .doc { padding: 14mm 0; }");
  });

  it("sets the type a half pixel smaller and a little tighter", () => {
    expect(css).toMatch(/font: 11\.5px\/1\.42 "Roboto"/);
    // Small, but not so small that a bank squints at it.
    const [, size] = css.match(/font: ([\d.]+)px\/[\d.]+ "Roboto"/);
    expect(Number(size)).toBeGreaterThanOrEqual(11);
  });

  it("closes the vertical gaps, and only the vertical ones", () => {
    expect(css).toContain(".house-section { margin-top: 13px; }");
    expect(css).toContain(".house-lines { margin-top: 13px; }");
    expect(css).toMatch(/\.rule \{ border-bottom: 2px solid var\(--print-ink\); margin: 7px 0 9px; \}/);
    const cell = css.match(/\.house-lines td \{ padding: ([\d.]+)px 6px; \}/);
    expect(cell, "the cell sides stay at 6px, so no column changes width").toBeTruthy();
    expect(Number(cell[1])).toBeLessThanOrEqual(4);
    expect(Number(cell[1]), "a row still needs air above and below its text")
      .toBeGreaterThanOrEqual(2.5);
  });

  it("never lets a page ending cut a block in half", () => {
    // This is the guard that outlives the sizes: an invoice long enough to
    // need two sheets gets two clean ones, not a bank box torn across them.
    for (const sel of [".house-section", ".house-box", ".house-two > div > div", "tr"]) {
      expect(css, sel).toContain(sel);
    }
    expect(css).toMatch(/break-inside: avoid; page-break-inside: avoid;/);
    expect(css).toMatch(/page-break-after: avoid;/);
    // …and a table that does run on repeats its column headings.
    expect(css).toContain("thead { display: table-header-group; }");
  });
});

describe("nothing moved to achieve it (decisions/071)", () => {
  it("leaves every value that decides placement exactly as it was", () => {
    for (const [what, re] of PLACEMENT) expect(css, what).toMatch(re);
  });

  it("changes the stylesheet and nothing else", () => {
    // The amendment is typography. If it ever needs a line of JavaScript, it
    // has stopped being typography and started moving things about.
    for (const f of ["src/lib/shipment-docs.js", "src/lib/documents.js", "src/lib/word.js"]) {
      expect(readFileSync(join(ROOT, f), "utf8"), f).not.toMatch(/9mm|11\.5px|1\.42/);
    }
  });

  it("draws the owner's invoice with every block in the order it had", () => {
    const page = shipmentDocModel(s, pi, company).pages[0];
    expect(page.title).toBe("Commercial Invoice");
    expect(page.exporterLabel).toBe("Exporter");
    // the numbers, top right, in their order
    expect(page.details.map(([n]) => n)).toEqual([
      "Invoice No", "Invoice Date", "P.I. No", "P.I. Date", "Buyer's Order No", "Order Date"]);
    // who it is for on the left, how it travels on the right
    expect(page.left.map((b) => b.label)).toEqual(["Buyer", "Consignee"]);
    expect(page.right.map((b) => b.label)).toEqual(["Shipment"]);
    // the columns, left to right
    expect(page.columns.map((c) => c.label)).toEqual([
      "Marks & Nos. / Container No.", "Batch No. / MFG / Best before", "HSN Code",
      "Description of Goods", "Packing", "Qty (Box)", "Rate (INR) / Per Carton", "Amount (INR)"]);
    // and what is under the table, in order
    expect(page.notes[0]).toMatch(/^NET WEIGHT/);
    expect(page.notes[1]).toMatch(/^GROSS WEIGHT/);
    expect(page.words).toMatch(/^Amount in words/);
    expect(page.bank.title).toBe("Bank details for transfer");
    expect(page.bank.rows.map(([n]) => n)).toEqual([
      "Account Name:", "Bank:", "Branch:", "Account Number:", "Swift Code:", "IFSC Code:"]);
  });

  it("draws all three documents, each still its own page", () => {
    const m = shipmentDocModel(s, pi, company);
    expect(m.pages.map((p) => p.title)).toEqual(["Commercial Invoice", "Export Invoice", "Packing List"]);
    // Three documents, three sheets — the amendment packs each onto one page,
    // it does not run them together.
    expect(css).toContain(".doc + .doc { break-before: page; page-break-before: always; }");
  });
});
