// The invoice downloads as a Word file, and can be deleted (decisions/047,
// db/029). Class prevented: the Word file and the printed pages saying
// different things; the three documents run together on one page; the bank
// details printed on a packing list; a delete that leaves the proforma
// invoiced against an invoice that is gone; a delete that removes a row
// instead of retiring it, or leaves no record of what it held; a number
// handed out twice.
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
import { shipmentCompany, shipmentWordModel, transportLines } from "../src/lib/shipment-docs.js";
import { buildShipmentDocx, shipmentWordName } from "../src/lib/word.js";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const text = (...p) => readFileSync(join(ROOT, ...p), "utf8").replace(/\r\n/g, "\n");
const appSource = text("src", "app.jsx");
const sql029 = text("db", "029_delete_shipment.sql");
const page = appSource.slice(appSource.indexOf("function ShipmentsPage("), appSource.indexOf("function AnalyticsPage("));

const line = (over = {}) => ({ id: "l1", name: "Peanut Butter Creamy 340g", hsn: "20081100", boxQty: 240, rate: 17.77, mrp: 0,
  netWt: 1.36, grossWt: 1.52, packsPerBox: 4, batchNo: "B-2291", mfgDate: "2026-10-01", expDate: "2027-09-30", ...over });
const pi = {
  id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa", docNo: "PI/25-26/014", date: "2026-10-03", type: "international", currency: "USD",
  buyerName: "Crosschannel Imports Inc.", buyerAddress: "Newark, NJ", consigneeName: "Crosschannel Logistics",
  portOfLoading: "Mundra", destinationPort: "New York", shipmentTerm: "CIF", items: [line()], linkedFinalInvoiceId: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",
};
const shipmentRow = (over = {}) => ({
  id: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb", doc_no: "DS-INV-2026-0007", tax_doc_no: "DS-INV-2026-0007-TAX", commercial_doc_no: "DS-INV-2026-0007-COM",
  doc_date: "2026-10-06", proforma_id: pi.id, proforma_no: pi.docNo, proforma_date: "2026-10-03",
  buyer_name: pi.buyerName, buyer_address: pi.buyerAddress, order_no: "PO-77", order_date: "2026-10-01",
  exchange_rate: 83.25, container_no: "MSKU7654321", vehicle_no: "GJ01AB1234", customs_seal: "CS-1", line_seal: "LS-2",
  port_of_loading: "Mundra", incoterm: "CIF", gst_percent: 5, round_off: 0, freight: 120, other_adjustment: 0, other_reason: "",
  tax_invoice: { consignee: "TO THE ORDER", currency: "INR", total: 365034.6, gst: 18251.73, roundOff: 0, grandTotal: 383286.33 },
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

// Every piece of wording on a page, in reading order.
const pageWording = (p) => [
  p.title, ...p.details.flat(),
  ...[...p.left, ...p.right].flatMap((b) => [b.label, ...b.lines]),
  ...p.columns.map((c) => c.label), ...p.lines.flat(), ...p.totals.flatMap((r) => r.map((c) => c.text)),
  p.words, ...(p.bank ? [p.bank.title, ...p.bank.rows.flat()] : []),
].filter((t) => String(t).trim() !== "");

describe("what the invoice's Word file holds", () => {
  const m = shipmentWordModel(s, pi, company);

  it("three documents, a page each, in the order they are printed", () => {
    expect(m.pages.map((p) => p.title)).toEqual(["Tax invoice", "Commercial invoice", "Packing list"]);
  });

  it("each page carries its own number: the tax invoice's, the commercial invoice's, the shipment's", () => {
    expect(m.pages.map((p) => p.details[0])).toEqual([
      ["Invoice No", "DS-INV-2026-0007-TAX"], ["Invoice No", "DS-INV-2026-0007-COM"], ["Invoice No", "DS-INV-2026-0007"],
    ]);
    // and the proforma it was raised against, on all three
    for (const p of m.pages) expect(p.details).toContainEqual(["PI No", "PI/25-26/014"]);
  });

  it("the money pages price the lines in the proforma's currency and end on their own bottom line", () => {
    const [tax, com] = m.pages;
    expect(tax.columns.map((c) => c.label)).toEqual(["#", "Product", "HSN", "Boxes", "Units", "Rate / box (USD)", "Amount (USD)"]);
    // Total, then the charges down to the USD total, then the rate and the rupee figures
    expect(tax.totals.map((r) => r[0].text)).toEqual(["Total", "Freight", "Total (USD)", "Exchange rate (INR per USD)", "Taxable value (INR)", "GST @ 5%", "Grand total (INR)"]);
    expect(tax.totals.at(-1).every((c) => c.strong)).toBe(true);
    // the rupee grand total in words on the tax invoice; the USD total on the commercial one
    expect(tax.words).toBe("Amount in words: Rupees three lakh eighty three thousand two hundred eighty six and thirty three paise only");
    expect(com.totals.map((r) => r[0].text)).toEqual(["Total", "Freight", "Total (USD)"]);
    expect(com.words).toMatch(/four thousand three hundred eighty four/i);
    expect(com.words).toMatch(/dollars/i);
  });

  it("the packing list carries batches, dates and weights — and no money at all", () => {
    const pack = m.pages[2];
    expect(pack.columns.map((c) => c.label)).toEqual(["#", "Product", "Batch", "MFG", "EXP", "Boxes", "Units", "Net kg", "Gross kg"]);
    expect(pack.lines[0]).toEqual(["1", "Peanut Butter Creamy 340g", "B-2291", "01/10/2026", "30/09/2027", "240", "960", "326.400", "364.800"]);
    expect(pack.totals.map((r) => r[0].text)).toEqual(["Total", "Tonnes"]);
    expect(pack.words).toBe("");
    expect(JSON.stringify(pack)).not.toContain("USD");
  });

  it("the bank details are on the commercial invoice alone — that is the one a buyer pays against", () => {
    expect(m.pages.map((p) => Boolean(p.bank))).toEqual([false, true, false]);
    expect(m.pages[1].bank.rows.map((r) => r[0])).toEqual(["Account Name:", "Bank:", "Branch:", "Account Number:", "Swift Code:"]);
  });

  it("the seals are on the packing list alone, and the shipment block is one description for every document", () => {
    expect(transportLines(s, false)).toEqual(["Port of loading: Mundra", "Incoterm: CIF", "Container No: MSKU7654321", "Vehicle No: GJ01AB1234"]);
    expect(transportLines(s, true).slice(-2)).toEqual(["Customs seal: CS-1", "Line seal: LS-2"]);
    expect(m.pages.map((p) => p.right[0].lines.length)).toEqual([4, 4, 6]);
    // the console's printed pages draw their block from the same function
    expect(appSource).toContain("  transportLines,\n} from \"./lib/shipment-docs.js\";");
    expect(appSource).not.toContain("const transportLines = (s, withSeals) => [");
  });

  it("is named after the invoice, and holds no control character Word would refuse", async () => {
    expect(shipmentWordName(s)).toBe("Invoice-DS-INV-2026-0007.docx");
    expect(shipmentWordName({ docNo: "DS/INV 7" })).toBe("Invoice-DS-INV-7.docx");
    const { xml } = await opened(m);
    expect(xml).not.toMatch(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/);
  });
});

describe("the Word file says what the printed pages say", () => {
  // Capitals are not compared: the printed pages still shout BANK DETAILS FOR
  // TRANSFER, where the house style the Word file is set in puts a heading in
  // sentence case (decisions/038, 047). Every word and every figure is.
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
    expect(text("src", "lib", "word.js")).toContain("const documentPages = (m, pages) => new Document({");
  });

  it("the letterhead band and the heading colour are the proforma's", () => {
    const wordSource = text("src", "lib", "word.js");
    const build = wordSource.slice(wordSource.indexOf("export function buildShipmentDocx"), wordSource.indexOf("export const quotationWordName"));
    expect(build).toContain("LETTERHEAD, 0, { fill: ACCENT_FILL },");
    expect(build).toContain("{ caps: false, fill: ACCENT_FILL, headRule: ACCENT_RULE }");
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
    expect(text("src", "lib", "migrations.js")).toContain("export const EXPECTED_MIGRATION = 29;");
  });

});
