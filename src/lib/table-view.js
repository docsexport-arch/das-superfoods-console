// How a list page shows itself (decisions/058): which columns are on, what a
// typed filter keeps, and which rows a date range covers. Everything here is
// a plain function over plain rows, so the behaviour can be proved without a
// browser; only the column choice touches the browser, to be remembered.
import { fmtDate } from "./format.js";

const COLUMN_KEY = "das-superfoods-erp/columns/";
const CHOICE_KEY = "das-superfoods-erp/view/";

/* Every column the quotation list can show. "fixed" is one that cannot be
   switched off — without the number and the buyer a row names nothing. */
export const QUOTATION_COLUMNS = [
  { key: "docNo", label: "Document", fixed: true },
  { key: "date", label: "Date" },
  { key: "buyer", label: "Buyer", fixed: true },
  { key: "country", label: "Country" },
  { key: "shipmentTerm", label: "Shipment term" },
  { key: "paymentTerm", label: "Payment term" },
  { key: "currency", label: "Currency" },
  { key: "boxes", label: "Boxes", numeric: true },
  { key: "total", label: "Total", numeric: true },
  { key: "igst", label: "IGST", numeric: true },
  { key: "value", label: "Grand total", numeric: true },
];

export const QUOTATION_COLUMNS_DEFAULT = ["docNo", "date", "buyer", "country", "shipmentTerm", "boxes", "value"];

/* The same for the proforma list. "Type" is international or private label,
   "Status" is open or invoiced. */
export const PROFORMA_COLUMNS = [
  { key: "docNo", label: "Document", fixed: true },
  { key: "date", label: "Date" },
  { key: "buyer", label: "Buyer", fixed: true },
  { key: "type", label: "Type" },
  { key: "orderNo", label: "Order no." },
  { key: "orderDate", label: "Order date" },
  { key: "currency", label: "Currency" },
  { key: "boxes", label: "Boxes", numeric: true },
  { key: "units", label: "Units", numeric: true },
  { key: "value", label: "Value", numeric: true },
  { key: "status", label: "Status" },
];

export const PROFORMA_COLUMNS_DEFAULT = ["docNo", "date", "buyer", "type", "boxes", "units", "value", "status"];

/* And for the invoice list. One entry carries three documents, so the figures
   here are the tax invoice's unless a column says otherwise. */
export const INVOICE_COLUMNS = [
  { key: "docNo", label: "Invoice", fixed: true },
  { key: "date", label: "Date" },
  { key: "buyer", label: "Buyer", fixed: true },
  { key: "piNo", label: "Against" },
  { key: "container", label: "Container" },
  { key: "boxes", label: "Boxes", numeric: true },
  { key: "units", label: "Units", numeric: true },
  { key: "weight", label: "Net / gross kg", numeric: true },
  { key: "total", label: "Invoice total (INR)", numeric: true },
  { key: "igst", label: "IGST (INR)", numeric: true },
  { key: "grand", label: "Grand total (INR)", numeric: true },
  { key: "commercial", label: "Commercial value", numeric: true },
  { key: "exchangeRate", label: "Exchange rate", numeric: true },
];

export const INVOICE_COLUMNS_DEFAULT = ["docNo", "date", "buyer", "piNo", "boxes", "units", "weight", "grand"];

/* One filter shape for every list: free text, one choice from a list the page
   decides (the country on quotations, the kind on proforma), and two dates. */
export const EMPTY_FILTER = { text: "", choice: "", from: "", to: "" };
export const ALL_DATES = { mode: "all", month: "", from: "", to: "", choice: "" };

const lower = (v) => String(v === null || v === undefined ? "" : v).toLowerCase();

/* The columns to draw, in the order they are declared — a fixed column is in
   whatever was chosen, and an unknown key is ignored. */
export function shownColumns(all, chosen) {
  const wanted = new Set(Array.isArray(chosen) ? chosen : []);
  return all.filter((c) => c.fixed || wanted.has(c.key));
}

export function readColumns(name, all, fallback) {
  if (typeof localStorage === "undefined") return fallback;
  try {
    const saved = JSON.parse(localStorage.getItem(COLUMN_KEY + name) || "null");
    if (!Array.isArray(saved)) return fallback;
    const known = saved.filter((k) => all.some((c) => c.key === k));
    return known.length ? known : fallback;
  } catch (e) {
    return fallback;
  }
}

export function writeColumns(name, keys) {
  if (typeof localStorage === "undefined") return;
  try { localStorage.setItem(COLUMN_KEY + name, JSON.stringify(keys)); } catch (e) { /* a full or blocked store is not an error worth stopping for */ }
}

/* One remembered word — how a part of a page was left (decisions/061).
   Anything that is not one of the words offered falls back. */
export function readChoice(name, allowed, fallback) {
  if (typeof localStorage === "undefined") return fallback;
  try {
    const saved = localStorage.getItem(CHOICE_KEY + name);
    return allowed.includes(saved) ? saved : fallback;
  } catch (e) {
    return fallback;
  }
}

export function writeChoice(name, value) {
  if (typeof localStorage === "undefined") return;
  try { localStorage.setItem(CHOICE_KEY + name, value); } catch (e) { /* a blocked store is not worth stopping for */ }
}

/* fields: { search: (row) => [values], choice: (row) => value, date: (row) => "YYYY-MM-DD" } */
export function matchesFilter(row, filter, fields) {
  const f = { ...EMPTY_FILTER, ...(filter || {}) };
  const needle = String(f.text || "").trim().toLowerCase();
  if (needle && !fields.search(row).some((v) => lower(v).includes(needle))) return false;
  if (f.choice && lower(fields.choice(row)) !== lower(f.choice)) return false;
  const date = String(fields.date(row) || "");
  if (f.from && (!date || date < f.from)) return false;
  if (f.to && (!date || date > f.to)) return false;
  return true;
}

export const filterRows = (rows, filter, fields) => rows.filter((r) => matchesFilter(r, filter, fields));

export const isFiltering = (filter) => {
  const f = { ...EMPTY_FILTER, ...(filter || {}) };
  return Boolean(String(f.text || "").trim() || f.choice || f.from || f.to);
};

/* A date range for an export: every row, one month, or between two dates.
   A month or a side left empty does not narrow anything by itself. */
export function inRange(date, range) {
  const r = { ...ALL_DATES, ...(range || {}) };
  const d = String(date || "");
  if (r.mode === "month") return Boolean(r.month) && d.slice(0, 7) === r.month;
  if (r.mode === "range") {
    if (r.from && (!d || d < r.from)) return false;
    if (r.to && (!d || d > r.to)) return false;
    return true;
  }
  return true;
}

export const rowsInRange = (rows, range, dateOf) => rows.filter((r) => inRange(dateOf(r), range));

/* What an export sends: the rows inside the dates, and — when the page offers
   the choice and one is made — of that kind only. */
export function rowsForExport(rows, range, fields) {
  const r = { ...ALL_DATES, ...(range || {}) };
  return rows.filter((row) => inRange(fields.date(row), r)
    && (!r.choice || !fields.choice || lower(fields.choice(row)) === lower(r.choice)));
}

const MONTHS = ["January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December"];

export function rangeLabel(range) {
  const r = { ...ALL_DATES, ...(range || {}) };
  if (r.mode === "month") {
    if (!r.month) return "no month chosen yet";
    const [y, m] = r.month.split("-");
    return `${MONTHS[Number(m) - 1] || r.month} ${y}`;
  }
  if (r.mode === "range") {
    if (r.from && r.to) return `${fmtDate(r.from)} to ${fmtDate(r.to)}`;
    if (r.from) return `from ${fmtDate(r.from)}`;
    if (r.to) return `up to ${fmtDate(r.to)}`;
    return "no dates chosen yet";
  }
  return "every date";
}
