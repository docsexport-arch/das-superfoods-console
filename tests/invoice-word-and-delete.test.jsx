// The invoice downloads as a Word file, and can be deleted (decisions/047,
// 049; db/029). Class prevented: the Word file and the printed pages saying
// different things; the three documents run together on one page; a document
// without the declaration or the bank details; a delete that leaves the
// proforma invoiced against an invoice that is gone; a delete that removes a
// row instead of retiring it, or leaves no record of what it held.
//
// Every bank value, buyer and figure in this file is made up.
import React from "react";
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { renderToString } from "react-dom/server";
import * as docx from "docx";
import JSZip from "jszip";
import { AppCtx, ShipmentsPage, ShipmentDocuments } from "../src/app.jsx";
import { emptyStore, shipmentFromRow } from "../src/lib/db.js";
import { shipmentCompany, shipmentWordModel, shipmentDocModel, marksLines, shipmentLines } from "../src/lib/shipment-docs.js";
import { buildShipmentDocx, shipmentWordName } from "../src/lib/word.js";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const text = (...p) => readFileSync(join(ROOT, ...p), "utf8").replace(/\r\n/g, "\n");
const appSource = text("src", "app.jsx");
const sql029 = text("db", "029_delete_shipment.sql");
const page = appSource.slice(appSource.indexOf("function ShipmentsPage("), appSource.indexOf("function AnalyticsPage("));

// 240 × 17.77 = 4,264.80 + 120 freight = 4,384.80 USD. In rupees, line by line
// (db/031): 17.77 × 83.25 → ₹1,479.35 a carton, 240 × 1,479.35 = ₹3,55,044.00,
// + ₹9,990.00 freight = ₹3,65,034.00 taxable, IGST 5% ₹18,251.70,
// grand total ₹3,83,285.70.
const line = (over = {}) => ({ id: "l1", name: "Peanut Butter Creamy 340g", hsn: "20081100", boxQty: 240, rate: 17.77, mrp: 0,
  netWt: 1.36, grossWt: 1.52, packsPerBox: 4, weightPerPackG: 340, packWeightUnit: "g",
  batchNo: "B-2291", mfgDate: "2026-10-01", expDate: "2027-09-30", inrRate: 1479.35, inrAmount: 355044, ...over });
const pi = {
  id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa", docNo: "PI/25-26/014", date: "2026-10-03", type: "international", currency: "USD",
  buyerName: "Crosschannel Imports Inc.", buyerAddress: "Newark, NJ", consigneeName: "Crosschannel Logistics",
  portOfLoading: "Mundra", destinationPort: "New York", shipmentTerm: "CIF", paymentTerm: "30 days against documents",
  items: [line()], linkedFinalInvoiceId: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",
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
  packing_list: { totalBoxes: 240, totalPacks: 960, netWeight: 326.4, grossWeight: 364.8 },
  company_snapshot: { name: "Example Foods Pvt. Ltd.", address: "1 Sample Road, Testville", gstNo: "24AAAAA0000A1Z5", iecCode: "0312345678",
    accountName: "EXAMPLE FOODS PRIVATE LIMITED", bankName: "Sample Bank", bankBranch: "Sample Bank Main Branch, Testville",
    accountNo: "00123456789012", swift: "SAMPINBBXXX" },
  items: [line()], updated_at: "2026-10-06T09:30:00+00:00", ...over,
});
const s = shipmentFromRow(shipmentRow());
const company = shipmentCompany(s.company, {});

const admin = { id: "u1", name: "Sai Admin", email: "docs.export@dasfoodindia.com", role: "admin", active: true, sections: [] };
const draw = (node) => renderToString(
  <AppCtx.Provider value={{
    store: { ...emptyStore(), pis: [pi], finalInvoices: [s], users: [admin] },
    user: admin, loading: false, refresh: async () => {}, isAdmin: true, can: () => true,
  }}>{node}</AppCtx.Provider>).replace(/<!-- -->/g, "");

const unescape = (t) => t.replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&apos;|&#39;|&#x27;/g, "'").replace(/&amp;/g, "&");
const opened = async (m) => {
  const buffer = await docx.Packer.toBuffer(buildShipmentDocx(docx, m));
  const zip = await JSZip.loadAsync(buffer);
  const xml = await zip.file("word/document.xml").async("string");
  const paragraphs = [...xml.matchAll(/<w:p[ >][\s\S]*?<\/w:p>/g)]
    .map((p) => unescape([...p[0].matchAll(/<w:t[^>]*>([^<]*)<\/w:t>/g)].map((t) => t[1]).join("")));
  return { buffer, xml, all: paragraphs.join("\n") };
};
// The printed pages as text, a line per paragraph or cell — as Word has them.
const pdfText = () => unescape(renderToString(<ShipmentDocuments s={s} pi={pi} company={company} />)
  .replace(/<!-- -->/g, "").replace(/<\/?(?:b|i)>/g, "").replace(/<[^>]+>/g, "\n"));

// Every piece of wording on a page, in reading order. A cell can be several
// lines, so cells are flattened too.
const pageWording = (p) => [
  p.exporterLabel, p.title, p.subtitle, ...p.details.flat(),
  ...[...p.left, ...p.right].flatMap((b) => [b.label, ...b.lines]),
  ...p.columns.flatMap((c) => c.lines || [c.label]), ...p.lines.flat(2),
  ...p.totals.flatMap((r) => r.map((c) => c.text)),
  ...p.notes, p.words, ...p.declaration, ...(p.bank ? [p.bank.title, ...p.bank.rows.flat()] : []),
].filter((t) => String(t).trim() !== "");

/* The batch cell says the batch and its two dates and nothing else. The
   owner, with the column head beside it marked up: "as marked MFG and best
   before no need to mention in the Invoice and packing list, we have
   already set header over there". Class prevented: the labels creeping back
   into every row of every document, and — the other way — a lone date
   printed with nothing to say which date it is. */
describe("the batch cell carries no labels of its own", () => {
  const batchCell = (over) => {
    const l = line(over);
    const sh = shipmentFromRow(shipmentRow({ items: [l] }));
    const mm = shipmentDocModel(sh, { ...pi, items: [l] }, company);
    return mm.pages[0].lines[0][1];
  };

  it("prints the batch and both dates, bare, in the head's order", () => {
    expect(batchCell({})).toEqual(["B-2291", "01/10/2026", "30/09/2027"]);
  });

  it("names the dates once, in the column head, and never again", () => {
    const sh = shipmentFromRow(shipmentRow());
    const mm = shipmentDocModel(sh, pi, company);
    for (const doc of mm.pages) {
      const head = doc.columns.find((c) => c.label.startsWith("Batch"));
      expect(head.lines, doc.title).toEqual(["Batch No.", "MFG /", "Best before"]);
      const inRows = doc.lines.flat(2).filter((t) => /MFG|Best before/.test(String(t)));
      expect(inRows, doc.title).toEqual([]);
    }
  });

  /* A manufacturing date and no best-before is the ordinary case on this
     desk — eight of the ten lines on the books. One date, sitting on the
     MFG line under the head, and nothing missing. */
  it("leaves the best-before line out when there is no best-before date", () => {
    expect(batchCell({ expDate: "" })).toEqual(["B-2291", "01/10/2026"]);
  });

  it("leaves both out when neither date was given", () => {
    expect(batchCell({ mfgDate: "", expDate: "" })).toEqual(["B-2291"]);
  });

  /* The one exception. Without the words, this date would sit on the MFG
     line and be read as the date the goods were made — the wrong date on a
     document a customs officer reads. */
  it("still says Best before when that is the only date there is", () => {
    expect(batchCell({ mfgDate: "" })).toEqual(["B-2291", "Best before 30/09/2027"]);
  });
});

describe("what the invoice's Word file holds", () => {
  const m = shipmentWordModel(s, pi, company);

  it("three documents, a page each, in the order they are printed", () => {
    expect(m.pages.map((p) => p.title)).toEqual(["Commercial Invoice", "Export Invoice", "Packing List"]);
    expect(m.pages.map((p) => p.exporterLabel)).toEqual(["Exporter", "Manufacturer/Exporter", "Exporter"]);
    expect(m.pages[1].subtitle).toBe("Supply Meant for Export with Payment of Integrated Tax (IGST)");
  });

  it("every page carries the one invoice number, and the proforma it was raised against", () => {
    // one number on all three; the packing list calls it its own (decisions/053)
    expect(m.pages.map((p) => p.details[0])).toEqual([
      ["Invoice No", "DS-INV-2026-0007"], ["Invoice No", "DS-INV-2026-0007"], ["Packing List No", "DS-INV-2026-0007"],
    ]);
    for (const p of m.pages) expect(p.details).toContainEqual(["P.I. No", "PI/25-26/014"]);
    // the exchange rate is not in the heading of any of them
    expect(JSON.stringify(m.pages.map((p) => p.details))).not.toMatch(/Exchange Rate/);
    // and the shipping bill is on none of them (decisions/052), though the
    // fixture shipment still has one stored
    expect(JSON.stringify(m.pages.map((p) => p.details))).not.toMatch(/Shipping Bill|Exporter'?s Ref/i);
  });

  it("the commercial invoice prices the lines in the proforma's currency and ends on the incoterm's grand total", () => {
    const com = m.pages[0];
    expect(com.columns.map((c) => c.label)).toEqual(["Marks & Nos. / Container No.", "Batch No. / MFG / Best before",
      "HSN Code", "Description of Goods", "Packing", "Qty (Box)", "Rate (USD) / Per Carton", "Amount (USD)"]);
    expect(com.lines[0].slice(6)).toEqual(["US$ 17.77", "4,264.80"]);
    expect(com.totals.map((r) => r[0].text)).toEqual(["Total", "Freight (USD)", "GRAND TOTAL CIF"]);
    expect(com.totals.at(-1).every((c) => c.strong)).toBe(true);
    expect(com.words).toBe("Amount in words: CIF US Dollars four thousand three hundred eighty four and eighty cents only");
  });

  it("the export invoice prices them in rupees, line by line, down to the IGST grand total", () => {
    const tax = m.pages[1];
    expect(tax.columns.at(-2).label).toBe("Rate (INR) / Per Carton");
    expect(tax.lines[0].slice(6)).toEqual(["₹ 1,479.35", "3,55,044.00"]);
    expect(tax.totals.map((r) => r[0].text)).toEqual(["Total Amount", "Freight (₹)", "Taxable value (₹)", "IGST @ 5%",
      "GRAND TOTAL (₹)", "Exchange Rate (1 USD = ₹)"]);
    expect(tax.totals.at(-2).every((c) => c.strong)).toBe(true);
    expect(tax.words).toBe("Amount in words: Rupees three lakh eighty three thousand two hundred eighty five and seventy paise only");
    expect(JSON.stringify(tax)).not.toMatch(/round off/i);
  });

  it("every line says the marks, the batch with its dates, and what one box weighs", () => {
    for (const p of m.pages) {
      expect(p.lines[0][0]).toEqual(["Container MSKU7654321", "Custom seal CS-1", "Vehicle GJ01AB1234", "Line seal LS-2"]);
      /* No "MFG" and no "Best before" in the cell: the column head says
         both, and the lines sit under it in that order (2026-12-31). */
      expect(p.lines[0][1]).toEqual(["B-2291", "01/10/2026", "30/09/2027"]);
      // the description is the product and the weight of a box — nothing else
      // (decisions/054)
      expect(p.lines[0][3]).toEqual(["Peanut Butter Creamy 340g", "NET Wt. 1.360 Kgs, Gr wt 1.520 Kgs"]);
      expect(p.lines[0][4]).toBe("340 g × 4");
    }
    expect(JSON.stringify(m.pages.map((p) => p.lines))).not.toMatch(/carton/i);
  });

  it("the packing list carries quantities and weights — and no money at all", () => {
    const pack = m.pages[2];
    expect(pack.columns.slice(6).map((c) => c.label)).toEqual(["Qty (Nos)", "Net Wt. (Kgs)", "Gross Wt. (Kgs)"]);
    expect(pack.lines[0].slice(5)).toEqual(["240", "960", "326.400", "364.800"]);
    expect(pack.totals.map((r) => r[0].text)).toEqual(["Grand Total"]);
    expect(pack.notes).toEqual(["TOTAL CARTONS: 240", "NET WEIGHT: 326.400 KGS", "GROSS WEIGHT: 364.800 KGS"]);
    expect(pack.words).toBe("");
    expect(pack.declaration.at(-1)).toBe("Please seal & sign and return to us by Email/Fax.");
    expect(JSON.stringify(pack)).not.toMatch(/USD|17\.77/);
  });

  it("the bank details and the declaration are on all three (spec 1.5)", () => {
    expect(m.pages.map((p) => Boolean(p.bank))).toEqual([true, true, true]);
    expect(m.pages[0].bank.rows.map((r) => r[0])).toEqual(["Account Name:", "Bank:", "Branch:", "Account Number:", "Swift Code:"]);
    for (const p of m.pages) {
      expect(p.declaration[0]).toBe("We declare that this Invoice shows the actual price of goods described and that all particulars are true and correct.");
    }
  });

  it("the marks and the way the goods travel are each said once, for every document", () => {
    expect(marksLines(s)).toEqual(["Container MSKU7654321", "Custom seal CS-1", "Vehicle GJ01AB1234", "Line seal LS-2"]);
    expect(shipmentLines(s, pi)).toEqual(["Pre-carriage by: Road", "Port of receipt: Rajkot", "Port of loading: Mundra",
      "Port of discharge: New York", "Terms of delivery: CIF", "Payment terms: 30 days against documents"]);
    // every page says the same, and "final destination" is on none of them (spec 2)
    expect(m.pages.map((p) => p.right[0].lines.length)).toEqual([6, 6, 6]);
    expect(JSON.stringify(m)).not.toMatch(/final destination/i);
    // the console's printed pages are drawn from the same description
    expect(appSource).toContain("  shipmentCompany, shipmentDocModel, shipmentSheets,\n} from \"./lib/shipment-docs.js\";");
    expect(appSource).toContain("const m = shipmentDocModel(s, pi, company);");
  });

  it("is named after the invoice, and holds no control character Word would refuse", async () => {
    expect(shipmentWordName(s)).toBe("Invoice-DS-INV-2026-0007.docx");
    expect(shipmentWordName({ docNo: "DS/INV 7" })).toBe("Invoice-DS-INV-7.docx");
    const { xml } = await opened(m);
    expect(xml).not.toMatch(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/);
  });
});

describe("the Word file says what the printed pages say", () => {
  it("every piece of wording and every figure is in both, in the same order", async () => {
    const m = shipmentWordModel(s, pi, company);
    const word = (await opened(m)).all.toLowerCase();
    const pdf = pdfText().toLowerCase();
    let w = 0;
    let p = 0;
    for (const said of m.pages.flatMap((pg) => pageWording(pg)).map((t) => t.toLowerCase())) {
      const wi = word.indexOf(said, w);
      const at = pdf.indexOf(said, p);
      expect(wi, `Word is missing or misplaces: ${said}`).toBeGreaterThan(-1);
      expect(at, `the printed pages are missing or misplace: ${said}`).toBeGreaterThan(-1);
      w = wi + said.length;
      p = at + said.length;
    }
  });

  it("a heading is in sentence case in the Word file, as it is on the quotation and the proforma", async () => {
    const { all } = await opened(shipmentWordModel(s, pi, company));
    expect(all).toContain("Bank details for transfer");
    expect(all).not.toContain("BANK DETAILS FOR TRANSFER");
  });

  it("the three documents are three pages, not one run-on", async () => {
    const { xml } = await opened(shipmentWordModel(s, pi, company));
    // a section each: Word starts a new page at every one
    expect(xml.match(/<w:sectPr/g)).toHaveLength(3);
    expect(text("src", "lib", "word.js")).toContain("const documentPages = (m, pages, o = {}) => new Document({");
    // and they are set tighter than the quotation, so each is one sheet
    expect(text("src", "lib", "word.js")).toContain("return documentPages(m, m.pages.map(page), { line: 264 });");
  });

  it("the letterhead band and the heading colour are the proforma's, and nine columns still fit", () => {
    const wordSource = text("src", "lib", "word.js");
    const build = wordSource.slice(wordSource.indexOf("export function buildShipmentDocx"), wordSource.indexOf("export const quotationWordName"));
    expect(build).toContain("LETTERHEAD, 0, { fill: ACCENT_FILL },");
    expect(build).toContain("{ caps: false, fill: ACCENT_FILL, headRule: ACCENT_RULE, charWidth: 5.2 }");
  });
});

describe("Word sits beside PDF and Excel on the invoice", () => {
  it("all three are offered, and the Word file is built from the same reading as the rest", () => {
    // Download opens the three choices on the row (decisions/033)
    expect(draw(<ShipmentsPage />)).toContain('aria-label="Download DS-INV-2026-0007"');
    expect(page).toContain('<button onClick={() => download(fi, "pdf")} className="text-xs text-[var(--accent)]">PDF</button>');
    expect(page).toContain('<button onClick={() => download(fi, "word")} className="text-xs text-[var(--accent)]">Word</button>');
    expect(page).toContain('<button onClick={() => download(fi, "excel")} className="text-xs text-[var(--accent)]">Excel</button>');
    expect(page).toContain('? downloadShipmentWord(fi, itsPi, company)');
    expect(page).toContain("const company = shipmentCompany(fi.company, store.company);");
  });

  it("without the proforma it was raised against, nothing is downloaded and the row says why", () => {
    expect(page).toContain("if (!itsPi) { setSaveError(noProforma(fi)); return; }");
  });
});

describe("deleting an invoice (db/029)", () => {
  it("is asked for twice, and says what else changes before anything is deleted", () => {
    const html = draw(<ShipmentsPage />);
    expect(html).toContain('aria-label="Delete DS-INV-2026-0007"');
    expect(page).toContain("onClick={() => { setSaveError(\"\"); setNotice(\"\"); setDownloadId(null); setConfirmId(fi.id); }}");
    expect(page).toContain("Delete {fi.docNo} with its tax invoice, commercial invoice and packing list?");
    expect(page).toContain("Proforma {fi.piNo} becomes open again. The invoice number is not given out again.");
    expect(page).toContain('<button onClick={() => remove(fi)} className="text-xs text-[var(--status-danger)]">Confirm</button>');
  });

  it("goes through the one function that may do it, and the page is told what happened", () => {
    expect(page).toContain('await call("delete_shipment", { p_id: fi.id });');
    expect(page).toContain("was deleted. Proforma ${fi.piNo} is open again and can be invoiced afresh.");
    // the open set closes with it, rather than being left on screen
    expect(page).toContain("setDetailId((at) => (at === fi.id ? null : at));");
  });

  it("the function retires the invoice, keeps what it held, and reopens the proforma", () => {
    expect(sql029).toContain("create or replace function public.delete_shipment(p_id uuid)");
    expect(sql029).toContain("if not public.has_access('shipments') then");
    expect(sql029).toContain("update public.shipments set deleted_at = now(), deleted_by = auth.uid()");
    expect(sql029).toContain("update public.proformas set shipment_id = null, updated_at = now()");
    expect(sql029).toContain("_audit('Invoice deleted', 'shipment'");
    expect(sql029).toContain("_audit('Proforma reopened', 'proforma'");
    expect(sql029).toContain("to_jsonb(v_row)");
    // never removed, and nothing of the proforma changes but the one pointer
    expect(sql029).not.toMatch(/delete\s+from\s+public\.(shipments|proformas)/i);
    expect(sql029).not.toMatch(/update public\.proformas set (?!shipment_id = null)/);
  });

  it("is signed-in only, and the ledger counts it", () => {
    expect(sql029).toContain("revoke all on function public.delete_shipment(uuid) from anon, public");
    expect(sql029).toContain("grant execute on function public.delete_shipment(uuid) to authenticated, service_role");
    expect(sql029).toContain("values (29, 'delete_shipment')");
    expect(text("src", "lib", "migrations.js")).toMatch(/export const EXPECTED_MIGRATION = \d+;/);
  });
});
