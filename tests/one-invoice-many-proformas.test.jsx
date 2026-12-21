// One invoice against more than one proforma, filling more than one container
// (db/050). A buyer orders twice, we raise two proformas, and at shipment time
// the buyer asks for a single invoice covering both.
//
// Class prevented: an invoice silently closing only the first proforma it
// covers, leaving the second open for ever; a document naming one proforma
// when the goods came from two; a packing list that does not say which
// container a line is in; a total gathered across two buyers or two
// currencies; a line pointing at a container that is not on the shipment; and
// — because one database serves both the live console and the working one — a
// browser running the older code saving a shipment that reads back wrong.
//
// Every buyer, figure and container number in this file is made up.
import React from "react";
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { renderToString } from "react-dom/server";
import { AppCtx, ShipmentForm, ExportDocument } from "../src/app.jsx";
import { emptyStore, shipmentFromRow } from "../src/lib/db.js";
import { marksLines, containersOf, shipmentHeader, shipmentDocModel, shipmentCompany } from "../src/lib/shipment-docs.js";
import { SHIPMENT_KEYS, CONTAINER_KEYS, RPC_CONTRACT } from "../src/lib/payloads.js";
import { splitLine, unsplitLine, splitAcross, boxesShort } from "../src/lib/shipment-lines.js";
import { EXPECTED_MIGRATION } from "../src/lib/migrations.js";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const sql = readFileSync(join(ROOT, "db", "050_one_invoice_many_proformas.sql"), "utf8").replace(/\r\n/g, "\n");
const appSource = readFileSync(join(ROOT, "src", "app.jsx"), "utf8").replace(/\r\n/g, "\n");

const line = (over = {}) => ({ id: "l1", name: "Peanut Butter Creamy 340g", hsn: "20081100", boxQty: 100,
  rate: 17.77, mrp: 0, netWt: 1.36, grossWt: 1.52, packsPerBox: 4, weightPerPackG: 340, packWeightUnit: "g", ...over });
const party = "pppppppp-pppp-4ppp-8ppp-pppppppppppp";
const piOne = {
  id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa", docNo: "SFPI2627EXP056", date: "2026-11-02",
  type: "international", currency: "USD", partyId: party,
  buyerName: "Monteagle Example Ltd.", buyerAddress: "Leeds", consigneeName: "Monteagle Example Ltd.",
  consigneeAddress: "Leeds", consigneeOptions: ["Monteagle Example Ltd."], portOfLoading: "Mundra",
  destinationPort: "Felixstowe", shipmentTerm: "FOB", paymentTerm: "30 days against documents",
  items: [line()], linkedFinalInvoiceId: null,
};
const piTwo = { ...piOne, id: "cccccccc-cccc-4ccc-8ccc-cccccccccccc", docNo: "SFPI2627EXP057",
  date: "2026-11-09", items: [line({ id: "l2", name: "Peanut Butter Crunchy 340g", boxQty: 80 })] };
// Same buyer, a different currency — it cannot join, or the total would mean nothing.
const piRupees = { ...piOne, id: "dddddddd-dddd-4ddd-8ddd-dddddddddddd", docNo: "SFPI2627EXP058", currency: "INR" };
// A different buyer entirely.
const piOther = { ...piOne, id: "eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee", docNo: "SFPI2627EXP059",
  partyId: "qqqqqqqq-qqqq-4qqq-8qqq-qqqqqqqqqqqq", buyerName: "Somebody Else FZE" };

const admin = { id: "u1", email: "desk@example.com", role: "admin" };
const draw = (node, pis) => renderToString(
  <AppCtx.Provider value={{
    store: { ...emptyStore(), pis, users: [admin] },
    user: admin, loading: false, refresh: async () => {}, isAdmin: true, can: () => true,
  }}>{node}</AppCtx.Provider>).replace(/<!-- -->/g, "");

describe("the database holds a list, not a single one (db/050)", () => {
  it("the file claims its own number, and the console expects it", () => {
    expect(sql).toContain("values (50, '050_one_invoice_many_proformas')");
    expect(EXPECTED_MIGRATION).toBeGreaterThanOrEqual(53);
  });

  it("adds both lists and keeps every column that was there before", () => {
    expect(sql).toMatch(/add column if not exists proformas\s+jsonb not null default '\[\]'::jsonb/);
    expect(sql).toMatch(/add column if not exists containers jsonb not null default '\[\]'::jsonb/);
    // Nothing is dropped: proforma_id and the four single container columns
    // stay, holding the first of each, so an older console still reads them.
    expect(sql).not.toMatch(/drop column/);
    expect(sql).toContain("container_no = coalesce(v_first_c ->> 'no', '')");
  });

  it("turns every invoice already raised into a list of one", () => {
    expect(sql).toMatch(/update public\.shipments\s+set proformas = jsonb_build_array/);
    expect(sql).toMatch(/where jsonb_array_length\(proformas\) = 0 and proforma_id is not null/);
    // A shipment with no container details at all is left with an empty list,
    // which is not the same as one blank container.
    expect(sql).toMatch(/where jsonb_array_length\(containers\) = 0\n\s+and coalesce\(container_no/);
  });

  it("a browser still sending only piId is read as a list of one", () => {
    expect(sql).toContain("else jsonb_build_array(coalesce(p ->> 'piId', '')) end) x");
    expect(sql).toContain("where public._uuid(x) is not null");
  });

  it("closes every proforma it covers, not just the first", () => {
    expect(sql).toContain("where id = any(v_pi_ids);");
    // Locked in id order, so two desks invoicing overlapping sets queue
    // behind one another instead of deadlocking.
    expect(sql).toMatch(/where id = any\(v_pi_ids\) and deleted_at is null order by id for update;/);
  });

  it("refuses a set that cannot make one invoice", () => {
    for (const guard of ["party_id", "currency", "type"]) {
      expect(sql).toContain(`select count(distinct ${guard}) from public.proformas where id = any(v_pi_ids)) > 1`);
    }
    expect(sql).toContain("Pick at least one proforma to invoice.");
    expect(sql).toContain("The same proforma is listed twice.");
    expect(sql).toContain("Two containers on this shipment have the same number.");
    expect(sql).toContain("A product line is packed in a container that is not on this shipment.");
  });

  it("the audit line names every proforma it covers", () => {
    expect(sql).toContain("' against ' || v_txt || ' — '");
    expect(sql).toContain("select string_agg(e ->> 'no', ' + ') into v_txt");
  });

  it("the console sends the lists, and the keys the database reads", () => {
    expect(SHIPMENT_KEYS).toContain("piIds");
    expect(SHIPMENT_KEYS).toContain("containers");
    // piId is still sent — it is the first of them — so an older save and an
    // older read still mean the same thing.
    expect(SHIPMENT_KEYS).toContain("piId");
    expect(CONTAINER_KEYS).toEqual(["no", "lineSeal", "customsSeal", "vehicleNo", "containerNo"]);
    for (const k of CONTAINER_KEYS) expect(RPC_CONTRACT.save_shipment).toContain(k);
  });
});

describe("what comes back out of a shipment row", () => {
  const row = (over = {}) => ({
    id: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb", doc_no: "SF2627EXP70040", doc_date: "2026-11-20",
    proforma_id: piOne.id, proforma_no: piOne.docNo, proforma_date: piOne.date,
    container_no: "ABCU1234567", vehicle_no: "GJ01AB1234", customs_seal: "CS-1", line_seal: "LS-2",
    items: [], tax_invoice: {}, commercial_invoice: {}, packing_list: {}, company_snapshot: {}, ...over });

  it("reads both lists", () => {
    const s = shipmentFromRow(row({
      proformas: [{ id: piOne.id, no: piOne.docNo, date: piOne.date }, { id: piTwo.id, no: piTwo.docNo, date: piTwo.date }],
      containers: [{ no: "ABCU1234567", lineSeal: "LS-2", customsSeal: "CS-1", vehicleNo: "GJ01AB1234" },
        { no: "ZZZU7654321", lineSeal: "LS-9", customsSeal: "CS-9", vehicleNo: "GJ01AB9999" }],
    }));
    expect(s.proformas.map((e) => e.no)).toEqual(["SFPI2627EXP056", "SFPI2627EXP057"]);
    expect(s.containers).toHaveLength(2);
    // The single fields keep the first of each, so every older screen,
    // export and document still reads what it always read.
    expect(s.piNo).toBe("SFPI2627EXP056");
    expect(s.containerNo).toBe("ABCU1234567");
  });

  it("an invoice raised before db/050 still reads as one of each", () => {
    const s = shipmentFromRow(row());
    expect(s.proformas).toEqual([]);
    expect(s.containers).toEqual([]);
    // The documents fall back to the single columns, so nothing is lost.
    expect(containersOf(s)).toEqual([{ no: "ABCU1234567", customsSeal: "CS-1", vehicleNo: "GJ01AB1234", lineSeal: "LS-2" }]);
    expect(marksLines(s)).toEqual(["Container ABCU1234567", "Custom seal CS-1", "Vehicle GJ01AB1234", "Line seal LS-2"]);
  });

  it("a shipment with nothing typed has no container at all", () => {
    expect(containersOf(shipmentFromRow(row({ container_no: "", vehicle_no: "", customs_seal: "", line_seal: "" })))).toEqual([]);
  });
});

describe("what the documents say", () => {
  const twoPis = {
    proformas: [{ id: piOne.id, no: "SFPI2627EXP056", date: "2026-11-02" },
      { id: piTwo.id, no: "SFPI2627EXP057", date: "2026-11-09" }],
    date: "2026-11-20", piNo: "SFPI2627EXP056", piDate: "2026-11-02",
  };

  it("the heading names every proforma and every date", () => {
    const rows = shipmentHeader(twoPis, "SF2627EXP70040");
    expect(rows.find((r) => r[0] === "P.I. No")[1]).toBe("SFPI2627EXP056, SFPI2627EXP057");
    expect(rows.find((r) => r[0] === "P.I. Date")[1]).toBe("02/11/2026, 09/11/2026");
  });

  it("one proforma still prints exactly one number and one date", () => {
    const rows = shipmentHeader({ ...twoPis, proformas: [] }, "SF2627EXP70040");
    expect(rows.find((r) => r[0] === "P.I. No")[1]).toBe("SFPI2627EXP056");
    expect(rows.find((r) => r[0] === "P.I. Date")[1]).toBe("02/11/2026");
  });

  it("Marks & Nos. numbers each container so the buyer can tell them apart", () => {
    const s = { containers: [
      { no: "ABCU1234567", customsSeal: "CS-1", vehicleNo: "GJ01AB1234", lineSeal: "LS-2" },
      { no: "ZZZU7654321", customsSeal: "CS-9", vehicleNo: "", lineSeal: "LS-9" }] };
    expect(marksLines(s)).toEqual([
      "Container 1: ABCU1234567", "Custom seal CS-1", "Vehicle GJ01AB1234", "Line seal LS-2",
      "Container 2: ZZZU7654321", "Custom seal CS-9", "Line seal LS-9",
    ]);
  });

  // Two containers, and the lines deliberately typed out of order: the first
  // and third belong to the second container, the second to the first.
  const twoBoxes = (over = {}) => ({
    date: "2026-11-20", piNo: piOne.docNo, piDate: piOne.date, exchangeRate: 83.25, incoterm: "FOB",
    proformas: twoPis.proformas,
    containers: [{ no: "ABCU1234567", customsSeal: "CS-1", vehicleNo: "GJ01AT3588", lineSeal: "LG01010454" },
      { no: "ZZZU7654321", customsSeal: "CS-9", vehicleNo: "", lineSeal: "" }],
    items: [
      line({ id: "l1", name: "Crunchy 400g", containerNo: "ZZZU7654321", piNo: "SFPI2627EXP057" }),
      line({ id: "l2", name: "Smooth 400g", containerNo: "ABCU1234567", piNo: "SFPI2627EXP056" }),
      line({ id: "l3", name: "All Natural 400g", containerNo: "ZZZU7654321", piNo: "SFPI2627EXP057" }),
    ],
    taxInvoice: {}, commercialInvoice: {}, packingList: {}, ...over });
  const pagesOf = (s) => shipmentDocModel(s, piOne, shipmentCompany(s, {})).pages;

  it("draws the lines in container order, each container's marks merged down its own block", () => {
    // The commercial invoice, the export invoice and the packing list all
    // draw from the same rows, so what holds on one holds on all three.
    for (const page of pagesOf(twoBoxes())) {
      const marks = page.lines.map((r) => r[0]);
      const names = page.lines.map((r) => (Array.isArray(r[3]) ? r[3][0] : r[3]));
      // Container 1 holds one line, container 2 holds two — so the second
      // cell is merged down a pair of rows and the third draws no cell.
      expect(page.marksSpan).toEqual([1, 2, 0]);
      expect(marks[0]).toEqual(["Container ABCU1234567", "Custom seal CS-1", "Vehicle GJ01AT3588", "Line seal LG01010454"]);
      expect(names[0]).toBe("Smooth 400g");
      expect(marks[1]).toEqual(["Container ZZZU7654321", "Custom seal CS-9"]);
      expect(names[1]).toBe("Crunchy 400g");
      expect(names[2]).toBe("All Natural 400g");
      // No blank row between the blocks: the merge is what separates them,
      // and a spare row costs a line of the single page these have to fit on.
      expect(page.lines).toHaveLength(3);
    }
  });

  it("the spans cover every row exactly once, so no cell is drawn twice", () => {
    for (const page of pagesOf(twoBoxes())) {
      expect(page.marksSpan).toHaveLength(page.lines.length);
      expect(page.marksSpan.reduce((a, b) => a + b, 0)).toBe(page.lines.length);
    }
  });

  it("a line nobody assigned falls to the end, under no container", () => {
    const s = twoBoxes();
    s.items[2] = line({ id: "l3", name: "All Natural 400g", containerNo: "", piNo: "SFPI2627EXP057" });
    const page = pagesOf(s)[0];
    const names = page.lines.map((r) => (Array.isArray(r[3]) ? r[3][0] : r[3]));
    expect(names).toEqual(["Smooth 400g", "Crunchy 400g", "All Natural 400g"]);
    // It is not guessed into a container: its own cell is empty, and it is
    // not merged into the block above it.
    expect(page.marksSpan).toEqual([1, 1, 1]);
    expect(page.lines[2][0]).toEqual([]);
  });

  it("every line is drawn exactly once, whatever the order", () => {
    for (const page of pagesOf(twoBoxes())) {
      const names = page.lines.map((r) => (Array.isArray(r[3]) ? r[3][0] : r[3])).filter((n) => n !== "");
      expect(names.slice().sort()).toEqual(["All Natural 400g", "Crunchy 400g", "Smooth 400g"]);
    }
  });

  it("the documents draw a split product once in each container's block", () => {
    // The same product, split across two boxes with two batch numbers — this
    // is the shape of the desk's own hand-written invoice.
    const s = twoBoxes({ items: [
      line({ id: "a1", name: "PEANUT BUTTER CREAMY", boxQty: 1000, containerNo: "ABCU1234567", batchNo: "62590224" }),
      line({ id: "a2", name: "PEANUT BUTTER CREAMY", boxQty: 1000, containerNo: "ZZZU7654321", batchNo: "62610224" }),
      line({ id: "b1", name: "PEANUT BUTTER CRUNCHY", boxQty: 500, containerNo: "ABCU1234567", batchNo: "62590214" }),
      line({ id: "b2", name: "PEANUT BUTTER CRUNCHY", boxQty: 500, containerNo: "ZZZU7654321", batchNo: "62610214" }),
    ] });
    const page = pagesOf(s)[0];
    const names = page.lines.map((r) => (Array.isArray(r[3]) ? r[3][0] : r[3]));
    const batches = page.lines.map((r) => (Array.isArray(r[1]) ? r[1][0] : r[1]));
    expect(names).toEqual(["PEANUT BUTTER CREAMY", "PEANUT BUTTER CRUNCHY",
      "PEANUT BUTTER CREAMY", "PEANUT BUTTER CRUNCHY"]);
    // Each half carries its own batch, under the container it went into.
    expect(batches).toEqual(["62590224", "62590214", "62610224", "62610214"]);
    // Two lines in each box, so each container's cell is merged over a pair.
    expect(page.marksSpan).toEqual([2, 0, 2, 0]);
    expect(page.lines[0][0]).toEqual(["Container ABCU1234567", "Custom seal CS-1", "Vehicle GJ01AT3588", "Line seal LG01010454"]);
    expect(page.lines[2][0]).toEqual(["Container ZZZU7654321", "Custom seal CS-9"]);
  });

  it("the printed page merges the cell and draws nothing on the rows it covers", () => {
    const page = pagesOf(twoBoxes())[0];
    const html = renderToString(<ExportDocument m={{ companyName: "X", companyAddress: "", companyIds: "",
      companyNotes: [], signFor: "X", signatory: "" }} page={page} />).replace(/<!-- -->/g, "");
    // The pair in container 2 is one cell, and the row it covers has none.
    expect(html.toLowerCase()).toContain('rowspan="2"');
    expect((html.match(/Container ZZZU7654321/g) || [])).toHaveLength(1);
    // Three product rows, but only two cells in the marks column.
    expect((html.match(/<tr>/g) || []).length).toBeGreaterThan(3);
  });

  it("two containers but nothing assigned is left alone, not guessed at", () => {
    const s = twoBoxes();
    s.items = s.items.map((it) => ({ ...it, containerNo: "" }));
    const page = pagesOf(s)[0];
    // No blank rows, and the whole marks block in the first cell — the old
    // behaviour, because there is nothing to group by.
    expect(page.lines).toHaveLength(3);
    expect(page.lines[0][0]).toEqual([
      "Container 1: ABCU1234567", "Custom seal CS-1", "Vehicle GJ01AT3588", "Line seal LG01010454",
      "Container 2: ZZZU7654321", "Custom seal CS-9"]);
  });

  it("with one container the marks are merged down the whole table", () => {
    const s = {
      date: "2026-11-20", piNo: piOne.docNo, piDate: piOne.date, exchangeRate: 83.25, incoterm: "FOB",
      containers: [{ no: "ABCU1234567", customsSeal: "CS-1", vehicleNo: "", lineSeal: "" }],
      items: [line(), line({ id: "l2", name: "Peanut Butter Crunchy 340g" })],
      taxInvoice: {}, commercialInvoice: {}, packingList: {},
    };
    const page = shipmentDocModel(s, piOne, shipmentCompany(s, {})).pages[0];
    expect(page.lines).toHaveLength(2);
    expect(page.lines[0][0]).toEqual(["Container ABCU1234567", "Custom seal CS-1"]);
    // One container describes the whole table, so its cell reaches down it.
    expect(page.marksSpan).toEqual([2, 0]);
  });
});

describe("raising the invoice", () => {
  const form = (pis) => draw(
    <ShipmentForm pi={piOne} onSave={async () => {}} onSaveDraft={async () => {}} onCancel={() => {}} error="" />, pis);

  it("offers this buyer's other open proformas, and nobody else's", () => {
    const html = form([piOne, piTwo, piRupees, piOther]);
    expect(html).toContain("Which proformas this invoice covers");
    expect(html).toContain('aria-label="Also invoice SFPI2627EXP057"');
    // A different currency and a different buyer cannot join.
    expect(html).not.toContain('aria-label="Also invoice SFPI2627EXP058"');
    expect(html).not.toContain('aria-label="Also invoice SFPI2627EXP059"');
    // The proforma the form was opened from is named, not offered as a tick.
    expect(html).toContain("the proforma this invoice was opened from");
  });

  it("says nothing about a list when the buyer has nothing else open", () => {
    expect(form([piOne, piOther])).not.toContain("Which proformas this invoice covers");
  });

  it("a proforma already invoiced is not offered", () => {
    expect(form([piOne, { ...piTwo, linkedFinalInvoiceId: "ssssssss" }]))
      .not.toContain('aria-label="Also invoice SFPI2627EXP057"');
  });

  it("says so when a line has not been put in a container", () => {
    // The warning only makes sense once there are two to choose between.
    expect(appSource).toContain("namedContainers.length > 1 && items.some((it) => !it.containerNo)");
    expect(appSource).toContain("do not say which container they are packed in");
  });

  it("starts with one container and can take another", () => {
    const html = form([piOne]);
    expect(html).toContain('aria-label="Container number 1"');
    expect(html).toContain("Add another container");
    // Only one container, so there is nothing to choose between and no
    // per-line picker appears.
    expect(html).not.toContain("Container for ");
  });

  it("ticking a proforma adds its lines and unticking takes them away again", () => {
    // The lines are kept in one list, tagged with the proforma they came from,
    // so unticking removes exactly those and leaves the desk's typing on the
    // others alone.
    expect(appSource).toContain("setItems(items.filter((it) => it.piId !== q.id));");
    expect(appSource).toContain("piId: q.id, piNo: q.docNo,");
    // A fresh id on every joined line: two proformas can carry the same
    // product, and the table is keyed by it.
    expect(appSource).toContain("...i, id: tempId(), piId: q.id");
  });

  it("renaming a container carries its lines with it", () => {
    expect(appSource).toContain("setItems(items.map((it) => (it.containerNo === was ? { ...it, containerNo: v } : it)));");
    expect(appSource).toContain('if (gone !== "") setItems(items.map((it) => (it.containerNo === gone ? { ...it, containerNo: "" } : it)));');
  });

  it("offers to split a product between two containers", () => {
    expect(form([piOne])).toContain('aria-label="Split Peanut Butter Creamy 340g across containers"');
    // Nothing is split yet, so there is nothing to undo.
    expect(form([piOne])).not.toContain("Undo the split of");
  });

  it("offers the half-and-half split only once there are two containers", () => {
    // The form opens with one container, so there is nothing to split across.
    expect(form([piOne])).not.toContain("Split every line across the");
  });

  it("is quiet while the lines still add up to what was ordered", () => {
    expect(form([piOne])).not.toContain("no longer match what was ordered");
  });

  it("sends the lists, and the first of each where the single columns were", () => {
    expect(appSource).toContain("piId: pi.id, piIds, docNo, docDate, items,");
    expect(appSource).toContain("containers: filledContainers,");
    expect(appSource).toContain("containerNo: firstContainer.no, vehicleNo: firstContainer.vehicleNo,");
  });
});

/* The arithmetic of splitting a line between containers (db/050). It lives
   in its own module so it can be exercised directly: this is the part that
   can go quietly wrong, and a wrong box count reaches the buyer. */
describe("splitting a line, and putting it back", () => {
  const T = "2026-12-19";
  const boxes = (ls) => ls.map((l) => l.boxQty);
  const base = [
    { id: "a", name: "Creamy", boxQty: 2000, rate: 17.77, hsn: "20081100", batchNo: "B-1",
      mfgDate: "2026-09-16", expDate: "2028-09-15", containerNo: "C1", inrRate: 1479.35, inrAmount: 2958700 },
    { id: "b", name: "Crunchy", boxQty: 1000, rate: 19.96, hsn: "20081100", batchNo: "B-2",
      mfgDate: "2026-09-16", expDate: "2028-09-15", containerNo: "C1" },
  ];

  it("halves the line and drops the piece right under it", () => {
    const out = splitLine(base, "a", T);
    expect(out).toHaveLength(3);
    expect(boxes(out)).toEqual([1000, 1000, 1000]);
    expect(out[1].splitOf).toBe("a");
    expect(out[2].id).toBe("b");
    // The piece keeps the product, the rate, the HSN and the pack...
    expect(out[1].name).toBe("Creamy");
    expect(out[1].rate).toBe(17.77);
    // ...and takes its own batch, dates and container, because those are
    // what actually differ between one container and the next.
    expect(out[1].batchNo).toBe("");
    expect(out[1].containerNo).toBe("");
    expect(out[1].mfgDate).toBe(T);
  });

  it("never invents or loses a box, odd number or not", () => {
    for (const total of [2000, 1001, 7, 1, 0]) {
      const out = splitLine([{ id: "a", name: "Creamy", boxQty: total }], "a", T);
      expect(out[0].boxQty + out[1].boxQty).toBe(total);
      // The odd box stays with the line above.
      expect(out[0].boxQty).toBeGreaterThanOrEqual(out[1].boxQty);
    }
  });

  it("drops the rupee figures, which the database works out again", () => {
    const out = splitLine(base, "a", T);
    expect(out[0].inrAmount).toBeUndefined();
    expect(out[1].inrAmount).toBeUndefined();
  });

  it("UNDOING a split gives the boxes back, so the line reads as it did", () => {
    // This is the whole point of undoing: 2,000 was split to 1,000 / 1,000,
    // so putting it back must show 2,000 again — not the half it was left at.
    const split = splitLine(base, "a", T);
    const back = unsplitLine(split, split[1].id);
    expect(back).toHaveLength(2);
    expect(boxes(back)).toEqual([2000, 1000]);
    expect(back[0].id).toBe("a");
  });

  it("gives back whatever the desk typed, not the half it started at", () => {
    // 2,000 split, then typed as 1,500 / 500 — the real case. Undo must
    // restore 2,000, not 1,500 and not 1,000.
    let ls = splitLine(base, "a", T);
    ls = ls.map((l) => (l.id === "a" ? { ...l, boxQty: 1500 }
      : l.splitOf === "a" ? { ...l, boxQty: 500 } : l));
    const back = unsplitLine(ls, ls[1].id);
    expect(boxes(back)).toEqual([2000, 1000]);
  });

  it("puts a three-way split back one piece at a time", () => {
    let ls = splitLine(base, "a", T);        // 1000 / 1000
    ls = splitLine(ls, ls[1].id, T);         // 1000 / 500 / 500
    expect(boxes(ls)).toEqual([1000, 500, 500, 1000]);
    // Every piece points at the line it all came from.
    expect(ls[1].splitOf).toBe("a");
    expect(ls[2].splitOf).toBe("a");
    ls = unsplitLine(ls, ls[2].id);
    expect(boxes(ls)).toEqual([1500, 500, 1000]);
    ls = unsplitLine(ls, ls[1].id);
    expect(boxes(ls)).toEqual([2000, 1000]);
  });

  it("will not take away the proforma's own line", () => {
    // Dropping it would invoice less than was ordered with nothing on the
    // page to say so, so the list is returned untouched.
    expect(unsplitLine(base, "a")).toBe(base);
    expect(unsplitLine(base, "nobody")).toBe(base);
  });

  it("splits every line across the containers, in container order", () => {
    const out = splitAcross(base, ["C1", "C2"], T);
    expect(boxes(out)).toEqual([1000, 1000, 500, 500]);
    expect(out.map((l) => l.containerNo)).toEqual(["C1", "C2", "C1", "C2"]);
    expect(out.map((l) => l.name)).toEqual(["Creamy", "Creamy", "Crunchy", "Crunchy"]);
    // The boxes still add up, product by product.
    expect(out[0].boxQty + out[1].boxQty).toBe(2000);
    expect(out[2].boxQty + out[3].boxQty).toBe(1000);
  });

  it("gives the remainder to the first container across three", () => {
    const out = splitAcross([{ id: "a", name: "Creamy", boxQty: 100 }], ["C1", "C2", "C3"], T);
    expect(boxes(out)).toEqual([34, 33, 33]);
    expect(out.reduce((n, l) => n + l.boxQty, 0)).toBe(100);
  });

  it("does nothing with one container, because there is nothing to split across", () => {
    expect(splitAcross(base, ["C1"], T)).toBe(base);
    expect(splitAcross(base, [], T)).toBe(base);
  });

  it("an evenly split line can be put back like any other", () => {
    const out = splitAcross(base, ["C1", "C2"], T);
    expect(boxes(unsplitLine(out, out[1].id))).toEqual([2000, 500, 500]);
  });

  describe("what was ordered against what is going", () => {
    const pis = [{ items: [{ name: "Creamy", boxQty: 2000 }, { name: "Crunchy", boxQty: 1000 }] }];

    it("is silent while a split still adds up", () => {
      expect(boxesShort(splitLine(base, "a", T), pis)).toEqual([]);
    });

    it("names the product and both figures when it does not", () => {
      const ls = base.map((l) => (l.id === "a" ? { ...l, boxQty: 1800 } : l));
      expect(boxesShort(ls, pis)).toEqual([{ key: "creamy", name: "Creamy", boxes: 2000, going: 1800 }]);
    });

    it("counts a product across every proforma the invoice covers", () => {
      const both = [{ items: [{ name: "Creamy", boxQty: 2000 }] }, { items: [{ name: "Creamy", boxQty: 500 }] }];
      expect(boxesShort(base, both)).toEqual([{ key: "creamy", name: "Creamy", boxes: 2500, going: 2000 }]);
    });

    it("sees a product written in another case as the same product", () => {
      expect(boxesShort([{ name: "  CREAMY ", boxQty: 2000 }], [{ items: [{ name: "Creamy", boxQty: 2000 }] }])).toEqual([]);
    });
  });
});
