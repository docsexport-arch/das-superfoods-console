// A buyer's documents take the shape that buyer needs (db/040, decisions/069).
//
// Class prevented: a buyer-by-buyer change written into the document builder
// as a name; a hidden column leaving the rows one cell out of step with the
// headings, or a totals row spanning the wrong width; a format set for one
// buyer reaching another; an invoice already raised changing shape when the
// party master is edited later; a half-typed line reaching a document.
//
// Every buyer, figure and bank value in this file is made up.
import React from "react";
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { renderToString } from "react-dom/server";
import { AppCtx, ShipmentDocuments, ShipmentForm, PartyForm, PartiesPage, ShapeSummary } from "../src/app.jsx";
import { emptyStore, shipmentFromRow } from "../src/lib/db.js";
import { shipmentCompany, shipmentDocModel, shipmentSheets, shipmentLines, shipmentHeader } from "../src/lib/shipment-docs.js";
import { docFormat, docFills, asked, extraPair, extraPreview, DOC_BLOCKS, DOC_PLACES, FILL_IN } from "../src/lib/doc-format.js";
import { SHIPMENT_KEYS, PARTY_KEYS, DOC_FORMAT_KEYS } from "../src/lib/payloads.js";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const sql = readFileSync(join(ROOT, "db", "040_document_format.sql"), "utf8").replace(/\r\n/g, "\n");
const sql41 = readFileSync(join(ROOT, "db", "041_named_document_shapes.sql"), "utf8").replace(/\r\n/g, "\n");
// db/043 widened the lists the validator keeps; it is the live one now.
const sql43 = readFileSync(join(ROOT, "db", "043_more_blocks_and_places.sql"), "utf8").replace(/\r\n/g, "\n");

const line = { id: "l1", name: "Sample Butter 340g", hsn: "20081100", boxQty: 240, rate: 17.77, mrp: 0,
  netWt: 1.36, grossWt: 1.52, packsPerBox: 4, weightPerPackG: 340, packWeightUnit: "g",
  batchNo: "B-2291", mfgDate: "2026-10-01", expDate: "2027-09-30", inrRate: 1479.35, inrAmount: 355044 };
const pi = {
  id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa", docNo: "PI/25-26/014", date: "2026-10-03", type: "international",
  currency: "USD", partyId: "pppppppp-pppp-4ppp-8ppp-pppppppppppp",
  buyerName: "Pareli Trading House", buyerAddress: "Kathmandu, Nepal", consigneeName: "Pareli Trading House",
  consigneeAddress: "Kathmandu, Nepal", consigneeOptions: [], portOfLoading: "Raxaul", destinationPort: "Birgunj",
  shipmentTerm: "CIF", paymentTerm: "Against documentary credit", items: [line],
};
// The four lines a Nepal shipment under a letter of credit carries, exactly as
// the desk asked for them: three to fill in by hand, one already written.
const NEPAL = {
  hide: ["marks", "batch", "receipt"],
  extra: [
    { label: "Documentary Credit No.", value: "", place: "details" },
    { label: "Date", value: "", place: "details" },
    { label: "", value: "STANDARD CHARTERED BANK NEPAL LIMITED", place: "details" },
    { label: "Consignment Note", value: "", place: "foot" },
  ],
};
const row = (over = {}) => ({
  id: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb", doc_no: "DS-INV-2026-0007", tax_doc_no: "DS-INV-2026-0007",
  commercial_doc_no: "DS-INV-2026-0007", doc_date: "2026-10-06", proforma_id: pi.id, proforma_no: pi.docNo,
  proforma_date: "2026-10-03", buyer_name: pi.buyerName, buyer_address: pi.buyerAddress,
  exchange_rate: 83.25, container_no: "MSKU7654321", vehicle_no: "GJ01AB1234", customs_seal: "CS-1", line_seal: "LS-2",
  port_of_loading: "Raxaul", incoterm: "CIF", gst_percent: 5, round_off: 0, freight: 120, other_adjustment: 0,
  other_reason: "", pre_carriage: "Road", port_of_receipt: "Rajkot",
  tax_invoice: { consignee: "TO THE ORDER", currency: "INR", total: 365034, gst: 18251.7, grandTotal: 383285.7 },
  commercial_invoice: { consignee: "Pareli Trading House", currency: "USD", total: 4384.8 },
  packing_list: { totalBoxes: 240, totalPacks: 960, netWeight: 326.4, grossWeight: 364.8 },
  company_snapshot: { name: "Example Foods Pvt. Ltd.", address: "1 Sample Road, Testville",
    accountName: "EXAMPLE FOODS PRIVATE LIMITED", bankName: "Sample Bank", accountNo: "0012345", swift: "SAMPINBB" },
  items: [line], updated_at: "2026-10-06T09:30:00+00:00", ...over,
});
const plain = shipmentFromRow(row());
const nepal = shipmentFromRow(row({ doc_format: NEPAL }));
const company = shipmentCompany(plain.company, {});
const admin = { id: "u1", name: "Sai Admin", email: "sai@example.com", role: "admin", active: true, sections: [] };
const draw = (node, extra = {}) => renderToString(
  <AppCtx.Provider value={{
    store: { ...emptyStore(), pis: [pi], finalInvoices: [plain], users: [admin], ...extra },
    user: admin, loading: false, refresh: async () => {}, isAdmin: true, can: () => true,
  }}>{node}</AppCtx.Provider>).replace(/<!-- -->/g, "");

describe("the format itself", () => {
  it("keeps only blocks and places the console knows, and drops an empty line", () => {
    expect(docFormat({ hide: ["batch", "invented"], extra: [
      { label: " Date ", place: "details" },
      { label: "", value: "", place: "foot" },
      { label: "Nowhere", place: "margin" },
    ] })).toEqual({ hide: ["batch"], extra: [{ label: "Date", value: "", place: "details" }] });
  });

  it("is the plain documents when there is nothing there at all", () => {
    for (const nothing of [undefined, null, {}, "", { hide: "batch" }]) {
      expect(docFormat(nothing)).toEqual({ hide: [], extra: [] });
    }
  });

  it("carries at most ten lines, in both the console and the database", () => {
    const eleven = Array.from({ length: 11 }, (_, i) => ({ label: `Line ${i}`, place: "foot" }));
    expect(docFormat({ extra: eleven }).extra).toHaveLength(10);
    expect(sql).toMatch(/jsonb_array_length\(v_extra\) > 10/);
    expect(sql).toMatch(/at most ten extra lines/);
  });

  it("names the same blocks and places the database accepts", () => {
    // The browser and the database must agree to the letter: a block the
    // panel offers but the validator drops would look saved and do nothing.
    for (const b of DOC_BLOCKS) expect(sql43, b.id).toContain(`'${b.id}'`);
    for (const p of DOC_PLACES) expect(sql43, p.id).toContain(`'${p.id}'`);
    // …and nothing the other way round: a name only the database knows would
    // be a switch nobody can reach.
    const listed = (after) => {
      const at = sql43.indexOf(after);
      return (sql43.slice(at, sql43.indexOf(")", at + after.length)).match(/'(\w+)'/g) || [])
        .map((q) => q.slice(1, -1));
    };
    expect(listed("where e in (").sort()).toEqual(DOC_BLOCKS.map((b) => b.id).sort());
    expect(listed("in ('head'").sort()).toEqual(DOC_PLACES.map((pl) => pl.id).sort());
    // The three that shipped first are still accepted, so nothing on file
    // quietly stops being honoured.
    for (const id of ["marks", "batch", "receipt", "details", "shipment", "foot"]) {
      expect(sql43, id).toContain(`'${id}'`);
    }
  });
});

describe("a shipment with no format of its own", () => {
  it("draws exactly what it drew before db/040", () => {
    const m = shipmentDocModel(plain, pi, company);
    expect(m.pages[0].columns.map((c) => c.label)).toEqual([
      "Marks & Nos. / Container No.", "Batch No. / MFG / Best before", "HSN Code", "Description of Goods",
      "Packing", "Qty (Box)", "Rate (USD) / Per Carton", "Amount (USD)"]);
    expect(m.pages[0].totals[0][0]).toMatchObject({ span: 5 });
    expect(m.pages[0].totals[1][0]).toMatchObject({ span: 7 });
    expect(shipmentLines(plain, pi)[0]).toBe("Pre-carriage by: Road");
  });
});

describe("the Pareli invoice: three blocks off, four lines of its own", () => {
  const m = shipmentDocModel(nepal, pi, company);

  it("leaves the marks and the batch columns off every page, headings and cells together", () => {
    for (const page of m.pages) {
      expect(page.columns.map((c) => c.label), page.title).not.toContain("Marks & Nos. / Container No.");
      expect(page.columns.map((c) => c.label), page.title).not.toContain("Batch No. / MFG / Best before");
      // the rows still have one cell per heading — the whole point of the pairing
      for (const cells of page.lines) expect(cells, page.title).toHaveLength(page.columns.length);
    }
  });

  it("narrows the totals rows by the two columns that went", () => {
    expect(m.pages[0].totals[0][0]).toMatchObject({ span: 3 });
    expect(m.pages[0].totals[1][0]).toMatchObject({ span: 5 });
    expect(m.pages[2].totals[0][0]).toMatchObject({ span: 3 });
    // a totals row still reaches the last column
    for (const page of m.pages) {
      for (const r of page.totals) {
        expect(r.reduce((n, c) => n + (c.span || 1), 0), page.title).toBe(page.columns.length);
      }
    }
  });

  it("says nothing about the container, the seals or the port of receipt", () => {
    const html = draw(<ShipmentDocuments s={nepal} pi={pi} company={company} />);
    for (const gone of ["MSKU7654321", "CS-1", "LS-2", "GJ01AB1234", "Port of receipt", "Pre-carriage", "B-2291", "Best before"]) {
      expect(html, gone).not.toContain(gone);
    }
    // what travel information remains is the part that matters to a buyer
    expect(html).toContain("Port of loading: Raxaul");
    expect(html).toContain("Terms of delivery: CIF");
  });

  it("prints the credit block with the numbers, a rule where nothing is typed", () => {
    const html = draw(<ShipmentDocuments s={nepal} pi={pi} company={company} />);
    expect(html).toContain("Documentary Credit No.");
    expect(html).toContain(FILL_IN);
    expect(html).toContain("STANDARD CHARTERED BANK NEPAL LIMITED");
    // a line with nothing typed in it carries a rule, not an em dash
    const details = m.pages[0].details;
    expect(details).toContainEqual(["Documentary Credit No.", FILL_IN]);
    expect(details).toContainEqual(["Date", FILL_IN]);
    expect(details).toContainEqual(["", "STANDARD CHARTERED BANK NEPAL LIMITED"]);
    // the numbers that are always there come first
    expect(details[0][0]).toBe("Invoice No");
  });

  it("prints the consignment note under the table, on all three pages", () => {
    for (const page of m.pages) {
      expect(page.notes, page.title).toContain(`Consignment Note ${FILL_IN}`);
      // after the weights, not before them
      expect(page.notes.indexOf(`Consignment Note ${FILL_IN}`)).toBeGreaterThan(
        page.notes.findIndex((n) => n.startsWith("GROSS WEIGHT")));
    }
  });

  it("says the same in Excel, and reserves no column width for what is gone", () => {
    const sheets = shipmentSheets(nepal, pi, company);
    const text = JSON.stringify(sheets.map((x) => x.rows));
    expect(text).toContain("Documentary Credit No.");
    expect(text).toContain("STANDARD CHARTERED BANK NEPAL LIMITED");
    expect(text).not.toContain("MSKU7654321");
    expect(text).not.toContain("B-2291");
    expect(sheets[0].widths).toHaveLength(sheets[0].rows.find((r) => r[0] === "HSN Code").length);
    expect(sheets[2].widths).toHaveLength(7);
  });
});

describe("a shape is made once and picked by name (db/041)", () => {
  const SHAPE = { id: "ffffffff-ffff-4fff-8fff-ffffffffffff", name: "Nepal L/C set", format: NEPAL };
  const party = { id: pi.partyId, type: "international", buyerName: pi.buyerName, buyerAddress: pi.buyerAddress,
    consigneeName: "", consigneeAddress: "", country: "Nepal", currency: "USD", shipmentTerm: "CIF",
    paymentTerm: "", conditions: "", portOfLoading: "Raxaul", destinationPort: "Birgunj",
    consigneeOptions: [], altBuyers: [], products: [], docFormatId: SHAPE.id };

  it("a party and an invoice name a shape; neither carries one of its own", () => {
    expect(PARTY_KEYS).toContain("docFormatId");
    expect(SHIPMENT_KEYS).toContain("docFormatId");
    expect(PARTY_KEYS).not.toContain("docFormat");
    expect(SHIPMENT_KEYS).not.toContain("docFormat");
    expect(DOC_FORMAT_KEYS).toEqual(["id", "name", "format", "remove"]);
  });

  it("two live shapes cannot share a name, however they are capitalised", () => {
    expect(sql41).toMatch(/unique index if not exists document_formats_name_live[\s\S]*lower\(name\)[\s\S]*where deleted_at is null/);
    expect(sql41).toMatch(/There is already a document shape called that/);
  });

  it("the browser may read the shapes but never write one", () => {
    expect(sql41).toMatch(/create policy document_formats_read on public\.document_formats for select/);
    expect(sql41).toMatch(/document_formats must only be written through save_doc_format/);
    expect(sql41).toMatch(/grant execute on function public\.save_doc_format\(jsonb\) to authenticated/);
    // and only someone who may touch the party master
    expect(sql41).toMatch(/if not public\.has_access\('parties'\) then/);
  });

  it("an invoice copies the shape rather than pointing at it, so a reprint cannot change", () => {
    expect(sql41).toMatch(/v_shape_id, v_shape, v_shape_nm,/);
    expect(sql41).toMatch(/doc_format {6}= case when p \? 'docFormatId' then v_shape else doc_format end,/);
    // the copy is what the documents read — not the shape, and never the party
    const docs = readFileSync(join(ROOT, "src", "lib", "shipment-docs.js"), "utf8");
    expect(docs).toContain("docFormat(s && s.docFormat)");
    expect(docs).not.toContain("docShapes");
  });

  it("putting a shape away leaves every party and every invoice standing", () => {
    expect(sql41).toMatch(/set deleted_at = now\(\)/);
    // the lookup ignores a shape put away, so a party that pointed at one
    // falls back to '{}' — the usual documents
    expect(sql41).toMatch(/where f\.id = v_shape_id and f\.deleted_at is null/);
    expect(sql41).toMatch(/v_shape := coalesce\(v_shape, '\{\}'::jsonb\);/);
  });

  it("the party form picks a shape by name and does not offer to type one", () => {
    const html = draw(<PartyForm tab="international" initial={party} onSave={() => {}} onCancel={() => {}} />,
      { parties: [party], docShapes: [SHAPE] });
    expect(html).toContain("Document shape");
    expect(html).toContain("Nepal L/C set");
    expect(html).toContain("The usual documents");
    // what the shape does is said beside it, so nobody opens it to remember
    expect(html).toContain("Leaves off:");
    expect(html).toContain("Documentary Credit No.");
    // the shape itself is made elsewhere
    expect(html).not.toContain("What these documents show");
    expect(html).not.toContain("Blocks to leave off");
  });

  /* 2026-12-19, the owner: the shape is chosen on the BUYER, and that is the
     whole point of having chosen it. The invoice does not ask again — it
     simply comes out in the buyer's shape. So the picker is on the party
     screen and nowhere else. */
  it("an invoice is drawn in the buyer's shape without ever asking", () => {
    const html = draw(<ShipmentForm pi={pi} onSave={() => {}} onCancel={() => {}} />,
      { parties: [party], docShapes: [SHAPE] });
    // Nothing to choose, and nothing to read about choosing.
    expect(html).not.toContain("Document shape");
    expect(html).not.toContain("Drawn in");
    expect(html).not.toContain("Nepal L/C set</option>");
    // The shape is in force all the same: it names itself over the boxes it
    // asks for, and the box it asks for is on the form.
    expect(html).toMatch(/Nepal L\/C set(&quot;|")\s*asks for/);
    expect(html).toContain("Documentary Credit No.");
  });

  it("a buyer with no shape gets the usual documents, and is not asked either", () => {
    const bare = { ...party, docFormatId: "" };
    const html = draw(<ShipmentForm pi={pi} onSave={() => {}} onCancel={() => {}} />,
      { parties: [bare], docShapes: [SHAPE] });
    expect(html).not.toContain("Document shape");
    expect(html).not.toContain("The usual documents");
    // No shape, so nothing extra is asked for.
    expect(html).not.toContain("Documentary Credit No.");
    // The picker still lives on the party screen, where the shape is chosen.
    const empty = draw(<PartyForm tab="international" onSave={() => {}} onCancel={() => {}} />, { docShapes: [] });
    expect(empty).toContain("Document shape");
    expect(empty).toContain("No shapes have been made yet");
  });

  it("an invoice already raised keeps the shape it was drawn in", () => {
    // The buyer has since moved to another shape. Paper already sent must
    // not change under the desk, so the frozen one wins on an edit.
    const moved = { ...party, docFormatId: "" };
    const editing = {
      id: "s1", docNo: "SF-1", date: "2026-11-20", exchangeRate: 83.25,
      containerNo: "", vehicleNo: "", customSeal: "", lineSeal: "", portOfLoading: "Raxaul",
      preCarriage: "Road", portOfReceipt: "", incoterm: "CIF", gstPercent: 5, freight: 0,
      otherAdj: 0, otherReason: "", freightInRate: false,
      taxInvoice: { consignee: "" }, commercialInvoice: { currency: "USD", consignee: "" },
      items: pi.items, paymentTerm: "", proformas: [], containers: [],
      docFormatId: SHAPE.id, docFormat: NEPAL, docFills: {},
    };
    const html = draw(<ShipmentForm pi={pi} editing={editing} onSave={() => {}} onCancel={() => {}} />,
      { parties: [moved], docShapes: [SHAPE] });
    expect(html).toMatch(/Nepal L\/C set(&quot;|")\s*asks for/);
    expect(html).not.toContain("Document shape");
  });

  it("the shapes are made, changed and put away in one list on the party screen", () => {
    const html = draw(<PartiesPage initialView="list" />, { parties: [party], docShapes: [SHAPE] });
    expect(html).toContain("Document shapes");
    expect(html).toContain("Nepal L/C set");
    expect(html).toContain("New shape");
    expect(html).toContain("Change");
    expect(html).toContain("Put away");
    // and the warning that matters: changing one does not reach paper already sent
    expect(html).toContain("paper already sent keeps the shape it went out in");
  });

  it("says in one line what a shape does, without opening it", () => {
    const plainSummary = renderToString(<ShapeSummary format={{}} />);
    expect(plainSummary).toContain("Everything the documents normally show");
    const busy = renderToString(<ShapeSummary format={NEPAL} />);
    expect(busy).toContain("Marks &amp; Nos. / Container No.");
    expect(busy).toContain("Documentary Credit No.");
    expect(busy).toContain("STANDARD CHARTERED BANK NEPAL LIMITED");
  });
});

describe("the document builder names no buyer", () => {
  it("decides by format, never by who the invoice is for", () => {
    const docs = readFileSync(join(ROOT, "src", "lib", "shipment-docs.js"), "utf8");
    expect(docs).not.toMatch(/pareli/i);
    expect(docs).not.toMatch(/nepal/i);
    // Every switch is read through the one helper — never by sniffing at a
    // buyer, a port or a currency. Some blocks are read twice (a column needs
    // its heading and its cell), so what matters is not the count but that
    // every id the panel offers is actually read.
    expect((docs.match(/hides\(fmt, /g) || []).length).toBeGreaterThanOrEqual(DOC_BLOCKS.length);
    for (const b of DOC_BLOCKS) {
      expect(docs, `${b.id} is offered but never read`).toContain(`hides(fmt, "${b.id}")`);
    }
    // …and every place a line can go is drawn from the same one list.
    for (const pl of DOC_PLACES) {
      expect(docs, `${pl.id} is offered but never drawn`).toContain(`extrasAt(fmt, "${pl.id}")`);
    }
    expect(docs.match(/docFormat\(/g)).toHaveLength(4);
  });
});

/* ───────────────────────────────────────────────────────────────────────────
   db/042 — a shape asks; the shipment answers.

   The owner, having made a shape and used it:

     "date, credit documentery number, vehicle number chnage with every
      shipment. and didnot showing this option to fill manual entry while
      making invoice. … after selecting this details no need to add in
      invoice still showing"

   Two separate complaints, and both are fair:

     * a line with a heading and nothing under it was a rule to fill in by
       pen. It should be a question the invoice asks;
     * the invoice FORM went on asking for a container and seals that the
       chosen shape leaves off the documents entirely.
   ───────────────────────────────────────────────────────────────────────── */
describe("a shape asks and the shipment answers (db/042)", () => {
  const src = (f) => readFileSync(join(ROOT, f), "utf8");

  it("asks only for the lines that have a heading and no words of their own", () => {
    const fmt = docFormat({
      extra: [
        { label: "Documentary Credit No.", value: "", place: "shipment" },
        { label: "Date", value: "", place: "shipment" },
        { label: "", value: "STANDARD CHARTERED BANK NEPAL LIMITED", place: "shipment" },
        { label: "Issued under", value: "UCP 600", place: "foot" },
      ],
    });
    // Two questions. The bank's name and the UCP reference say the same thing
    // on every shipment, so there is nothing to ask about them.
    expect(asked(fmt).map((e) => e.label)).toEqual(["Documentary Credit No.", "Date"]);
  });

  it("prints the answer where the rule used to be, and the rule when unanswered", () => {
    const line = { label: "Documentary Credit No.", value: "", place: "shipment" };
    expect(extraPair(line, { "Documentary Credit No.": "LC-99812/26" }))
      .toEqual(["Documentary Credit No.", "LC-99812/26"]);
    // Nothing typed on this shipment: the document still prints a rule, which
    // is exactly what db/040 did, so nothing on file reads differently.
    expect(extraPair(line, {})).toEqual(["Documentary Credit No.", FILL_IN]);
    // A line that carries its own words is never overridden by an answer
    // typed against some other heading.
    expect(extraPair({ label: "Issued under", value: "UCP 600" }, { Date: "x" }))
      .toEqual(["Issued under", "UCP 600"]);
  });

  it("keeps the answers clean: trimmed, capped, and never more than ten", () => {
    expect(docFills({ "  Date  ": "  12/12/2026 " })).toEqual({ Date: "12/12/2026" });
    expect(docFills({ Date: "   " })).toEqual({});          // blank is no answer
    expect(docFills(null)).toEqual({});
    expect(docFills("Date")).toEqual({});                   // not an object
    expect(docFills({ Date: "x".repeat(99) }).Date).toHaveLength(60);
    const many = {}; for (let i = 0; i < 14; i += 1) many[`q${i}`] = "a";
    expect(Object.keys(docFills(many))).toHaveLength(10);
  });

  it("puts this shipment's answers on all three documents", () => {
    const s = {
      ...nepal,
      docFills: { "Documentary Credit No.": "LC-99812/26", Date: "12/12/2026",
                  "Consignment Note": "CN-4471" },
    };
    const flat = JSON.stringify(shipmentDocModel(s, pi, company).pages);
    expect(flat).toContain("LC-99812/26");
    expect(flat).toContain("CN-4471");
    // The answered lines no longer print a rule; an unanswered one still does.
    // These four sit with the numbers, so they come through the header block.
    const header = (sh) => JSON.stringify(shipmentHeader(sh, pi));
    expect(header(s)).toContain("LC-99812/26");
    expect(header({ ...s, docFills: {} })).toContain(FILL_IN);
    expect(header({ ...s, docFills: {} })).not.toContain("LC-99812/26");
  });

  it("carries the answers from the shipment row and up to the database", () => {
    expect(src("src/lib/db.js")).toContain("docFills: r.doc_fills || {}");
    expect(SHIPMENT_KEYS).toContain("docFills");
    // The one-payload rule: the console never writes a table directly.
    expect(src("db/042_document_line_fills.sql"))
      .toContain("doc_fills = case when p ? 'docFills'");
    // A save that says nothing about them leaves what is on file alone, so an
    // older console cannot wipe a shipment's answers.
    expect(src("db/042_document_line_fills.sql")).toContain("else doc_fills end");
  });

  it("stops the invoice form asking for what the shape leaves off", () => {
    const app = src("src/app.jsx");
    // The container and the seals go with the Marks column…
    expect(app).toContain(`{!hides(shapeFmt, "marks") && (`);
    // …and the pre-carriage block goes with the port of receipt.
    expect(app).toContain(`{!hides(shapeFmt, "receipt") && (`);
    // The heading loses the word "Marks" when there are no marks to give.
    expect(app).toContain(`{hides(shapeFmt, "marks") ? "Numbers" : "Marks & numbers"}`);
  });

  it("asks for the shape's lines on the invoice form, under the picker", () => {
    const app = src("src/app.jsx");
    expect(app).toContain("const askedFor = asked(shapeFmt);");
    expect(app).toContain("{askedFor.length > 0 && (");
    expect(app).toContain(`placeholder="leave empty for a blank line"`);
    expect(app).toContain("docFills: docFills(fills),");
    // An invoice whose shape has since been put away keeps its own boxes,
    // rather than losing them because the list no longer holds the shape.
    expect(app).toContain("(shapeId ? saved.docFormat : null)");
  });

  it("shows, in the shape editor, how each line will print", () => {
    const app = src("src/app.jsx");
    expect(app).toContain("{extraPreview(e)}");
    expect(app).toContain("every invoice will ask you for it");
    // The two boxes now say which is which, so the bank's name cannot be
    // typed into the heading by mistake and come out with a rule after it.
    expect(app).toContain("— heading`}");
    expect(app).toContain(`<Field label="What follows it"`);
    expect(extraPreview({ label: "", value: "STANDARD CHARTERED BANK NEPAL LIMITED" }))
      .toBe("STANDARD CHARTERED BANK NEPAL LIMITED");
    expect(extraPreview({ label: "Documentary Credit No.", value: "" }))
      .toBe(`Documentary Credit No. ${FILL_IN}`);
  });
});

/* ───────────────────────────────────────────────────────────────────────────
   db/043 — every block can go, and a line can go anywhere.

   The owner, looking at the three switches db/040 shipped:

     "there is the limited option of blocks leave off selection. not sure
      which details need to remove from the invoice … we can select any of
      invoice block like for example : marks and number, batch details,
      weight etc.."

     "also in 'where it goes' in that have option of all like heading, in
      shipment, In table, below table and all as per invoice section."

   A list of switches I happened to think of is a list the desk has to come
   back and ask about. These tests are the guard that keeps the lists honest:
   every switch offered must visibly change the documents, and every place
   offered must visibly put a line on them. A name that does nothing is worse
   than a name that is missing — it looks saved and is not.
   ───────────────────────────────────────────────────────────────────────── */
describe("every block offered can actually go (db/043)", () => {
  const drawn = (hide = [], extra = []) =>
    shipmentDocModel(shipmentFromRow(row({ doc_format: { hide, extra } })), pi, company);
  const whole = (m) => JSON.stringify(m.pages);
  const base = drawn();

  it("offers nothing that leaves the documents unchanged", () => {
    for (const b of DOC_BLOCKS) {
      expect(whole(drawn([b.id])), `"${b.title}" changes nothing`).not.toBe(whole(base));
    }
  });

  it("takes each column out of the heading and the cells together", () => {
    const heads = (m) => m.pages[0].columns.map((c) => c.label);
    expect(heads(drawn(["hsn"]))).not.toContain("HSN Code");
    expect(heads(drawn(["packing"]))).not.toContain("Packing");
    // Whatever survives, a row still has one cell per heading on every page.
    for (const hide of [["hsn"], ["packing"], ["marks", "batch", "hsn", "packing"]]) {
      for (const page of drawn(hide).pages) {
        for (const cells of page.lines) expect(cells, page.title).toHaveLength(page.columns.length);
        for (const t of page.totals) {
          expect(t.reduce((n, c) => n + (c.span || 1), 0), page.title).toBe(page.columns.length);
        }
      }
    }
  });

  it("drops a column's width with the column, so the rest are not shifted", () => {
    const sheets = (hide) => shipmentSheets(shipmentFromRow(row({ doc_format: { hide } })), pi, company);
    for (const hide of [[], ["hsn"], ["packing"], ["marks", "batch", "hsn", "packing"]]) {
      const made = sheets(hide);
      for (let i = 0; i < made.length; i += 1) {
        const cols = drawn(hide).pages[i].columns.length;
        expect(made[i].widths, `${made[i].name} with ${hide.join("+") || "nothing"} off`).toHaveLength(cols);
      }
    }
  });

  it("leaves the goods and the count alone whatever is switched off", () => {
    const all = DOC_BLOCKS.map((b) => b.id);
    for (const page of drawn(all).pages) {
      const heads = page.columns.map((c) => c.label);
      expect(heads, page.title).toContain("Description of Goods");
      expect(heads.some((h) => /Qty/.test(h)), page.title).toBe(true);
      for (const cells of page.lines) expect(cells, page.title).toHaveLength(page.columns.length);
    }
    // Everything off is still a page somebody could sign.
    const m = drawn(all);
    expect(m.signFor).toBeTruthy();
    expect(m.pages).toHaveLength(3);
  });

  it("takes the blocks off the page, not just out of the model", () => {
    const off = (id) => drawn([id]);
    expect(off("bank").pages[0].bank).toBeNull();
    expect(off("declaration").pages[0].declaration).toEqual([]);
    expect(off("words").pages[0].words).toBe("");
    expect(off("consignee").pages[0].left.map((b) => b.label)).toEqual(["Buyer"]);
    expect(off("weights").pages[0].notes.join(" ")).not.toMatch(/WEIGHT/);
    // …and the packing list keeps its carton count, which is not a weight.
    expect(off("weights").pages[2].notes.join(" ")).toMatch(/TOTAL CARTONS/);
    expect(off("payment").pages[0].right[0].lines.join(" ")).not.toMatch(/Payment terms/);
    expect(JSON.stringify(off("perbox").pages[0].lines)).not.toMatch(/Gr wt/);
    // The product is still named — only the weight line under it has gone.
    expect(JSON.stringify(off("perbox").pages[0].lines)).toContain("Sample Butter 340g");
  });

  it("draws a page with no bank block and no declaration without falling over", () => {
    const html = renderToString(
      <ShipmentDocuments s={shipmentFromRow(row({ doc_format: { hide: ["bank", "declaration", "words", "consignee"] } }))}
        pi={pi} company={company} />);
    expect(html).not.toContain("Bank details for transfer");
    expect(html).not.toContain("Consignee");
    expect(html).toContain("Authorised signatory");
  });
});

describe("every place offered actually puts a line on the page (db/043)", () => {
  const withLine = (place) => shipmentDocModel(
    shipmentFromRow(row({ doc_format: { extra: [{ label: "", value: `MARK-${place.toUpperCase()}`, place }] } })),
    pi, company);

  it("shows the line somewhere on every document, for every place", () => {
    for (const pl of DOC_PLACES) {
      const m = withLine(pl.id);
      const mark = `MARK-${pl.id.toUpperCase()}`;
      // "head" is on the model, not inside a page — it is the letterhead.
      const flat = JSON.stringify(m.pages) + JSON.stringify(m.companyNotes || []);
      expect(flat, `"${pl.title}" puts nothing on the page`).toContain(mark);
    }
  });

  it("keeps a row under the table inside the table, spanning it", () => {
    const m = withLine("table");
    for (const page of m.pages) {
      const mine = page.totals.filter((t) => t.some((c) => /MARK-TABLE/.test(String(c.text))));
      expect(mine, page.title).toHaveLength(1);
      // one cell, the whole width, and read as words rather than as a figure
      expect(mine[0], page.title).toHaveLength(1);
      expect(mine[0][0].span, page.title).toBe(page.columns.length);
      expect(mine[0][0].left, page.title).toBe(true);
    }
  });

  it("puts a line in a block that is switched off nowhere at all", () => {
    // Asking for a line in the consignee block of a shape that has no
    // consignee block is a contradiction; the line is simply not drawn.
    const m = shipmentDocModel(shipmentFromRow(row({
      doc_format: { hide: ["consignee", "bank"], extra: [
        { label: "", value: "MARK-CONSIGNEE", place: "consignee" },
        { label: "", value: "MARK-BANK", place: "bank" }] },
    })), pi, company);
    const flat = JSON.stringify(m.pages);
    expect(flat).not.toContain("MARK-CONSIGNEE");
    expect(flat).not.toContain("MARK-BANK");
  });

  it("carries every place through to the Excel sheets and the printed page", () => {
    const fmt = { extra: DOC_PLACES.slice(0, 9).map((pl) => ({ label: "", value: `X${pl.id}`, place: pl.id })) };
    const s = shipmentFromRow(row({ doc_format: fmt }));
    const sheetText = JSON.stringify(shipmentSheets(s, pi, company));
    const html = renderToString(<ShipmentDocuments s={s} pi={pi} company={company} />);
    for (const pl of DOC_PLACES) {
      expect(sheetText, `${pl.id} missing from the workbook`).toContain(`X${pl.id}`);
      expect(html, `${pl.id} missing from the printed page`).toContain(`X${pl.id}`);
    }
  });

  it("still refuses more than ten lines, however many places there are", () => {
    const eleven = Array.from({ length: 11 }, (_, i) => ({ label: `L${i}`, value: "", place: "foot" }));
    expect(docFormat({ extra: eleven }).extra).toHaveLength(10);
  });
});
