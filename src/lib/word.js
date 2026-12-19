// A quotation or a proforma as a Word file (.docx). Each is drawn from its
// model — the same description the printed page (PDF) is drawn from — so it
// carries the same words and the same figures, laid out the same way. Unlike
// the PDF, every part of it can be edited in Word afterwards.
import { quotationModel, quotationFileName, proformaModel, fileSafe } from "./documents.js";
import { shipmentWordModel } from "./shipment-docs.js";

// The print colours of tokens.css, as Word wants them.
const INK = "111111";
const MUTED = "555555";
const RULE = "999999";
const FILL = "F1F1F1";
// The proforma's heading row: the console's terracotta at about a tenth over
// paper, with the same colour taken darker for the lines (decisions/040).
const ACCENT_FILL = "FBEDE7";
const ACCENT_RULE = "E8C3B2";

// Sizes are in half-points; the PDF is set in 12px (9pt) Roboto.
const BODY = 18;
const SMALL = 17;
const NAME = 27;
const TITLE = 30;

// A4 with 14 mm margins, as the PDF. Measured in twips (1/20 pt); 15 to a px.
const PAGE = { width: 11906, height: 16838, margin: 794 };
const CONTENT = PAGE.width - 2 * PAGE.margin;
const px = (n) => Math.round(n * 15);
const HALF = [Math.round(CONTENT / 2), CONTENT - Math.round(CONTENT / 2)];
const LETTERHEAD = [Math.round(CONTENT * 0.6), CONTENT - Math.round(CONTENT * 0.6)];

// A Word file cannot hold a control character, and a line break inside a box
// prints as a space on the PDF — so it does here too.
export const wordText = (value) => String(value ?? "")
  .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F￾￿]/g, "")
  .replace(/\s*[\r\n]+\s*/g, " ");

// The pieces both documents are built from. docx: the "docx" library, passed
// in so that only a download loads it.
function kit(docx) {
  const { Document, Paragraph, TextRun, Table, TableRow, TableCell, WidthType, AlignmentType, BorderStyle, ShadingType, TableLayoutType, VerticalAlign } = docx;

  const run = (text, o = {}) => new TextRun({
    text: wordText(text), bold: o.bold, italics: o.italics, size: o.size, allCaps: o.caps,
    color: o.muted ? MUTED : undefined, characterSpacing: o.tracking,
  });
  const para = (runs, o = {}) => new Paragraph({
    children: [].concat(runs),
    alignment: o.right ? AlignmentType.RIGHT : AlignmentType.LEFT,
    spacing: { before: o.before || 0, after: o.after || 0 },
    border: o.border, keepNext: o.keepNext, run: o.mark,
  });
  // A paragraph that only holds space (or a rule): its own line is made as small as Word allows.
  const spacer = (o) => para(run("", { size: 2 }), { ...o, mark: { size: 2 } });
  // A small bold grey heading — never capitals (decisions/038, 041).
  const heading = (text, o = {}) => para(run(text, { muted: true, bold: true, size: SMALL }), { after: px(3), ...o });
  const filled = (list) => list.filter((t) => wordText(t).trim() !== "");

  const none = { style: BorderStyle.NONE, size: 0, color: "FFFFFF" };
  const line = { style: BorderStyle.SINGLE, size: 6, color: RULE };
  const all = (b) => ({ top: b, bottom: b, left: b, right: b });

  // Two things side by side, with nothing drawn around them — on a coloured
  // band when a fill is given (the proforma's letterhead, decisions/040).
  const sideBySide = (left, right, widths, gap = 0, o = {}) => new Table({
    width: { size: CONTENT, type: WidthType.DXA }, columnWidths: widths, layout: TableLayoutType.FIXED,
    borders: { ...all(none), insideHorizontal: none, insideVertical: none },
    rows: [new TableRow({
      cantSplit: true,
      children: [left, right].map((children, i) => new TableCell({
        width: { size: widths[i], type: WidthType.DXA }, borders: all(none), children,
        verticalAlign: o.bottom ? VerticalAlign.BOTTOM : undefined,
        shading: o.fill ? { type: ShadingType.CLEAR, fill: o.fill, color: "auto" } : undefined,
        margins: o.fill
          ? { top: px(12), bottom: px(12), left: i === 0 ? px(12) : gap, right: i === 0 ? gap : px(12) }
          : { top: 0, bottom: 0, left: i === 1 ? gap : 0, right: i === 0 ? gap : 0 },
      })),
    })],
  });

  // Cells side by side; boxed[i] draws a thin line round cell i (the proforma's parties, its bank box).
  const boxes = (cells, widths, o = {}) => new Table({
    width: { size: CONTENT, type: WidthType.DXA }, columnWidths: widths, layout: TableLayoutType.FIXED,
    borders: { ...all(none), insideHorizontal: none, insideVertical: none },
    rows: [new TableRow({
      cantSplit: true,
      children: cells.map((children, i) => {
        const boxed = !o.boxed || o.boxed[i];
        return new TableCell({
          width: { size: widths[i], type: WidthType.DXA }, borders: all(boxed ? line : none), children,
          verticalAlign: o.bottom ? VerticalAlign.BOTTOM : undefined,
          margins: boxed ? { top: px(8), bottom: px(8), left: px(10), right: px(10) } : { top: 0, bottom: 0, left: px(16), right: 0 },
        });
      }),
    })],
  });

  // The price table. columns: [{ label, lines?, width?, num? }] — a width is
  // the PDF's, in px, and the column without one takes what is left. lines:
  // one array of texts per product. totals: rows of cells
  // [{ text, span?, strong?, bare? }], right-aligned as on the PDF.
  const priceTable = (columns, lines, totals, o = {}) => {
    const caps = o.caps !== false;
    // The heading row's own colours; the rest of the table keeps the plain rule.
    const fill = o.fill || FILL;
    const headRule = o.headRule ? { style: BorderStyle.SINGLE, size: 6, color: o.headRule } : line;
    // A little wider than the PDF: Word keeps a column to its width where the
    // browser lets a heading push it out.
    // And never narrower than its own heading ("TAXABLE VALUE"), so a heading stays on its line.
    const per = o.charWidth || (caps ? 9.2 : 6.4);
    const heading = (c) => px(Math.max(...(c.lines || [c.label]).map((l) => wordText(l).length)) * per + 18);
    const fit = (c) => Math.max(Math.round(px(c.width) * 1.1), heading(c));
    const fixed = columns.reduce((sum, c) => sum + (c.width ? fit(c) : 0), 0);
    const widths = columns.map((c) => (c.width ? fit(c) : CONTENT - fixed));
    // A document with many columns is set a little smaller and tighter, as the
    // printed page is (decisions/049), so it still fits on one sheet.
    const body = o.charWidth ? SMALL : undefined;
    const pad = o.charWidth ? { v: px(4), h: px(6) } : { v: px(6), h: px(8) };
    const cell = (text, i, o2 = {}) => new TableCell({
      width: { size: o2.span ? widths.slice(i, i + o2.span).reduce((a, b) => a + b, 0) : widths[i], type: WidthType.DXA },
      columnSpan: o2.span,
      // db/050: a container's marks cell is merged down the block of lines it
      // covers, so the number and seals stand against all of them at once.
      rowSpan: o2.rowSpan,
      borders: all(o2.head ? headRule : line),
      margins: { top: pad.v, bottom: pad.v, left: pad.h, right: pad.h },
      shading: o2.head ? { type: ShadingType.CLEAR, fill, color: "auto" } : undefined,
      // A heading can run over several lines ("Price (USD)" / "(Case/Box)" / "FOB"): a paragraph each.
      // So can a cell: the marks, the batch with its dates, the description.
      children: [].concat(text).map((t) => para(run(t, o2.head ? { bold: true, size: SMALL, caps, tracking: caps ? 10 : 0 } : { bold: o2.bold, size: body }), { right: o2.right, mark: body ? { size: body } : undefined })),
    });
    return new Table({
      width: { size: CONTENT, type: WidthType.DXA }, columnWidths: widths, layout: TableLayoutType.FIXED,
      borders: { ...all(line), insideHorizontal: line, insideVertical: line },
      rows: [
        new TableRow({ tableHeader: true, cantSplit: true, children: columns.map((c, i) => cell(c.lines || c.label, i, { head: true, right: c.num })) }),
        ...lines.map((cells, r) => new TableRow({ cantSplit: true, children: cells.flatMap((text, i) => {
          // Column 0 is the marks. A row inside a merged block draws no cell
          // there at all — the one above it reaches down over this row.
          const span = i === 0 && o.marksSpan ? o.marksSpan[r] : undefined;
          if (span === 0) return [];
          return [cell(text, i, { right: columns[i].num, rowSpan: span > 1 ? span : undefined })];
        }) })),
        ...totals.map((row) => {
          let at = 0;
          return new TableRow({
            cantSplit: true,
            children: row.map((c) => {
              const made = cell(c.text, at, { span: c.span, right: !c.bare && !c.left, bold: c.strong });
              at += c.span || 1;
              return made;
            }),
          });
        }),
      ],
    });
  };

  const signature = (m, o = {}) => [
    para([run("For "), run(m.signFor, { bold: true })], { right: true, before: o.before || 0, keepNext: true }),
    para(run(m.signatory, { muted: true }), { right: true, before: px(44) }),
  ];

  // Several pages in one file: a section each, which is what makes Word start
  // a new page — the invoice's three documents (decisions/047).
  // line: how far apart the lines are set, in twentieths of a point. The
  // export documents are set tighter (264, the printed page's own 12px/1.5)
  // so a page of them still fits on one sheet (decisions/049).
  const documentPages = (m, pages, o = {}) => new Document({
    creator: wordText(m.companyName), title: wordText(`${m.title} ${m.docNo}`),
    styles: { default: { document: { run: { font: "Roboto", size: BODY, color: INK }, paragraph: { spacing: { line: o.line || 312 } } } } },
    sections: pages.map((children) => ({
      properties: { page: {
        size: { width: PAGE.width, height: PAGE.height },
        margin: { top: PAGE.margin, right: PAGE.margin, bottom: PAGE.margin, left: PAGE.margin },
      } },
      children,
    })),
  });
  const document = (m, children) => documentPages(m, [children]);

  const rule = (o = {}) => spacer({ before: o.before === undefined ? px(8) : o.before, after: px(14), border: { bottom: { style: BorderStyle.SINGLE, size: 12, color: INK, space: 1 } } });

  return { run, para, spacer, heading, filled, sideBySide, boxes, rule, priceTable, signature, document, documentPages };
}

export function buildQuotationDocx(docx, m) {
  const { run, para, spacer, heading, filled, sideBySide, rule, priceTable, signature, document } = kit(docx);
  const last = m.columns.length - 1;
  return document(m, [
    // The same house style as the proforma (decisions/041).
    sideBySide(
      [
        para(run(m.companyName, { bold: true, size: NAME })),
        ...(m.companyAddress ? [para(run(m.companyAddress, { muted: true }), { before: px(2) })] : []),
        ...(m.companyIds ? [para(run(m.companyIds, { muted: true }), { before: px(2) })] : []),
      ],
      [
        para(run(m.title, { size: TITLE + 3 }), { right: true }),
        ...m.details.map(([name, value], i) => para([run(`${name}  `, { muted: true }), run(value, { bold: i === 0 })], { right: true, before: i === 0 ? px(6) : 0 })),
      ],
      LETTERHEAD, 0, { fill: ACCENT_FILL },
    ),
    rule({ before: 0 }),
    sideBySide(
      [
        heading(m.toLabel),
        para(run(m.buyerName, { bold: true })),
        ...filled([m.buyerAddress, m.country]).map((t) => para(run(t, { muted: true }))),
      ],
      [heading(m.termsLabel), ...m.terms.map((t) => para(run(t)))],
      HALF, px(20),
    ),
    // Two tables with nothing between them would be joined into one by Word.
    spacer({ before: px(11), after: px(11) }),
    priceTable(m.columns, m.lines, m.totals.map((t) => [{ text: t.label, span: last, strong: t.strong }, { text: t.value, strong: t.strong }]),
      { caps: false, fill: ACCENT_FILL, headRule: ACCENT_RULE }),
    para(run(m.words, { italics: true }), { before: px(8) }),
    ...(m.conditions.length ? [
      heading(m.conditionsLabel, { before: px(22), keepNext: true }),
      ...m.conditions.map((t, i) => para(run(t), { before: i === 0 ? 0 : px(2) })),
    ] : []),
    ...signature(m, { before: px(44) }),
  ]);
}

export function buildProformaDocx(docx, m) {
  const { run, para, spacer, heading, filled, sideBySide, boxes, rule, priceTable, signature, document } = kit(docx);
  return document(m, [
    sideBySide(
      [
        para(run(m.companyName, { bold: true, size: NAME })),
        ...(m.companyAddress ? [para(run(m.companyAddress, { muted: true }), { before: px(2) })] : []),
        ...(m.companyIds ? [para(run(m.companyIds, { muted: true }), { before: px(2) })] : []),
      ],
      [
        para(run(m.title, { size: TITLE + 3 }), { right: true }),
        ...m.details.map(([name, value], i) => para([run(`${name}  `, { muted: true }), run(value, { bold: i === 0 })], { right: true, before: i === 0 ? px(6) : 0 })),
      ],
      LETTERHEAD, 0, { fill: ACCENT_FILL },
    ),
    rule({ before: 0 }),
    // Buyer and consignee: two open columns, no box lines (decisions/039).
    sideBySide(
      ...m.parties.map((p) => [
        heading(p.label),
        para(run(p.name, { bold: true })),
        // db/044: the address, then the telephone, e-mail and tax number on
        // one line under it — the same line the printed page and the
        // workbook carry, so a buyer reads the same thing in every copy.
        ...filled([p.address, ...(p.contact || [])]).map((t) => para(run(t, { muted: true }))),
      ]),
      HALF, px(20),
    ),
    // Shipment details: its own section — the ports, then the terms.
    heading(m.shipment.label, { before: px(22), keepNext: true }),
    ...(m.shipment.columns.length > 1
      ? [sideBySide(...m.shipment.columns.map((col) => col.map(([name, value]) => para([run(`${name}: `, { muted: true }), run(value)]))), HALF, px(20))]
      : m.shipment.columns[0].map(([name, value]) => para([run(`${name}: `, { muted: true }), run(value)]))),
    // Two tables with nothing between them would be joined into one by Word.
    spacer({ before: px(11), after: px(11) }),
    priceTable(m.columns, m.lines, m.totals, { caps: false, fill: ACCENT_FILL, headRule: ACCENT_RULE, marksSpan: m.marksSpan }),
    para(run(m.words, { italics: true }), { before: px(8) }),
    ...(m.conditions ? [
      heading(m.conditions.label, { before: px(22), keepNext: true }),
      ...m.conditions.lines.map((t, i) => para(run(t), { before: i === 0 ? 0 : px(2) })),
    ] : []),
    ...(m.additional ? [para(run(m.additional, { muted: true }), { before: px(10) })] : []),
    spacer({ before: px(11), after: px(11) }),
    // The bank details boxed on the left, the signature on the right, their feet level — as printed.
    boxes([
      [heading(m.bank.title), ...m.bank.rows.map(([name, value]) => para([run(`${name} `, { muted: true }), run(value)]))],
      signature(m),
    ], [Math.round(CONTENT * 0.6), CONTENT - Math.round(CONTENT * 0.6)], { boxed: [true, false], bottom: true }),
  ]);
}

/* The invoice: the tax invoice, the commercial invoice and the packing list,
   a page each, in the house style the quotation and the proforma are set in
   (decisions/047). Every page is drawn from shipmentWordModel.             */
export function buildShipmentDocx(docx, m) {
  const { run, para, spacer, heading, filled, sideBySide, boxes, rule, priceTable, signature, documentPages } = kit(docx);
  // A block of details: its heading, then its lines — a party's name in bold,
  // the shipment's lines plain, as the printed page sets them.
  const block = (b, i) => [
    heading(b.label, i === 0 ? {} : { before: px(14) }),
    ...filled(b.lines).map((line, j) => para(run(line, { bold: Boolean(b.nameFirst) && j === 0, muted: Boolean(b.nameFirst) && j > 0 }))),
  ];
  const page = (p) => [
    sideBySide(
      [
        para(run(p.exporterLabel, { muted: true, bold: true, size: SMALL })),
        para(run(m.companyName, { bold: true, size: NAME }), { before: px(2) }),
        ...(m.companyAddress ? [para(run(m.companyAddress, { muted: true }), { before: px(2) })] : []),
        ...(m.companyIds ? [para(run(m.companyIds, { muted: true }), { before: px(2) })] : []),
        // db/043: a licence, a registration — the desk own lines under the address.
        ...(m.companyNotes || []).map((n) => para(run(n, { muted: true }), { before: px(2) })),
      ],
      [
        para(run(p.title, { size: TITLE + 3 }), { right: true }),
        ...(p.subtitle ? [para(run(p.subtitle, { muted: true }), { right: true, before: px(2) })] : []),
        ...p.details.map(([name, value], i) => para([run(`${name}  `, { muted: true }), run(value || "—", { bold: i === 0 })], { right: true, before: i === 0 ? px(6) : 0 })),
      ],
      LETTERHEAD, 0, { fill: ACCENT_FILL },
    ),
    rule({ before: 0 }),
    // Who it is for on the left, the shipment itself on the right.
    sideBySide(
      p.left.flatMap(block),
      p.right.flatMap(block),
      HALF, px(20),
    ),
    // Two tables with nothing between them would be joined into one by Word.
    spacer({ before: px(11), after: px(11) }),
    // Nine columns on A4: the headings are measured by a narrower letter so the
    // description still has room.
    priceTable(p.columns, p.lines, p.totals, { caps: false, fill: ACCENT_FILL, headRule: ACCENT_RULE, charWidth: 5.2 }),
    ...p.notes.map((note, i) => para(run(note, { bold: true }), { before: i === 0 ? px(8) : px(2) })),
    ...(p.words ? [para(run(p.words, { italics: true }), { before: px(8) })] : []),
    ...p.declaration.map((line, i) => para(run(line, { muted: true }), { before: i === 0 ? px(10) : px(2) })),
    ...(p.bank
      // The bank details boxed on the left, the signature on the right, feet level.
      ? [spacer({ before: px(11), after: px(11) }),
        boxes([
          [heading(p.bank.title), ...p.bank.rows.map(([name, value]) => para([run(`${name} `, { muted: true }), run(value)]))],
          signature(m),
        ], LETTERHEAD, { boxed: [true, false], bottom: true })]
      : signature(m, { before: px(44) })),
  ];
  return documentPages(m, m.pages.map(page), { line: 264 });
}

export const quotationWordName = (q) => `${quotationFileName(q)}.docx`;
export const proformaWordName = (pi) => `Proforma-${fileSafe(pi.docNo)}.docx`;
export const shipmentWordName = (s) => `Invoice-${fileSafe(s.docNo)}.docx`;

// The library is large and only a Word download needs it, so it is loaded then.
async function saveWord(name, build) {
  const docx = await import("docx");
  const blob = await docx.Packer.toBlob(build(docx));
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export const downloadQuotationWord = (q, company) =>
  saveWord(quotationWordName(q), (docx) => buildQuotationDocx(docx, quotationModel(q, company)));
export const downloadProformaWord = (pi, company) =>
  saveWord(proformaWordName(pi), (docx) => buildProformaDocx(docx, proformaModel(pi, company)));
export const downloadShipmentWord = (s, pi, company) =>
  saveWord(shipmentWordName(s), (docx) => buildShipmentDocx(docx, shipmentWordModel(s, pi, company)));
