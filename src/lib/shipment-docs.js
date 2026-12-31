// A shipment's three export documents — the commercial invoice, the export
// invoice ("Supply Meant for Export with Payment of Integrated Tax (IGST)")
// and the packing list — as plain data.
//
// ONE description (shipmentDocModel) is drawn three ways: the printed page the
// browser turns into a PDF, the Word file, and the Excel workbook. They cannot
// disagree, because none of them decides anything of its own.
//
// Totals are the ones the database computed and stored. The only arithmetic
// here is a line's own amount and weight; the rupee rate and rupee amount of a
// line are read from the line itself, where public.save_shipment stored them
// (db/031), so the printed lines always add up to the figure under them.
import { fmtDate, fmtNum, toNumber, unitsFromBoxes, amountInWords, packLabel, contactLines } from "./format.js";
// The shape this buyer's documents take (db/040). Every page below asks it
// what to leave out and what to add; a shipment with no format of its own
// gets the plain one, which hides nothing and adds nothing.
import { docFormat, docFills, hides, extrasAt, extraPair, extraText } from "./doc-format.js";

const round2 = (n) => Math.round((n + Number.EPSILON) * 100) / 100;
const round3 = (n) => Math.round((n + Number.EPSILON) * 1000) / 1000;
const text = (value) => (value === null || value === undefined ? "" : String(value));
const filled = (list) => list.filter((line) => text(line).trim() !== "");

export const DECLARATION =
  "We declare that this Invoice shows the actual price of goods described and that all particulars are true and correct.";
export const PACKING_RETURN = "Please seal & sign and return to us by Email/Fax.";
export const EXPORT_INVOICE_TITLE = "Supply Meant for Export with Payment of Integrated Tax (IGST)";

/* The company block a shipment prints is the one stored on it when the set was
   generated. A shipment invoiced before the profile carried the account name
   and branch (db/015–016) has no such keys at all; for those two only, the
   current profile fills the gap. A stored value — even a blank one — wins.   */
export function shipmentCompany(snapshot, current) {
  const stored = snapshot || {};
  const now = current || {};
  const fill = (key) => (Object.prototype.hasOwnProperty.call(stored, key) ? stored[key] : now[key]) || "";
  // db/039 freezes the IFSC too; a shipment invoiced before it has no such
  // key, so the profile fills that one gap the same way.
  return { ...stored, accountName: fill("accountName"), bankBranch: fill("bankBranch"), ifsc: fill("ifsc") };
}

export function shipmentModel(s, pi) {
  if (!pi) throw new Error(`The proforma ${s.piNo || ""} this shipment was raised against could not be loaded, so its documents cannot be drawn.`);
  const intl = pi.type === "international";
  const exchange = toNumber(s.exchangeRate);
  let base = 0, inrBase = 0;
  const lines = (s.items || []).map((it, i) => {
    const boxes = toNumber(it.boxQty);
    const price = toNumber(intl ? it.rate : it.mrp);
    // The rupee figures are the stored ones (db/031). A shipment invoiced
    // before that migration carries none, so they are worked out the same way.
    const inrRate = it.inrRate === undefined || it.inrRate === null ? round2(price * exchange) : toNumber(it.inrRate);
    const inrAmount = it.inrAmount === undefined || it.inrAmount === null ? round2(boxes * inrRate) : toNumber(it.inrAmount);
    base += boxes * price;
    inrBase += inrAmount;
    return {
      no: i + 1, name: it.name || "", hsn: it.hsn || "", pack: packLabel(it),
      // db/050: which container this line is packed in, and which proforma it
      // came from. Both are empty on a shipment raised before db/050, which
      // then draws exactly as it did.
      containerNo: it.containerNo || "", piNo: it.piNo || "",
      batchNo: it.batchNo || "", mfgDate: it.mfgDate || "", expDate: it.expDate || "",
      boxes, units: unitsFromBoxes(it.boxQty, it.packsPerBox), price, amount: round2(boxes * price),
      inrRate, inrAmount,
      netPerBox: toNumber(it.netWt), grossPerBox: toNumber(it.grossWt),
      net: round3(boxes * toNumber(it.netWt)), gross: round3(boxes * toNumber(it.grossWt)),
    };
  });
  // The freight is charged beside the lines unless it was folded into the
  // rates (db/033), in which case it is already inside every figure above.
  const freightInRate = s.freightInRate === true;
  const freight = toNumber(s.freight), other = toNumber(s.otherAdj);
  const charged = freightInRate ? 0 : freight;
  const tax = s.taxInvoice || {}, com = s.commercialInvoice || {}, pack = s.packingList || {};
  const comCurrency = com.currency || pi.currency;
  return {
    intl, currency: pi.currency, lines, incoterm: s.incoterm || pi.shipmentTerm || "",
    subtotal: round2(base), inrSubtotal: round2(inrBase),
    freightInRate, freight, other, otherReason: s.otherReason || "",
    docTotal: round2(base + charged + other),
    exchangeRate: exchange, converted: pi.currency !== "INR",
    tax: { no: s.taxDocNo, consignee: tax.consignee || "", total: toNumber(tax.total), gstPercent: toNumber(s.gstPercent),
      gst: toNumber(tax.gst), grandTotal: toNumber(tax.grandTotal) },
    commercial: { no: s.commercialDocNo, consignee: com.consignee || "", currency: comCurrency,
      total: toNumber(com.total), converted: comCurrency !== pi.currency },
    packing: { boxes: toNumber(pack.totalBoxes), units: toNumber(pack.totalPacks),
      net: toNumber(pack.netWeight), gross: toNumber(pack.grossWeight) },
  };
}

/* ------------------------------------------------- the blocks of a document */

// The numbers in the heading, labelled — and ONLY these (decisions/053):
// the document's own number and date, the proforma's, and the buyer's order.
// The packing list calls its own number a packing list number, though it is
// the same number as the invoice's.
//
// Nothing else belongs here: not the shipping bill or the exporter's reference
// (decisions/052), and not the exchange rate, which prints under the export
// invoice's totals where the other figures are.
export function shipmentHeader(s, docNo, o = {}) {
  const what = o.numberLabel || "Invoice";
  // db/050: an invoice can be raised against more than one proforma, and the
  // heading names every one of them. A list of one reads as it always did.
  const pis = Array.isArray(s.proformas) && s.proformas.length
    ? s.proformas : [{ no: s.piNo || "", date: s.piDate }];
  const rows = [[`${what} No`, docNo], [`${what} Date`, fmtDate(s.date)],
    ["P.I. No", pis.map((e) => e.no).filter(Boolean).join(", ")],
    ["P.I. Date", pis.map((e) => fmtDate(e.date)).filter(Boolean).join(", ")]];
  if (s.orderNo) rows.push(["Buyer's Order No", s.orderNo], ["Order Date", fmtDate(s.orderDate)]);
  // db/040: a letter of credit number, a consignment note — whatever this
  // buyer's documents carry here, after the numbers that are always there,
  // answered for this shipment where the desk answered it (db/042).
  const fmt = docFormat(s.docFormat);
  const fills = docFills(s.docFills);
  extrasAt(fmt, "details").forEach((e) => rows.push(extraPair(e, fills)));
  return rows;
}

// Marks & Nos.: the container and its seals, one to a line, in the first cell
// of the line table — as the export documents print them (spec 3).
export const containersOf = (s) => (Array.isArray(s.containers) && s.containers.length
  ? s.containers
  : [{ no: s.containerNo || "", customsSeal: s.customSeal || "",
       vehicleNo: s.vehicleNo || "", lineSeal: s.lineSeal || "" }])
  .filter((c) => (c.no || c.customsSeal || c.vehicleNo || c.lineSeal));

export const containerMarks = (c, label) => filled([
  c.no ? `Container ${label || ""}${c.no}` : "",
  c.customsSeal ? `Custom seal ${c.customsSeal}` : "",
  c.vehicleNo ? `Vehicle ${c.vehicleNo}` : "",
  c.lineSeal ? `Line seal ${c.lineSeal}` : "",
]);

// db/050: a shipment can fill more than one container, and each prints with
// its own seals, numbered so the buyer can tell them apart. With one
// container the block reads exactly as it did.
export const marksLines = (s) => {
  const cons = containersOf(s);
  return cons.length > 1
    ? cons.flatMap((c, i) => containerMarks(c, `${i + 1}: `))
    : containerMarks(cons[0] || {}, "");
};

// How the goods travel, said once for all three documents. "Final destination"
// is deliberately absent (spec 2).
export const shipmentLines = (s, pi) => {
  const fmt = docFormat(s && s.docFormat);
  const fills = docFills(s && s.docFills);
  return filled([
  // db/040: a buyer who does not want to read how the goods reached the port.
  ...(hides(fmt, "receipt") ? [] : [
    `Pre-carriage by: ${s.preCarriage || "Road"}`,
    s.portOfReceipt ? `Port of receipt: ${s.portOfReceipt}` : "",
  ]),
  `Port of loading: ${s.portOfLoading || "—"}`,
  `Port of discharge: ${(pi && pi.destinationPort) || "—"}`,
  `Terms of delivery: ${s.incoterm || (pi && pi.shipmentTerm) || "—"}`,
  // The invoice's own wording when it has one, else the proforma's (db/036).
  // db/043: a buyer under a letter of credit whose terms are stated there.
  hides(fmt, "payment") || !((s && s.paymentTerm) || (pi && pi.paymentTerm)) ? ""
    : `Payment terms: ${(s && s.paymentTerm) || pi.paymentTerm}`,
  // db/040: the desk's own lines about this shipment, under the terms.
  ...extrasAt(fmt, "shipment").map((e) => extraText(e, fills)),
  ]);
};

// Charges under the lines, in the currency the lines are priced in — or, for
// the export invoice, those same charges at the exchange rate.
export function shipmentCharges(m, inr) {
  const at = (n) => (inr ? round2(n * m.exchangeRate) : n);
  const rows = [];
  // Freight inside the rates is not a charge of its own (db/033, spec 5).
  if (m.freight && !m.freightInRate) rows.push([inr ? "Freight (₹)" : `Freight (${m.currency})`, at(m.freight)]);
  if (m.other) {
    rows.push([(m.otherReason ? `Other — ${m.otherReason}` : "Other charge / deduction") + (inr ? " (₹)" : ` (${m.currency})`), at(m.other)]);
  }
  return rows;
}

// From the lines to the rupee grand total of the export invoice. No round off
// (db/030): every figure stands as it is, to 2 decimals.
export function taxInvoiceTotals(m) {
  return [
    ...shipmentCharges(m, true),
    ["Taxable value (₹)", m.tax.total],
    [`IGST @ ${m.tax.gstPercent}%`, m.tax.gst],
    ["GRAND TOTAL (₹)", m.tax.grandTotal, true],
    // The rate the rupee figures were reached at. It belongs with the figures,
    // not in the heading (decisions/053), and a rupee invoice needs none.
    ...(m.converted ? [[`Exchange Rate (1 ${m.currency} = ₹)`, m.exchangeRate]] : []),
  ];
}

// The commercial invoice only needs a conversion when it is issued in a
// currency other than the one the lines are priced in.
export function commercialInvoiceTotals(m) {
  if (!m.commercial.converted) return [];
  return [[`Exchange rate (₹ per ${m.currency === "INR" ? m.commercial.currency : m.currency})`, m.exchangeRate],
    [`Total (${m.commercial.currency})`, m.commercial.total, true]];
}

export const bankRows = (company) => [
  ["Account Name", company.accountName || ""], ["Bank", company.bankName || ""], ["Branch", company.bankBranch || ""],
  ["Account Number", String(company.accountNo || "")], ["Swift Code", company.swift || ""],
  // Last, and only when the profile holds one (decisions/068).
  ...(company.ifsc ? [["IFSC Code", company.ifsc]] : []),
];

/* ------------------------------------------------ the three documents, once */

/* Every page: its title and the label over the exporter block, the numbers on
   the right, who it is for and how it travels, the line table, what is under
   it, the weights, the amount in words, the bank and the declaration.
   Figures are formatted here — a Word file and a printed page both hold text
   — and a cell given as a list of texts prints as a line each.             */
export function shipmentDocModel(s, pi, company = {}) {
  const m = shipmentModel(s, pi);
  // db/040: what this buyer's documents leave out and what they add, with
  // this shipment's own answers to the lines the shape asks for (db/042).
  const fmt = docFormat(s && s.docFormat);
  const fills = docFills(s && s.docFills);
  const companyName = company.name || "Das Superfoods";
  const marks = marksLines(s);
  const symbol = (currency) => (currency === "INR" ? "₹" : "US$");

  // The columns every document shares, before its own price or weight columns.
  const goodsColumns = [
    ...(hides(fmt, "marks") ? [] : [{ label: "Marks & Nos. / Container No.", lines: ["Marks & Nos.", "Container No."], width: 76 }]),
    ...(hides(fmt, "batch") ? [] : [{ label: "Batch No. / MFG / Best before", lines: ["Batch No.", "MFG /", "Best before"], width: 76 }]),
    ...(hides(fmt, "hsn") ? [] : [{ label: "HSN Code", width: 54 }]),
    { label: "Description of Goods" },
    ...(hides(fmt, "packing") ? [] : [{ label: "Packing", width: 60 }]),
    { label: "Qty (Box)", lines: ["Qty", "(Box)"], width: 46, num: true },
  ];
  // The goods cells of a line. The marks sit in the first row's cell.
  //
  // The description is the product and what a box of it weighs — no
  // "TOTAL ___ Carton" above the first one (the owner, 2026-12-05): the boxes
  // are counted in the Qty column, totalled under it, and said again on the
  // packing list. Saying it inside the description as well read as part of the
  // first product's name.
  /* db/050: when the goods fill more than one container the lines are drawn
     in CONTAINER ORDER — each container's number and seals printed once
     against its own block of lines, with a blank row between the blocks.
     That is how the desk writes the invoice by hand, and it is the only
     layout that answers the question the Marks column exists to answer:
     which goods, and which batches, are inside which box. Repeating the
     container against every line reads as noise; printing both containers
     stacked in the first cell says nothing at all about what is in each.

     A line the desk left unassigned falls to the end, under no container.
     The console does not guess which box it went into.

     With one container nothing changes: the whole marks block sits in the
     first row's cell, exactly as it always did. */
  const cons = containersOf(s);
  const grouped = cons.length > 1 && (m.lines || []).some((l) => l.containerNo);
  /* The marks cell is MERGED down its block, so the container's number and
     seals stand against every line they cover — the way the desk rules the
     page by hand. The row that opens a block carries the number of rows it
     spans; the rows it covers carry 0, and every renderer draws no cell at
     all for those. That merge is what separates one container from the
     next, so there is no blank row between blocks: it would only cost a
     line of the single page the documents have to fit on. */
  const blocks = grouped
    ? [
        ...cons.map((c) => ({ marks: containerMarks(c, ""), ls: m.lines.filter((l) => l.containerNo === c.no) })),
        { marks: [], ls: m.lines.filter((l) => !cons.some((c) => c.no === l.containerNo)) },
      ].filter((g) => g.ls.length > 0)
    // One container, so the whole table is one block and the marks stand
    // against all of it, exactly as they describe all of it.
    : [{ marks, ls: m.lines }];
  const rows = blocks.flatMap((g) => g.ls.map((l, li) => ({
    line: l, marks: li === 0 ? g.marks : [], span: li === 0 ? g.ls.length : 0 })));
  // Parallel to the rows the pages draw: how far each marks cell reaches.
  const marksSpan = hides(fmt, "marks") ? [] : rows.map((r) => r.span);

  const goodsCells = (l, cellMarks) => [
    ...(hides(fmt, "marks") ? [] : [cellMarks]),
    /* The batch cell carries no labels of its own (the owner, 2026-12-31:
       "as marked MFG and best before no need to mention in the Invoice and
       packing list, we have already set header over there"). The column
       head already reads Batch No. / MFG / Best before, and the three lines
       sit under it in that order, so printing the words again in every row
       says the same thing twice down the length of the page.

       One exception, which the desk's figures have never yet produced: a
       line with a best-before date and NO manufacturing date would leave a
       lone date sitting on the MFG line and be read as the wrong date on a
       shipping document. There, and only there, the words stay. */
    ...(hides(fmt, "batch") ? [] : [filled([
      l.batchNo,
      l.mfgDate ? fmtDate(l.mfgDate) : "",
      l.expDate ? (l.mfgDate ? fmtDate(l.expDate) : `Best before ${fmtDate(l.expDate)}`) : "",
    ])]),
    ...(hides(fmt, "hsn") ? [] : [l.hsn]),
    filled([
      l.name,
      // db/043: a buyer who wants the product named and nothing else.
      hides(fmt, "perbox") || !(l.netPerBox || l.grossPerBox) ? ""
        : `NET Wt. ${fmtNum(l.netPerBox, 3)} Kgs, Gr wt ${fmtNum(l.grossPerBox, 3)} Kgs`,
    ]),
    ...(hides(fmt, "packing") ? [] : [l.pack]),
    text(l.boxes),
  ];
  // The goods columns, however many survived. The last of them holds the box
  // count, so a totals label runs across the rest; a money row runs across
  // them and the rate column too.
  const goods = goodsColumns.length;
  /* The body of a document's table: its own goods cells, plus whatever that
     document puts after them, with a blank row wherever the container
     changes. The PDF, the Word file and the Excel all read these same rows,
     so the three can never disagree about what sits in which container. */
  const bodyRows = (after) => rows.map((r) => [...goodsCells(r.line, r.marks), ...after(r.line)]);
  const weights = [
    // db/043: the two bold lines can go; a line of the desk's own put here stays.
    ...(hides(fmt, "weights") ? [] : [
      `NET WEIGHT: ${fmtNum(m.packing.net, 3)} KGS`,
      `GROSS WEIGHT: ${fmtNum(m.packing.gross, 3)} KGS`,
    ]),
    // db/040: a consignment note, a credit reference — under the table, above
    // the bank block, on all three documents.
    ...extrasAt(fmt, "foot").map((e) => extraText(e, fills)),
  ];
  // db/043: null when the shape leaves the whole block off — every renderer
  // already knew how to draw a page without one.
  const bank = hides(fmt, "bank") ? null : {
    title: "Bank details for transfer",
    rows: [
      ...bankRows(company).map(([name, value]) => [`${name}:`, value || "—"]),
      ...extrasAt(fmt, "bank").map((e) => extraPair(e, fills)),
    ],
  };
  // db/043: the declaration, and the desk's own lines kept with it.
  const says = (...lines) => (hides(fmt, "declaration") ? [] : filled(lines))
    .concat(extrasAt(fmt, "declaration").map((e) => extraText(e, fills)));
  // db/043: a full-width row under the totals, inside the table's own border.
  const tableRows = extrasAt(fmt, "table").map((e) => [{ text: extraText(e, fills), span: 0, left: true }]);
  const party = (label, lines, own = []) => ({
    label,
    lines: filled(lines).concat(own.map((e) => extraText(e, fills))),
    nameFirst: true,
  });

  /* The consignee is named with its full address (the owner, 2026-12-05).
     Which address that is depends on who was chosen on the invoice form:
     the proforma's own consignee has one of its own, the buyer named as its
     own consignee keeps the buyer's, and TO THE ORDER — which is a bank's
     endorsement, not a company — has none to print. An alternative consignee
     the party master lists by name alone prints by name alone; a wrong
     address is worse than no address. */
  /* db/044: how to reach the buyer, frozen onto this shipment when it was
     raised. A shipment invoiced before db/044 carries none and prints none. */
  const buyerContact = contactLines({ mobile: s.buyerMobile, email: s.buyerEmail, taxId: s.buyerTaxId });
  const consigneeContact = contactLines({ mobile: s.consigneeMobile, email: s.consigneeEmail, taxId: s.consigneeTaxId });

  const consignee = (name) => {
    // db/043: a buyer who is its own consignee and wants the block gone.
    if (hides(fmt, "consignee")) return null;
    const own = extrasAt(fmt, "consignee");
    const who = text(name).trim();
    if (!who) return party("Consignee", ["—"], own);
    const same = (other) => text(other).trim().toLowerCase() === who.toLowerCase();
    /* Whose details these are follows whose address it is, by the same rule
       (decisions/058): the proforma's own consignee has its own, the buyer
       named as its own consignee keeps the buyer's, and a consignee the party
       master lists by name alone has none — wrong details are worse than none. */
    const address = same(pi.consigneeName) ? pi.consigneeAddress
      : same(s.buyerName) ? s.buyerAddress : "";
    const contact = same(pi.consigneeName) ? consigneeContact
      : same(s.buyerName) ? buyerContact : [];
    return party("Consignee", [who, address || "", ...contact], own);
  };
  // Who the page is for: the buyer always, the consignee unless it is off.
  const addressedTo = (name) => filled([
    party("Buyer", [s.buyerName || "—", s.buyerAddress || "", ...buyerContact], extrasAt(fmt, "buyer")),
    consignee(name),
  ]);
  const travel = { label: "Shipment", lines: shipmentLines(s, pi) };

  // The money table of an invoice: the shared goods columns, then the rate and
  // the amount in the currency the lines are PRICED in, with the ladder under
  // them — the charges, the grand total, and any conversion after it.
  const moneyPage = (o) => {
    const sym = symbol(o.currency);
    return {
      columns: [...goodsColumns,
        { label: `Rate (${o.currency}) / Per Carton`, lines: [`Rate (${o.currency})`, "Per Carton"], width: 72, num: true },
        { label: `Amount (${o.currency})`, lines: ["Amount", `(${o.currency})`], width: 78, num: true }],
      lines: bodyRows((l) => [`${sym} ${fmtNum(o.rate(l))}`, fmtNum(o.amount(l))]), marksSpan,
      totals: [
        [{ text: o.totalLabel, span: goods - 1, strong: true }, { text: text(m.packing.boxes), strong: true },
          { text: "", bare: true }, { text: fmtNum(o.lineTotal), strong: true }],
        ...o.under.map(([label, value, strong]) => [
          { text: label, span: goods + 1, strong: Boolean(strong) }, { text: fmtNum(value), strong: Boolean(strong) },
        ]),
        // db/043: the desk's own rows, each across the whole table.
        ...tableRows.map(([c]) => [{ ...c, span: goods + 2 }]),
      ],
    };
  };
  // The commercial invoice's bottom line carries the incoterm (spec 3.1). With
  // nothing charged beside the lines it IS the line total, so it is said once.
  const grandLabel = `GRAND TOTAL ${m.incoterm}`.trim();
  const charges = shipmentCharges(m, false);

  return {
    companyName,
    companyAddress: company.address || "",
    // The heading's last line, as the owner's own letterhead has it: these
    // two and nothing else (decisions/053). The telephone is in the address.
    companyIds: filled([
      company.gstNo ? `GSTIN No.: ${company.gstNo}` : "",
      company.iecCode ? `I.E. Code: ${company.iecCode}` : "",
    ]).join("   "),
    // db/043: a licence, a registration — under the address, on every page.
    companyNotes: extrasAt(fmt, "head").map((e) => extraText(e, fills)),
    // What Word calls the file inside itself; each page carries its own title.
    title: "Invoice",
    docNo: s.docNo || "",
    signFor: companyName,
    signatory: "Authorised signatory",
    pages: [
      {
        title: "Commercial Invoice", subtitle: "",
        exporterLabel: "Exporter",
        details: shipmentHeader(s, m.commercial.no),
        left: addressedTo(m.commercial.consignee),
        right: [travel],
        ...moneyPage({
          currency: m.currency,
          rate: (l) => l.price, amount: (l) => l.amount,
          lineTotal: m.subtotal,
          totalLabel: charges.length ? "Total" : grandLabel,
          under: [
            ...charges,
            ...(charges.length ? [[grandLabel, m.docTotal, true]] : []),
            ...commercialInvoiceTotals(m),
          ],
        }),
        notes: weights,
        words: hides(fmt, "words") ? ""
          : `Amount in words: ${[m.incoterm, amountInWords(m.commercial.total, m.commercial.currency)].filter(Boolean).join(" ")}`,
        bank, declaration: says(DECLARATION),
      },
      {
        title: "Export Invoice", subtitle: EXPORT_INVOICE_TITLE,
        // The export invoice names us as the maker as well as the shipper.
        exporterLabel: "Manufacturer/Exporter",
        details: shipmentHeader(s, m.tax.no),
        left: addressedTo(m.tax.consignee),
        right: [travel],
        ...moneyPage({
          currency: "INR",
          // The rupee figures of the lines, as stored (db/031).
          rate: (l) => l.inrRate, amount: (l) => l.inrAmount,
          lineTotal: m.inrSubtotal,
          totalLabel: "Total Amount",
          under: taxInvoiceTotals(m),
        }),
        notes: weights,
        words: hides(fmt, "words") ? "" : `Amount in words: ${amountInWords(m.tax.grandTotal, "INR")}`,
        bank, declaration: says(DECLARATION),
      },
      {
        title: "Packing List", subtitle: "",
        exporterLabel: "Exporter",
        details: shipmentHeader(s, s.docNo, { numberLabel: "Packing List" }),
        left: addressedTo(m.commercial.consignee),
        right: [travel],
        columns: [...goodsColumns,
          { label: "Qty (Nos)", lines: ["Qty", "(Nos)"], width: 56, num: true },
          { label: "Net Wt. (Kgs)", lines: ["Net Wt.", "(Kgs)"], width: 66, num: true },
          { label: "Gross Wt. (Kgs)", lines: ["Gross Wt.", "(Kgs)"], width: 66, num: true }],
        lines: bodyRows((l) => [text(l.units), fmtNum(l.net, 3), fmtNum(l.gross, 3)]), marksSpan,
        totals: [
          [
            { text: "Grand Total", span: goods - 1, strong: true }, { text: text(m.packing.boxes), strong: true },
            { text: text(m.packing.units), strong: true },
            { text: fmtNum(m.packing.net, 3), strong: true }, { text: fmtNum(m.packing.gross, 3), strong: true },
          ],
          ...tableRows.map(([c]) => [{ ...c, span: goods + 3 }]),
        ],
        notes: [`TOTAL CARTONS: ${fmtNum(m.packing.boxes, 0)}`, ...weights],
        // A packing list carries no money, so no amount in words.
        words: "",
        bank, declaration: says(DECLARATION, PACKING_RETURN),
      },
    ],
  };
}

// word.js draws the Word file from this same description.
export const shipmentWordModel = shipmentDocModel;

/* ------------------------------------------------------------ Excel sheets */
// The workbook says what the pages say, cell for cell. A cell given as several
// texts becomes one cell with the lines run together, so a sheet stays a grid.
const flat = (cell) => (Array.isArray(cell) ? cell.join(" / ") : text(cell));
const pairs = (rows) => {      // [[label, value], …] laid out two to a row
  const out = [];
  for (let i = 0; i < rows.length; i += 2) out.push([rows[i][0], rows[i][1], "", rows[i + 1] ? rows[i + 1][0] : "", rows[i + 1] ? rows[i + 1][1] : ""]);
  return out;
};

export function sheetRowsFromPage(m, page) {
  const spread = (row) => {    // a totals row, spread over the columns it spans
    const cells = [];
    row.forEach((c) => { cells.push(c.bare ? "" : flat(c.text)); for (let i = 1; i < (c.span || 1); i += 1) cells.push(""); });
    return cells;
  };
  return [
    [m.companyName], [m.companyAddress], [m.companyIds],
    ...(m.companyNotes || []).map((n) => [n]), [],
    [page.exporterLabel], [page.title], ...(page.subtitle ? [[page.subtitle]] : []),
    ...pairs(page.details), [],
    ...page.left.map((b) => [b.label, ...b.lines]),
    ...page.right.map((b) => [b.label, ...b.lines]), [],
    page.columns.map((c) => c.label),
    ...page.lines.map((cells) => cells.map(flat)),
    ...page.totals.map(spread),
    [],
    ...page.notes.map((n) => [n]),
    ...(page.words ? [[page.words]] : []),
    ...(page.bank ? [[], [page.bank.title], ...page.bank.rows] : []),
    ...(page.declaration.length ? [[], ...page.declaration.map((d) => [d])] : []),
    [], [`For ${m.signFor}`], [m.signatory],
  ];
}

export const SHIPMENT_PRICE_WIDTHS = [22, 22, 14, 42, 16, 12, 18, 18];
export const SHIPMENT_PACKING_WIDTHS = [22, 22, 14, 42, 16, 12, 12, 14, 14];

// The first two widths belong to the marks column and the batch column. A
// sheet that does not draw one does not reserve room for it either (db/040).
/* The widths of the goods columns, in the order goodsColumns builds them.
   Dropping a column must drop its width, or every column after it is drawn
   at its neighbour's size (db/043 made four of the six droppable). */
const GOODS_IDS = ["marks", "batch", "hsn", "desc", "packing", "qty"];
export const widthsFor = (widths, fmt) =>
  widths.filter((w, i) => i >= GOODS_IDS.length || !hides(fmt, GOODS_IDS[i]));

// The workbook: one sheet per document, in the order they are printed.
export function shipmentSheets(s, pi, company) {
  const m = shipmentDocModel(s, pi, company);
  const fmt = docFormat(s && s.docFormat);
  const widths = [SHIPMENT_PRICE_WIDTHS, SHIPMENT_PRICE_WIDTHS, SHIPMENT_PACKING_WIDTHS];
  return m.pages.map((page, i) => ({ name: page.title, rows: sheetRowsFromPage(m, page), widths: widthsFor(widths[i], fmt) }));
}

// One document's rows on their own, for a single-document download.
export const commercialInvoiceRows = (s, pi, company) => shipmentSheets(s, pi, company)[0].rows;
export const taxInvoiceRows = (s, pi, company) => shipmentSheets(s, pi, company)[1].rows;
export const packingListRows = (s, pi, company) => shipmentSheets(s, pi, company)[2].rows;
