// What a list page shows (decisions/058): the columns ticked, the rows a
// typed filter keeps, and the rows a date range covers. Class prevented: a
// filter that quietly drops a row it should keep (or keeps one it should
// not); an export that sends the wrong month; a saved column choice that
// leaves a row with no number or buyer on it; a blocked browser store
// throwing on a page that only wanted to remember a tick-box.
import { describe, it, expect, beforeEach, afterEach } from "vitest";
import {
  QUOTATION_COLUMNS, QUOTATION_COLUMNS_DEFAULT, EMPTY_FILTER, ALL_DATES,
  shownColumns, readColumns, writeColumns, matchesFilter, filterRows, isFiltering,
  inRange, rowsInRange, rowsForExport, rangeLabel,
} from "../src/lib/table-view.js";

const fields = {
  search: (q) => [q.docNo, q.buyerName, q.country, q.shipmentTerm, q.paymentTerm],
  choice: (q) => q.country,
  date: (q) => q.date,
};
const q = (over) => ({ docNo: "SFPI2627EXP123", buyerName: "Sample Importers Inc.", country: "Canada", shipmentTerm: "FOB", paymentTerm: "100% advance", date: "2026-10-10", ...over });
const list = [
  q({}),
  q({ docNo: "DS-QUO-2026-0003", buyerName: "Al Rawabi General Trading LLC", country: "U.A.E.", date: "2026-11-02" }),
  q({ docNo: "DS-QUO-2026-0004", buyerName: "MRK Foods Pvt Ltd", country: "India", shipmentTerm: "CIF", date: "2026-11-28" }),
];

describe("which columns are drawn", () => {
  it("a fixed column is drawn whether or not it was ticked", () => {
    const keys = shownColumns(QUOTATION_COLUMNS, []).map((c) => c.key);
    expect(keys).toEqual(["docNo", "buyer"]);
  });

  it("the ticked columns come in the order they are declared, not the order ticked", () => {
    const keys = shownColumns(QUOTATION_COLUMNS, ["value", "date"]).map((c) => c.key);
    expect(keys).toEqual(["docNo", "date", "buyer", "value"]);
  });

  it("a key that no longer exists is ignored", () => {
    expect(shownColumns(QUOTATION_COLUMNS, ["gone", "country"]).map((c) => c.key)).toEqual(["docNo", "buyer", "country"]);
  });

  it("the usual seven are every column the old table had", () => {
    expect(QUOTATION_COLUMNS_DEFAULT).toEqual(["docNo", "date", "buyer", "country", "shipmentTerm", "boxes", "value"]);
    for (const key of QUOTATION_COLUMNS_DEFAULT) expect(QUOTATION_COLUMNS.some((c) => c.key === key), key).toBe(true);
  });
});

describe("remembering the choice in this browser", () => {
  const store = {};
  beforeEach(() => {
    globalThis.localStorage = {
      getItem: (k) => (Object.prototype.hasOwnProperty.call(store, k) ? store[k] : null),
      setItem: (k, v) => { store[k] = v; },
    };
  });
  afterEach(() => { delete globalThis.localStorage; for (const k of Object.keys(store)) delete store[k]; });

  it("what was written is read back", () => {
    writeColumns("quotations", ["docNo", "currency"]);
    expect(readColumns("quotations", QUOTATION_COLUMNS, QUOTATION_COLUMNS_DEFAULT)).toEqual(["docNo", "currency"]);
  });

  it("nothing saved, nonsense saved, or an empty list saved all fall back to the usual seven", () => {
    expect(readColumns("quotations", QUOTATION_COLUMNS, QUOTATION_COLUMNS_DEFAULT)).toEqual(QUOTATION_COLUMNS_DEFAULT);
    store["das-superfoods-erp/columns/quotations"] = "{not json";
    expect(readColumns("quotations", QUOTATION_COLUMNS, QUOTATION_COLUMNS_DEFAULT)).toEqual(QUOTATION_COLUMNS_DEFAULT);
    writeColumns("quotations", ["nothing-real"]);
    expect(readColumns("quotations", QUOTATION_COLUMNS, QUOTATION_COLUMNS_DEFAULT)).toEqual(QUOTATION_COLUMNS_DEFAULT);
  });

  it("a browser that refuses to store does not take the page down with it", () => {
    globalThis.localStorage = { getItem: () => { throw new Error("blocked"); }, setItem: () => { throw new Error("blocked"); } };
    expect(() => writeColumns("quotations", ["date"])).not.toThrow();
    expect(readColumns("quotations", QUOTATION_COLUMNS, QUOTATION_COLUMNS_DEFAULT)).toEqual(QUOTATION_COLUMNS_DEFAULT);
  });

  it("on a server, where there is no store at all, the usual seven are used", () => {
    delete globalThis.localStorage;
    expect(readColumns("quotations", QUOTATION_COLUMNS, QUOTATION_COLUMNS_DEFAULT)).toEqual(QUOTATION_COLUMNS_DEFAULT);
  });
});

describe("the filter", () => {
  it("an empty filter keeps everything and says it is not filtering", () => {
    expect(filterRows(list, EMPTY_FILTER, fields)).toHaveLength(3);
    expect(isFiltering(EMPTY_FILTER)).toBe(false);
    expect(isFiltering({ ...EMPTY_FILTER, text: "   " })).toBe(false);
    expect(isFiltering({ ...EMPTY_FILTER, choice: "India" })).toBe(true);
  });

  it("the text matches any part of the number, the buyer, the country or either term, in any case", () => {
    expect(filterRows(list, { ...EMPTY_FILTER, text: "rawabi" }, fields).map((r) => r.docNo)).toEqual(["DS-QUO-2026-0003"]);
    expect(filterRows(list, { ...EMPTY_FILTER, text: "EXP123" }, fields)).toHaveLength(1);
    expect(filterRows(list, { ...EMPTY_FILTER, text: "cif" }, fields).map((r) => r.buyerName)).toEqual(["MRK Foods Pvt Ltd"]);
    expect(filterRows(list, { ...EMPTY_FILTER, text: "nobody" }, fields)).toHaveLength(0);
  });

  it("the chosen value has to match exactly, not partly — U.A.E. is not India", () => {
    expect(filterRows(list, { ...EMPTY_FILTER, choice: "India" }, fields)).toHaveLength(1);
    expect(filterRows(list, { ...EMPTY_FILTER, choice: "Ind" }, fields)).toHaveLength(0);
  });

  it("the dates include both ends, and one end alone is enough", () => {
    expect(filterRows(list, { ...EMPTY_FILTER, from: "2026-11-02" }, fields)).toHaveLength(2);
    expect(filterRows(list, { ...EMPTY_FILTER, to: "2026-11-02" }, fields)).toHaveLength(2);
    expect(filterRows(list, { ...EMPTY_FILTER, from: "2026-11-01", to: "2026-11-15" }, fields).map((r) => r.docNo)).toEqual(["DS-QUO-2026-0003"]);
  });

  it("the tests stack: text and choice and dates all have to hold", () => {
    expect(matchesFilter(list[2], { ...EMPTY_FILTER, text: "mrk", choice: "India", from: "2026-11-01" }, fields)).toBe(true);
    expect(matchesFilter(list[2], { ...EMPTY_FILTER, text: "mrk", choice: "Canada" }, fields)).toBe(false);
  });

  it("a row with no date is kept until a date is asked for", () => {
    const undated = q({ docNo: "NO-DATE", date: "" });
    expect(matchesFilter(undated, EMPTY_FILTER, fields)).toBe(true);
    expect(matchesFilter(undated, { ...EMPTY_FILTER, from: "2026-01-01" }, fields)).toBe(false);
  });
});

describe("the dates an export covers", () => {
  const dateOf = (r) => r.date;

  it("all means all", () => {
    expect(rowsInRange(list, ALL_DATES, dateOf)).toHaveLength(3);
    expect(rangeLabel(ALL_DATES)).toBe("every date");
  });

  it("a month takes that month only, and names it", () => {
    expect(rowsInRange(list, { ...ALL_DATES, mode: "month", month: "2026-11" }, dateOf).map((r) => r.docNo))
      .toEqual(["DS-QUO-2026-0003", "DS-QUO-2026-0004"]);
    expect(rangeLabel({ mode: "month", month: "2026-11" })).toBe("November 2026");
  });

  it("a month not yet chosen takes nothing, rather than everything", () => {
    expect(rowsInRange(list, { ...ALL_DATES, mode: "month", month: "" }, dateOf)).toHaveLength(0);
    expect(rangeLabel({ mode: "month", month: "" })).toBe("no month chosen yet");
  });

  it("a date range includes both ends", () => {
    expect(rowsInRange(list, { mode: "range", from: "2026-10-10", to: "2026-11-02" }, dateOf)).toHaveLength(2);
    expect(inRange("2026-11-02", { mode: "range", from: "2026-11-02", to: "2026-11-02" })).toBe(true);
    expect(rangeLabel({ mode: "range", from: "2026-10-01", to: "2026-10-31" })).toBe("01/10/2026 to 31/10/2026");
    expect(rangeLabel({ mode: "range", from: "2026-10-01" })).toBe("from 01/10/2026");
  });
});

describe("an export narrowed to one kind", () => {
  const fieldsOf = { date: (r) => r.date, choice: (r) => r.choice };
  const mixed = [
    { docNo: "PI/1", date: "2026-11-02", choice: "international" },
    { docNo: "PI/2", date: "2026-11-20", choice: "domestic" },
    { docNo: "PI/3", date: "2026-10-06", choice: "international" },
  ];

  it("no kind chosen sends every kind", () => {
    expect(rowsForExport(mixed, ALL_DATES, fieldsOf)).toHaveLength(3);
  });

  it("a kind chosen sends that kind only", () => {
    expect(rowsForExport(mixed, { ...ALL_DATES, choice: "domestic" }, fieldsOf).map((r) => r.docNo)).toEqual(["PI/2"]);
  });

  it("the kind and the dates both have to hold", () => {
    const november = { ...ALL_DATES, mode: "month", month: "2026-11", choice: "international" };
    expect(rowsForExport(mixed, november, fieldsOf).map((r) => r.docNo)).toEqual(["PI/1"]);
  });

  it("a list with no kind to look at is not emptied by a kind nobody chose", () => {
    expect(rowsForExport(mixed, ALL_DATES, { date: (r) => r.date })).toHaveLength(3);
  });
});
