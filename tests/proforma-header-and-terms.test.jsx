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
    expect(css).toMatch(/#print-portal \.doc.house h1 \{ text-transform: none;/);
    expect(css).toMatch(/#print-portal \.doc.house th \{\s+text-transform: none;/);
    expect(print(pi())).toContain('<div class="doc house">');
  });

  it("the Word proforma asks for no capitals anywhere", () => {
    const builder = word.slice(word.indexOf("export function buildProformaDocx("), word.indexOf("export const quotationWordName"));
    expect(builder).not.toMatch(/caps: true/);
    expect(builder).toContain("priceTable(m.columns, m.lines, m.totals, { caps: false,");
  });

  it("every label the proforma prints is in sentence case — no word after the first is capitalised (PI No. keeps its usual form)", () => {
    const m = proformaModel(pi({ buyerOrderNo: "PO-1", portOfLoading: "Mundra" }), {});
    const labels = [m.title, ...m.details.map((d) => d[0]), ...m.parties.map((p) => p.label), m.shipment.label,
      ...m.shipment.rows.map((r) => r[0]), ...m.columns.map((c) => c.label.replace(/\((USD|INR)\)/, "")), m.bank.title, ...m.bank.rows.map((r) => r[0]), m.signatory];
    for (const l of labels.filter((x) => x !== "PI No.")) expect(l.split(/\s+/).slice(1).filter((w) => /^[A-Z][a-z]/.test(w)), l).toEqual([]);
    expect(labels.some((l) => l === l.toUpperCase() && /[A-Z]{3}/.test(l))).toBe(false);
  });
});

describe("the arrangement the owner asked for (decisions/039)", () => {
  const css = require("node:fs").readFileSync(require("node:path").join(__dirname, "..", "src", "tokens.css"), "utf8");
  const html = print(usd({ portOfLoading: "Mundra", destinationPort: "Manila South", conditions: "One\nTwo" }));
  const at = (s) => html.indexOf(s);

  it("buyer and consignee sit side by side as two open columns — no table, no box lines", () => {
    expect(html).toMatch(/<div class="house-two"><div><p class="house-label">Buyer<\/p>/);
    expect(html).not.toContain("house-boxes");
    expect(css).toMatch(/\.doc.house \.house-two \{ display: grid; grid-template-columns: 1fr 1fr;/);
    expect(css).not.toMatch(/\.house-two[^}]*border/);
  });

  it("shipment details are their own section under the parties: the ports on the left, the terms on the right", () => {
    expect(at(">Shipment details</p>")).toBeGreaterThan(at(">Consignee</p>"));
    expect(at(">Shipment details</p>")).toBeLessThan(at('<table class="house-lines">'));
    const m = proformaModel(usd({ portOfLoading: "Mundra", destinationPort: "Manila South" }), {});
    expect(m.shipment.columns).toEqual([
      [["Port of loading", "Mundra"], ["Destination port", "Manila South"]],
      [["Shipment terms", "FOB"], ["Payment terms", "50% advance and rest 50% against goods received."]],
    ]);
    // no ports: the terms alone, not an empty column
    expect(proformaModel(pi(), {}).shipment.columns).toEqual([[["Shipment terms", "Ex- Factory"], ["Payment terms", "50% advance and rest 50% against goods received."]]]);
  });

  it("space separates the sections: the table, the terms and the bank details each stand apart", () => {
    // The sections stand apart; how far apart is decisions/071's business,
    // which closed the gap to fit a document on one sheet of paper.
    expect(css).toMatch(/\.doc.house \.house-section \{ margin-top: (\d+)px; \}/);
    expect(Number(css.match(/\.doc.house \.house-section \{ margin-top: (\d+)px; \}/)[1]))
      .toBeGreaterThanOrEqual(10);
    expect(css).toMatch(/\.doc.house \.house-lines \{ margin-top: (\d+)px; \}/);
    expect(Number(css.match(/\.doc.house \.house-lines \{ margin-top: (\d+)px; \}/)[1]))
      .toBeGreaterThanOrEqual(10);
    expect(html).toContain('<table class="house-lines">');
    expect(html).toMatch(/<div class="house-section"><p class="house-label">Terms &amp; conditions<\/p>/);
    expect(html).toMatch(/<div class="house-section" style="[^"]*"><div class="house-box"><p class="house-label">Bank details for transfer/);
  });

  it("the order of the page: header, parties, shipment details, lines, words, terms, bank", () => {
    const order = [">Proforma invoice</h1>", ">Buyer</p>", ">Consignee</p>", ">Shipment details</p>", '<table class="house-lines">',
      "Amount in words:", ">Terms &amp; conditions</p>", ">Bank details for transfer</p>", "Authorised signatory"].map(at);
    expect(order.every((i) => i > -1), JSON.stringify(order)).toBe(true);
    expect([...order].sort((a, b) => a - b)).toEqual(order);
  });
});

describe("the heading row's colour (decisions/040)", () => {
  const css = require("node:fs").readFileSync(require("node:path").join(__dirname, "..", "src", "tokens.css"), "utf8");
  const word = require("node:fs").readFileSync(require("node:path").join(__dirname, "..", "src", "lib", "word.js"), "utf8");

  it("is a light tint of the console's own terracotta, named once as a token", () => {
    expect(css).toMatch(/--print-accent-fill: #FBEDE7;/);
    expect(css).toMatch(/--print-accent-rule: #E8C3B2;/);
    expect(word).toContain('const ACCENT_FILL = "FBEDE7";');
    expect(word).toContain('const ACCENT_RULE = "E8C3B2";');
  });

  it("the printed proforma's column headings carry it, and its lines take the matching colour", () => {
    const at = css.indexOf("#print-portal .doc.house th {");
    const rule = css.slice(at, css.indexOf("}", at));
    expect(rule).toContain("background: var(--print-accent-fill);");
    expect(rule).toContain("border-color: var(--print-accent-rule);");
  });

  it("the Word proforma shades the same row the same colour", () => {
    const builder = word.slice(word.indexOf("export function buildProformaDocx("), word.indexOf("export const quotationWordName"));
    expect(builder).toContain("fill: ACCENT_FILL, headRule: ACCENT_RULE");
  });

  it("the quotation's heading row takes the same colour (decisions/041)", () => {
    const builder = word.slice(word.indexOf("export function buildQuotationDocx("), word.indexOf("export function buildProformaDocx("));
    expect(builder).toContain("fill: ACCENT_FILL, headRule: ACCENT_RULE");
    // one house style, named once; the shipment documents keep the plain grey
    expect(css).toMatch(/#print-portal \.doc\.house th \{[\s\S]*?background: var\(--print-accent-fill\);/);
    expect(css).not.toMatch(/#print-portal \.doc th \{[^}]*accent/);
  });

  it("a printed page keeps its backgrounds — a browser drops them otherwise", () => {
    // Line-ending agnostic: git checks this file out with CRLF on Windows.
    const flat = css.replace(/\r\n/g, "\n");
    const at = flat.indexOf("#print-portal .doc {\n  color:");
    const rule = flat.slice(at, flat.indexOf("}", at));
    expect(rule).toContain("print-color-adjust: exact;");
    expect(rule).toContain("-webkit-print-color-adjust: exact;");
  });

  it("black text on it is still easy to read", () => {
    // #FBEDE7 against #111111: the contrast a printed heading needs, far above 4.5:1.
    const lum = (hex) => {
      const c = [0, 2, 4].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
        .map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
      return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
    };
    const ratio = (lum("FBEDE7") + 0.05) / (lum("111111") + 0.05);
    expect(ratio).toBeGreaterThan(4.5);
  });
});

describe("the letterhead band (decisions/040)", () => {
  const css = require("node:fs").readFileSync(require("node:path").join(__dirname, "..", "src", "tokens.css"), "utf8");
  const word = require("node:fs").readFileSync(require("node:path").join(__dirname, "..", "src", "lib", "word.js"), "utf8");

  it("the whole header — company on the left, PI No. and dates on the right — sits on the light band", () => {
    const html = print(pi());
    expect(html).toContain('<div class="house-head">');
    const band = html.slice(html.indexOf('<div class="house-head">'), html.indexOf('<div class="rule">'));
    for (const s of ["Das Superfoods", "Proforma invoice", "PI No.", "PI date"]) expect(band, s).toContain(s);
    const at = css.indexOf("#print-portal .doc.house .house-head {");
    const rule = css.slice(at, css.indexOf("}", at));
    expect(rule).toContain("background: var(--print-accent-fill);");
    // 16px at the sides is placement and does not move (the owner,
    // 2026-12-15); the depth is decisions/071's to spend.
    expect(rule).toMatch(/padding: [\d.]+px 16px;/);
  });

  it("the dark rule sits flush under the band, with no white gap", () => {
    expect(css).toMatch(/#print-portal \.doc.house \.house-head \+ \.rule \{ margin-top: 0; \}/);
    expect(word).toContain("rule({ before: 0 })");
  });

  it("the Word letterhead is shaded the same colour as the table heading", () => {
    const builder = word.slice(word.indexOf("export function buildProformaDocx("), word.indexOf("export const quotationWordName"));
    expect(builder).toContain("LETTERHEAD, 0, { fill: ACCENT_FILL },");
  });

  it("the quotation's letterhead sits on the same band (decisions/041)", () => {
    const builder = word.slice(word.indexOf("export function buildQuotationDocx("), word.indexOf("export function buildProformaDocx("));
    expect(builder).toContain("LETTERHEAD, 0, { fill: ACCENT_FILL },");
    expect(builder).toContain("rule({ before: 0 })");
    // the band belongs to the house style, which both documents carry
    expect(css).toMatch(/#print-portal \.doc\.house \.house-head \{/);
  });
});

describe("nothing the browser adds of its own gets printed (decisions/042)", () => {
  const css = require("node:fs").readFileSync(require("node:path").join(__dirname, "..", "src", "tokens.css"), "utf8");
  const block = css.slice(css.indexOf("@media print {"), css.indexOf("\n}\n", css.indexOf("@media print {")));

  it("the paper has no top or bottom margin, so the date, the title and the address have nowhere to print", () => {
    expect(block).toMatch(/@page \{ size: A4; margin: 0 14mm; \}/);
    expect(block).not.toMatch(/@page \{[^}]*margin: 14mm/);
  });

  it("each document carries that border itself, so the page looks the same", () => {
    // Each document still carries its own white border; decisions/071 made
    // it 9mm rather than 14mm, so a six-line invoice fits one sheet.
    expect(block).toMatch(/#print-portal \.doc \{ padding: (\d+)mm 0; \}/);
    expect(Number(block.match(/#print-portal \.doc \{ padding: (\d+)mm 0; \}/)[1]))
      .toBeGreaterThanOrEqual(8);
  });

  it("the side margins stay on the paper, so they hold on a second page", () => {
    expect(block).toMatch(/margin: 0 14mm/);
  });
});
