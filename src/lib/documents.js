// What a document says, as plain rows — shared by the printed page and the
// Excel download so the two can never disagree. No arithmetic beyond a line's
// own amount: the totals are the ones the database computed and stored.
import { fmtDate, fmtNum, toNumber, unitsFromBoxes, amountInWords, conditionsFromText, docMoney, docAmountInWords, quoteCurrencyOf, contactLines } from "./format.js";
import { chargeRows } from "./money.js";

// An international proforma is priced by rate; a private-label one by MRP.
export const proformaLineAmount = (pi, line) =>
  Math.round(toNumber(line.boxQty) * toNumber(pi.type === "international" ? line.rate : line.mrp) * 100) / 100;

export const proformaUnits = (pi) =>
  (pi.items || []).reduce((sum, line) => sum + unitsFromBoxes(line.boxQty, line.packsPerBox), 0);

// A typed number can hold "/" or spaces; a file name cannot.
export const fileSafe = (text) => String(text || "").trim().replace(/[^A-Za-z0-9._-]+/g, "-").replace(/^-+|-+$/g, "") || "document";

// A quotation's PDF and Word file are both named "Buyer Name_Quotation number"
// (decisions/030). The name is kept as it reads; only what a file name cannot
// hold goes: \ / : | become a dash; * ? " < > and control characters are dropped.
const namePart = (text) => String(text || "")
  .replace(/[*?"<>\u0000-\u001F]+/g, " ").replace(/\s*[\\/:|]+\s*/g, "-").replace(/\s+/g, " ").trim().replace(/^[-. ]+|[-. ]+$/g, "");
export const quotationFileName = (q) =>
  `${namePart(q.buyerName) || "Quotation"}_${namePart(q.docNo) || "document"}`;

export const PROFORMA_SHEET_WIDTHS = [18, 38, 14, 18, 14, 16, 18];

// The currency a proforma is priced in. It is never printed as a line of its
// own (decisions/038) — it is shown where it means something: in the price
// and amount headings, the grand total and the amount in words.
export const proformaCurrency = (pi) => quoteCurrencyOf(pi.currency) || (pi.type === "international" ? "USD" : "INR");

// What a line is called on the proforma: the product's secondary name — the
// full pack description, "Classic Peanut Butter Creamy 510g X 12 Jar" — when
// it has one, else its name (decisions/038).
export const proformaDescription = (line) => String((line && line.secondaryName) || "").trim() || String((line && line.name) ?? "");

/* The proforma as a sheet: letterhead, the parties, the shipment details, the
   lines, the totals, the terms, the bank. Seven columns wide; every row is an
   array of cells. Sentence case, as the printed proforma (decisions/038).    */
export function proformaSheetRows(pi, company = {}) {
  const intl = pi.type === "international";
  const cur = proformaCurrency(pi);
  const lines = pi.items || [];
  const rows = [
    [company.name || "Das Superfoods"],
    [company.address || ""],
    [[company.gstNo ? `GST ${company.gstNo}` : "", company.iecCode ? `IEC ${company.iecCode}` : ""].filter(Boolean).join("   ")],
    [],
    ["Proforma invoice"],
    ["PI No.", pi.docNo, "", "PI date", fmtDate(pi.date)],
    ...(pi.buyerOrderNo ? [["Buyer order no.", pi.buyerOrderNo, "", "Buyer order date", fmtDate(pi.buyerOrderDate)]] : []),
    [],
    ["Buyer", pi.buyerName, "", intl ? "Consignee" : "Ship to", pi.consigneeName || ""],
    ["Address", pi.buyerAddress || "", "", "Address", pi.consigneeAddress || ""],
// db/044: one row, beside each party's address, when either has details.
    ...(() => {
      const b = contactLines({ mobile: pi.buyerMobile, email: pi.buyerEmail, taxId: pi.buyerTaxId })[0] || "";
      const c = contactLines({ mobile: pi.consigneeMobile, email: pi.consigneeEmail, taxId: pi.consigneeTaxId })[0] || "";
      return b || c ? [["Contact", b, "", "Contact", c]] : [];
    })(),
    [],
    ["Shipment details"],
    // Ports are typed on the proforma; a proforma with neither says nothing about them.
    ...(pi.portOfLoading || pi.destinationPort
      ? [["Port of loading", pi.portOfLoading || "", "", "Destination port", pi.destinationPort || ""]] : []),
    ["Shipment terms", pi.shipmentTerm || "", "", "Payment terms", pi.paymentTerm || ""],
    [],
    ["Sr. no.", "Description of goods", "HSN code", "Boxes", "Units",
      intl ? `Rate / box (${cur})` : `MRP / box (${cur})`, intl ? `Amount (${cur})` : `Taxable value (${cur})`],
    ...lines.map((line, i) => [
      i + 1, proformaDescription(line), line.hsn || "", toNumber(line.boxQty), unitsFromBoxes(line.boxQty, line.packsPerBox),
      toNumber(intl ? line.rate : line.mrp), proformaLineAmount(pi, line),
    ]),
    ["", "", "Total", toNumber(pi.totalBoxes), proformaUnits(pi), "", toNumber(intl ? pi.totalValue : pi.taxableValue)],
  ];
  if (!intl) rows.push(["", "", "", "", "", `Tax @ ${toNumber(pi.taxRate)}%`, toNumber(pi.taxAmount)]);
  for (const c of chargeRows(pi.charges)) rows.push(["", "", "", "", "", c.label, toNumber(c.amount)]);
  rows.push(["", "", "", "", "", `Grand total (${cur})`, toNumber(pi.grandTotal)]);
  rows.push([], ["Amount in words", docAmountInWords(pi.grandTotal, cur)]);
  // One row per condition, numbered, under the heading the printed page uses.
  const conditions = conditionsFromText(pi.conditions);
  conditions.forEach((line, i) => rows.push([i === 0 ? "Terms & conditions" : "", `${i + 1}. ${line}`]));
  if (pi.additionalDetails) rows.push(["Additional details", pi.additionalDetails]);
  rows.push(
    [],
    // The lines a buyer needs to send a transfer, in the order the desk
    // gives them. The account number stays text so Excel keeps every digit.
    ["Bank details for transfer"],
    ["Account name", company.accountName || ""],
    ["Bank", company.bankName || ""],
    ["Branch", company.bankBranch || ""],
    ["Account number", String(company.accountNo || "")],
    ["Swift code", company.swift || ""],
    // The IFSC last, and only when there is one (decisions/068).
    ...(company.ifsc ? [["IFSC code", company.ifsc]] : []),
  );
  return rows;
}

// What a quotation says, piece by piece — the printed page (PDF) and the Word
// download are both drawn from this, so they carry the same words and the same
// figures. The totals are the stored ones; only a line's own amount is worked out.
export function quotationModel(q, company = {}) {
  const isDomestic = String(q.country || "").trim().toLowerCase() === "india";
  const companyName = company.name || "Das Superfoods";
  // The currency the prices are in (db/023): in the price heading, in front of
  // every figure, and in the words. None chosen — bare figures, as before.
  const currency = quoteCurrencyOf(q.currency);
  const money = (value) => docMoney(value, currency);
  const term = String(q.shipmentTerm || "").trim();
  const priceColumn = currency
    ? { label: [`Price (${currency})`, "(Case/Box)", term].filter(Boolean).join(" "), lines: [`Price (${currency})`, "(Case/Box)", term].filter(Boolean), width: 100, num: true }
    : { label: "Rate / box", width: 100, num: true };
  const totals = [{ label: "Total", value: money(q.totalValue), strong: true }];
  if (isDomestic && Number(q.igstAmt) > 0) {
    totals.push({ label: `IGST @ ${fmtNum(q.igstRate, 2)}%`, value: money(q.igstAmt), strong: false });
  }
  totals.push({ label: "Grand total", value: money(q.grandTotal), strong: true });
  return {
    currency,
    companyName,
    companyAddress: company.address || "",
    companyIds: [company.gstNo ? `GST ${company.gstNo}` : "", company.iecCode ? `IEC ${company.iecCode}` : ""].filter(Boolean).join(" · "),
    title: "Sales Quotation",
    docNo: q.docNo || "",
    // Under the title: label and value, the number first — as the proforma (decisions/041).
    details: [["Quotation no.", q.docNo || ""], ["Date", fmtDate(q.date)]],
    toLabel: "Quotation to",
    buyerName: q.buyerName || "",
    buyerAddress: q.buyerAddress || "",
    country: q.country || "",
    termsLabel: "Terms",
    terms: [`Shipment: ${q.shipmentTerm || "—"}`, `Payment: ${q.paymentTerm || "—"}`],
    // width in px on the printed page; the column without one takes the rest
    columns: [
      // Named as the proforma names them (decisions/041).
      { label: "Sr. no.", width: 40 }, { label: "Description of goods" }, { label: "HSN code", width: 72 },
      { label: "Boxes", width: 56, num: true }, priceColumn, { label: "Amount", width: 120, num: true },
    ],
    lines: (q.items || []).map((it, i) => [
      String(i + 1), String(it.product ?? ""), String(it.hsn ?? ""), String(it.boxQty ?? ""),
      money(it.boxRate), money(Number(it.boxQty) * Number(it.boxRate)),
    ]),
    totals,
    words: `Amount in words: ${currency ? docAmountInWords(q.grandTotal, currency) : amountInWords(q.grandTotal)}`,
    // Terms typed on this quotation (db/024), numbered in the order they were typed. None typed — no heading.
    conditionsLabel: "Terms & conditions",
    conditions: conditionsFromText(q.terms).map((term, i) => `${i + 1}. ${term}`),
    signFor: companyName,
    signatory: "Authorised signatory",
  };
}

// What a proforma invoice says, piece by piece — the printed page (PDF) and
// the Word download are both drawn from this (decisions/033), and laid out as
// decisions/038 arranged it. The totals are the stored ones; only a line's own
// amount and its units are worked out.
export function proformaModel(pi, company = {}) {
  const isIntl = pi.type === "international";
  const cur = proformaCurrency(pi);
  const companyName = company.name || "Das Superfoods";
  const conditions = conditionsFromText(pi.conditions);
  const text = (value) => (value === null || value === undefined ? "" : String(value));
  const totals = [[
    { text: "Total", span: 3, strong: true },
    { text: text(pi.totalBoxes), strong: true },
    { text: text(proformaUnits(pi)), strong: true },
    { text: "", bare: true },
    { text: fmtNum(isIntl ? pi.totalValue : pi.taxableValue), strong: true },
  ]];
  if (!isIntl) totals.push([{ text: `Tax @ ${fmtNum(pi.taxRate, 2)}%`, span: 6 }, { text: fmtNum(pi.taxAmount) }]);
  for (const c of chargeRows(pi.charges)) {
    totals.push([{ text: c.label, span: 6 }, { text: fmtNum(c.amount) }]);
  }
  totals.push([{ text: `Grand total (${cur})`, span: 6, strong: true }, { text: fmtNum(pi.grandTotal), strong: true }]);
  return {
    companyName,
    companyAddress: company.address || "",
    companyIds: [company.gstNo ? `GST ${company.gstNo}` : "", company.iecCode ? `IEC ${company.iecCode}` : ""].filter(Boolean).join(" · "),
    title: "Proforma invoice",
    docNo: pi.docNo || "",
    // Under the title: label and value, the number first.
    details: [
      ["PI No.", pi.docNo || ""],
      ["PI date", fmtDate(pi.date)],
      ...(pi.buyerOrderNo ? [["Buyer order no.", pi.buyerOrderNo], ["Buyer order date", fmtDate(pi.buyerOrderDate)]] : []),
    ],
    parties: [
      { label: "Buyer", name: pi.buyerName || "", address: pi.buyerAddress || "",
        // db/044: how to reach them, as the party master held it when this
        // proforma was saved.
        contact: contactLines({ mobile: pi.buyerMobile, email: pi.buyerEmail, taxId: pi.buyerTaxId }) },
      // A private-label proforma heads this party "Ship to", never "Consignee" (decisions/014).
      { label: isIntl ? "Consignee" : "Ship to", name: pi.consigneeName || "—", address: pi.consigneeAddress || "",
        contact: contactLines({ mobile: pi.consigneeMobile, email: pi.consigneeEmail, taxId: pi.consigneeTaxId }) },
    ],
    // Ports (when typed) and the terms of the deal, in the third box beside the parties.
    // No "Currency" line: the currency is in the headings and the totals (decisions/038).
    shipment: (() => {
      const ports = pi.portOfLoading || pi.destinationPort
        ? [["Port of loading", pi.portOfLoading || "—"], ["Destination port", pi.destinationPort || "—"]] : [];
      const terms = [["Shipment terms", pi.shipmentTerm || "—"], ["Payment terms", pi.paymentTerm || "—"]];
      // Its own section under the parties (decisions/039): the ports on the left,
      // the terms on the right; with no ports, the terms alone.
      return { label: "Shipment details", rows: [...ports, ...terms], columns: [ports, terms].filter((c) => c.length) };
    })(),
    // width in px on the printed page; the column without one takes the rest
    columns: [
      { label: "Sr. no.", width: 40 }, { label: "Description of goods" }, { label: "HSN code", width: 72 },
      { label: "Boxes", width: 56, num: true }, { label: "Units", width: 56, num: true },
      { label: isIntl ? `Rate / box (${cur})` : `MRP / box (${cur})`, width: 96, num: true },
      { label: isIntl ? `Amount (${cur})` : `Taxable value (${cur})`, width: 110, num: true },
    ],
    lines: (pi.items || []).map((it, i) => [
      String(i + 1), proformaDescription(it), text(it.hsn), text(it.boxQty), text(unitsFromBoxes(it.boxQty, it.packsPerBox)),
      fmtNum(isIntl ? it.rate : it.mrp), fmtNum(proformaLineAmount(pi, it)),
    ]),
    totals,
    words: `Amount in words: ${docAmountInWords(pi.grandTotal, cur)}`,
    // The party's conditions as they stand on this proforma (decisions/036), numbered.
    conditions: conditions.length ? { label: "Terms & conditions", lines: conditions.map((c, i) => `${i + 1}. ${c}`) } : null,
    additional: pi.additionalDetails || "",
    bank: {
      title: "Bank details for transfer",
      rows: [
        ["Account name:", company.accountName || "—"], ["Bank:", company.bankName || "—"], ["Branch:", company.bankBranch || "—"],
        ["Account number:", company.accountNo || "—"], ["Swift code:", company.swift || "—"],
        ...(company.ifsc ? [["IFSC code:", company.ifsc]] : []),
      ],
    },
    signFor: companyName,
    signatory: "Authorised signatory",
  };
}
