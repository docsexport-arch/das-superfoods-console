/* The Reports section (decisions/062).

   Two jobs, both pure so they can be tested without a browser:

     reportSheets   what a report workbook contains — one sheet for each list
                    the desk ticked, every column of it, inside the dates and
                    the kind chosen
     logColumns     the download log, laid out for Excel

   A report always carries every column of a list. The three icon controls on
   a list page export what that screen is showing; a report is the record
   copy, so it leaves nothing out.                                          */
import { fmtDate } from "./format.js";
import { rowsInRange, rangeLabel } from "./table-view.js";

export const REPORT_PARTS = [
  { key: "quotations", label: "Quotations", section: "quotations", sheet: "Quotations" },
  { key: "proforma", label: "Proforma invoices", section: "proforma", sheet: "Proforma invoices" },
  { key: "invoices", label: "Invoices", section: "shipments", sheet: "Invoices" },
];

export const REPORT_KINDS = [
  { value: "", label: "Both kinds" },
  { value: "international", label: "International" },
  { value: "domestic", label: "Private label / India" },
];

const num = (v) => (v === null || v === undefined || v === "" ? 0 : Number(v));
const boxesOfQuotation = (q) => (q.items || []).reduce((t, i) => t + num(i.boxQty), 0);
const unitsOf = (doc) => (doc.items || []).reduce((t, i) => t + num(i.boxQty) * num(i.packsPerBox), 0);

export const QUOTATION_REPORT = [
  { label: "Quotation no.", value: (q) => q.docNo, width: 20 },
  { label: "Date", value: (q) => fmtDate(q.date) },
  { label: "Buyer", value: (q) => q.buyerName, width: 28 },
  { label: "Country", value: (q) => q.country },
  { label: "Shipment term", value: (q) => q.shipmentTerm },
  { label: "Payment term", value: (q) => q.paymentTerm, width: 24 },
  { label: "Currency", value: (q) => q.currency, width: 10 },
  { label: "Boxes", value: (q) => boxesOfQuotation(q), width: 10 },
  { label: "Units", value: (q) => unitsOf(q), width: 10 },
  { label: "Value", value: (q) => num(q.totalValue) },
  { label: "IGST", value: (q) => num(q.igstAmt) },
  { label: "Grand total", value: (q) => num(q.grandTotal) },
  { label: "Products", value: (q) => (q.items || []).map((i) => i.name).join("; "), width: 40 },
];

export const PROFORMA_REPORT = [
  { label: "Proforma no.", value: (pi) => pi.docNo, width: 20 },
  { label: "Date", value: (pi) => fmtDate(pi.date) },
  { label: "Kind", value: (pi) => (pi.type === "domestic" ? "Private label / India" : "International"), width: 22 },
  { label: "Buyer", value: (pi) => pi.buyerName, width: 28 },
  { label: "Consignee", value: (pi) => pi.consigneeName, width: 28 },
  { label: "Buyer order no.", value: (pi) => pi.buyerOrderNo },
  { label: "Buyer order date", value: (pi) => (pi.buyerOrderDate ? fmtDate(pi.buyerOrderDate) : "") },
  { label: "Port of loading", value: (pi) => pi.portOfLoading },
  { label: "Destination port", value: (pi) => pi.destinationPort },
  { label: "Shipment term", value: (pi) => pi.shipmentTerm },
  { label: "Payment term", value: (pi) => pi.paymentTerm, width: 24 },
  { label: "Currency", value: (pi) => pi.currency, width: 10 },
  { label: "Boxes", value: (pi) => num(pi.totalBoxes), width: 10 },
  { label: "Units", value: (pi) => unitsOf(pi), width: 10 },
  { label: "Value", value: (pi) => num(pi.totalValue) },
  { label: "Other charges", value: (pi) => num(pi.chargesTotal), width: 14 },
  { label: "Grand total", value: (pi) => num(pi.grandTotal) },
  { label: "Status", value: (pi) => (pi.linkedFinalInvoiceId ? "Invoiced" : "Open"), width: 12 },
  { label: "Products", value: (pi) => (pi.items || []).map((i) => i.name).join("; "), width: 40 },
];

export const INVOICE_REPORT = [
  { label: "Invoice no.", value: (fi) => fi.docNo, width: 22 },
  { label: "Date", value: (fi) => fmtDate(fi.date) },
  { label: "Against proforma", value: (fi) => fi.piNo, width: 20 },
  { label: "Proforma date", value: (fi) => (fi.piDate ? fmtDate(fi.piDate) : "") },
  { label: "Buyer", value: (fi) => fi.buyerName, width: 28 },
  { label: "Container no.", value: (fi) => fi.containerNo },
  { label: "Port of loading", value: (fi) => fi.portOfLoading },
  { label: "Incoterm", value: (fi) => fi.incoterm, width: 12 },
  { label: "Payment term", value: (fi) => fi.paymentTerm, width: 30 },
  { label: "Boxes", value: (fi) => num(fi.packingList && fi.packingList.totalBoxes), width: 10 },
  { label: "Units", value: (fi) => num(fi.packingList && fi.packingList.totalPacks), width: 10 },
  { label: "Net kg", value: (fi) => num(fi.packingList && fi.packingList.netWeight) },
  { label: "Gross kg", value: (fi) => num(fi.packingList && fi.packingList.grossWeight) },
  { label: "Invoice total (INR)", value: (fi) => num(fi.taxInvoice && fi.taxInvoice.total), width: 20 },
  { label: "GST (INR)", value: (fi) => num(fi.taxInvoice && fi.taxInvoice.gst) },
  { label: "Grand total (INR)", value: (fi) => num(fi.taxInvoice && fi.taxInvoice.grandTotal), width: 20 },
  { label: "Commercial value", value: (fi) => num(fi.commercialInvoice && fi.commercialInvoice.total), width: 18 },
  { label: "Commercial currency", value: (fi) => (fi.commercialInvoice || {}).currency, width: 20 },
  { label: "Exchange rate", value: (fi) => num(fi.exchangeRate) },
];

export const REPORT_COLUMNS = {
  quotations: QUOTATION_REPORT,
  proforma: PROFORMA_REPORT,
  invoices: INVOICE_REPORT,
};

export const LOG_COLUMNS = [
  { label: "When", value: (e) => e.when, width: 20 },
  { label: "Who", value: (e) => e.actor, width: 28 },
  { label: "What", value: (e) => e.what, width: 22 },
  { label: "Rows", value: (e) => Number(e.rowCount || 0), width: 10 },
  { label: "Dates", value: (e) => e.span, width: 24 },
  { label: "Kind", value: (e) => e.kind, width: 22 },
  { label: "File", value: (e) => e.fileName, width: 34 },
];

/* A shipment has no kind of its own: it takes the kind of the proforma it was
   raised against, exactly as the invoice list does. One missing proforma
   means no kind, so a kind-narrowed report leaves that invoice out rather
   than guessing which pile it belongs in. */
export function invoiceKind(invoice, pis) {
  const pi = (pis || []).find((p) => p.id === invoice.piId || p.docNo === invoice.piNo);
  return pi ? pi.type : "";
}

export function rowsFor(key, store, range, kind) {
  const all = key === "quotations" ? store.quotations : key === "proforma" ? store.pis : store.finalInvoices;
  const dated = rowsInRange(all || [], range, (r) => r.date);
  if (!kind) return dated;
  // Quotations are not split into kinds, so a kind narrows nothing there.
  if (key === "quotations") return dated;
  if (key === "proforma") return dated.filter((pi) => pi.type === kind);
  return dated.filter((fi) => invoiceKind(fi, store.pis) === kind);
}

export function reportCounts(store, range, kind, picked) {
  const out = {};
  for (const part of REPORT_PARTS) out[part.key] = picked.includes(part.key) ? rowsFor(part.key, store, range, kind).length : 0;
  return out;
}

/* The first sheet of every report: what was asked for, by whom, when. A file
   that lands in someone's inbox should say what it is without being asked. */
export function coverRows({ when, actor, range, kind, picked, counts }) {
  const kindLabel = (REPORT_KINDS.find((k) => k.value === kind) || REPORT_KINDS[0]).label;
  const rows = [
    ["Das Superfoods — export console report"],
    [],
    ["Prepared", when],
    ["Prepared by", actor],
    ["Dates", rangeLabel(range)],
    ["Kind", kindLabel],
    [],
    ["Sheet", "Rows"],
  ];
  for (const part of REPORT_PARTS) {
    if (picked.includes(part.key)) rows.push([part.sheet, counts[part.key] || 0]);
  }
  return rows;
}

export function reportSheets(store, { range, kind, picked, when, actor }) {
  const counts = reportCounts(store, range, kind, picked);
  const sheets = [{ name: "Report", rows: coverRows({ when, actor, range, kind, picked, counts }), widths: [28, 34] }];
  for (const part of REPORT_PARTS) {
    if (!picked.includes(part.key)) continue;
    sheets.push({ key: part.key, name: part.sheet, columns: REPORT_COLUMNS[part.key], rows: rowsFor(part.key, store, range, kind) });
  }
  return { sheets, counts, total: Object.values(counts).reduce((a, b) => a + b, 0) };
}

// What the log row for a report should say it was.
export function reportWhat(picked) {
  if (picked.length === REPORT_PARTS.length) return "Report — everything";
  return "Report — " + REPORT_PARTS.filter((p) => picked.includes(p.key)).map((p) => p.label.toLowerCase()).join(", ");
}
