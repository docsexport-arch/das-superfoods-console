/* What the desk sold, cut the ways the desk thinks (2026-12-21).

   The owner asked for analytics with "graphics and charts and all", split
   between the international desk and private-label India, counted on the
   FOB price with freight left out, by party, category, sub-category, brand
   and month, and drillable to one buyer's products.

   Three rules decide every number on the page, and all three come from
   things the owner has already said:

   1. ONE CURRENCY AT A TIME. Dollars and rupees are never added. Every
      figure here belongs to exactly one currency; the page shows one desk
      at a time and says which currency it is counting. A desk holding two
      currencies gets one set of figures per currency, never a sum.

   2. GOODS VALUE, NOT INVOICE TOTAL. "we take only FOB price not add
      freight rate." So a line is worth rate x boxes, and freight, discounts
      and other charges are left out. Where the desk has folded freight
      INTO the rates (db/033, freightInRate) that cannot be undone from the
      line — those invoices are counted and reported, so a number that
      quietly includes freight says so out loud.

   3. THE BRAND AND THE RANGE COME FROM THE PARTY FILE, NOT THE PAPER. A
      document line carries a name and a price; segment, category,
      sub-category and brand live on the party's product (db/046, db/054,
      db/055). So each line is matched back to the party product by its id,
      and a line that matches nothing is counted as "Not classified" rather
      than dropped — an unclassified sale is still a sale, and hiding it
      would make the totals disagree with the invoice.                      */

import { toNumber } from "./format.js";
import { brandOf } from "./brand.js";

const clean = (v) => String(v == null ? "" : v).trim();
const round2 = (n) => Math.round(n * 100) / 100;

/* ------------------------------------------------------------ the desks */
/* The owner: "first i want to plan separate the international and private
   label india". A party is one or the other; nothing is counted twice. */
export const DESKS = [
  { key: "international", label: "Export", note: "Shipped abroad" },
  { key: "india", label: "Private label India", note: "Sold within India" },
];

export function deskOf(party) {
  return party && party.type === "domestic" ? "india" : "international";
}

/* ------------------------------------------------------------- the year */
/* India's financial year, 1 April to 31 March — the year every Indian
   export desk reports on, and the one the books are closed against. The
   calendar year is offered beside it because a buyer abroad asks for it. */
export function financialYear(iso) {
  const d = String(iso || "").slice(0, 10);
  const y = Number(d.slice(0, 4));
  const m = Number(d.slice(5, 7));
  if (!y || !m) return null;
  const start = m >= 4 ? y : y - 1;
  return { start, from: `${start}-04-01`, to: `${start + 1}-03-31`,
    label: `FY ${start}-${String((start + 1) % 100).padStart(2, "0")}` };
}

export function rangesFor(now) {
  const today = String(now || "").slice(0, 10) || "1970-01-01";
  const fy = financialYear(today);
  const year = today.slice(0, 4);
  const out = [];
  if (fy) out.push({ key: "fy", label: `${fy.label} to date`, from: fy.from, to: today });
  out.push({ key: "cy", label: `${year} to date`, from: `${year}-01-01`, to: today });
  if (fy) {
    const prev = financialYear(`${fy.start - 1}-04-01`);
    if (prev) out.push({ key: "fy-prev", label: prev.label, from: prev.from, to: prev.to });
  }
  out.push({ key: "all", label: "Everything on file", from: "", to: "" });
  return out;
}

/* ------------------------------------------------------- what to count */
/* The console holds one invoice and fifteen orders, so counting only
   invoices would draw an empty page. Both are offered and the page says
   which it is showing — an order is not a sale and the two are never
   added together. */
export const BASES = [
  { key: "invoices", label: "Invoices raised", note: "Goods that have shipped" },
  { key: "orders", label: "Orders taken", note: "Proforma invoices, shipped or not" },
];

/* ----------------------------------------------------------- the lines */
/* One row per product line, which is the grain every cut needs: the brand
   and the range sit on the line, the party and the date on the document. */
export function lineValue(line) {
  return toNumber(line && line.rate) * toNumber(line && line.boxQty);
}

export function lineBoxes(line) {
  return toNumber(line && line.boxQty);
}

const UNCLASSIFIED = "Not classified";

function productIndex(party) {
  const by = new Map();
  for (const p of (party && party.products) || []) if (p && p.id) by.set(p.id, p);
  return by;
}

/* Every line of every document in range, flattened and classified. The
   caller filters; this function never decides what matters. */
export function salesLines(store, { basis = "invoices", from = "", to = "" } = {}) {
  const parties = (store && store.parties) || [];
  const byId = new Map(parties.map((p) => [p.id, p]));
  const products = new Map(parties.map((p) => [p.id, productIndex(p)]));
  const pis = (store && store.pis) || [];
  const piById = new Map(pis.map((p) => [p.id, p]));

  /* An invoice carries no party of its own — it carries the proformas it
     was raised against (db/050), and those carry the party. */
  const partyIdOf = (doc) => {
    if (doc.partyId) return doc.partyId;
    const ids = [doc.piId, ...((doc.proformas || []).map((e) => e.id))].filter(Boolean);
    for (const id of ids) {
      const pi = piById.get(id);
      if (pi && pi.partyId) return pi.partyId;
    }
    return "";
  };

  const docs = basis === "orders" ? pis : (store && store.finalInvoices) || [];
  const rows = [];
  let freightInRate = 0;
  let unknownParty = 0;

  for (const doc of docs) {
    const date = String(doc.date || "").slice(0, 10);
    if (!date) continue;
    if (from && date < from) continue;
    if (to && date > to) continue;

    const partyId = partyIdOf(doc);
    const party = byId.get(partyId) || null;
    if (!party) unknownParty += 1;
    if (doc.freightInRate) freightInRate += 1;

    const index = products.get(partyId) || new Map();
    const currency = clean(doc.currency)
      || clean(doc.commercialInvoice && doc.commercialInvoice.currency)
      || clean(party && party.currency) || "USD";

    for (const line of doc.items || []) {
      const product = index.get(line && line.productId) || null;
      rows.push({
        docId: doc.id, docNo: doc.docNo, date, month: date.slice(0, 7),
        partyId, partyName: clean(party && party.buyerName) || clean(doc.buyerName) || "Unknown buyer",
        desk: deskOf(party), currency,
        country: clean(party && party.country) || "",
        brand: brandOf(product || line, party) || UNCLASSIFIED,
        segment: clean(product && product.segment) || UNCLASSIFIED,
        category: clean(product && product.category) || UNCLASSIFIED,
        subCategory: clean(product && product.subCategory) || UNCLASSIFIED,
        product: clean(product && product.name) || clean(line && line.name) || "Unnamed line",
        boxes: lineBoxes(line), value: lineValue(line),
      });
    }
  }
  return { rows, freightInRate, unknownParty, docs: docs.length };
}

/* ------------------------------------------------------- adding it up */
/* Every total below is built from rows the caller has already narrowed to
   one desk and one currency. Nothing here checks that, because nothing
   here can fix it — the page does the narrowing, and says so on screen. */
export function totals(rows = []) {
  let value = 0, boxes = 0;
  const buyers = new Set(), docs = new Set();
  for (const r of rows) {
    value += r.value; boxes += r.boxes;
    if (r.partyId) buyers.add(r.partyId);
    if (r.docId) docs.add(r.docId);
  }
  return { value: round2(value), boxes: round2(boxes), buyers: buyers.size, docs: docs.size };
}

export function currenciesIn(rows = []) {
  return [...new Set(rows.map((r) => r.currency).filter(Boolean))].sort();
}

/* Ranked, biggest first — the form for "party wise sales view". A pie was
   asked about and is wrong here: twenty-two buyers in a pie cannot be read
   or compared. Ranked bars answer "who is biggest" at a glance and stay
   readable at any count. */
export function rankBy(rows = [], field, limit = 0) {
  const by = new Map();
  for (const r of rows) {
    const key = clean(r[field]) || UNCLASSIFIED;
    const at = by.get(key) || { key, label: key, value: 0, boxes: 0, docs: new Set() };
    at.value += r.value; at.boxes += r.boxes;
    if (r.docId) at.docs.add(r.docId);
    by.set(key, at);
  }
  const all = [...by.values()]
    .map((e) => ({ key: e.key, label: e.label, value: round2(e.value), boxes: round2(e.boxes), docs: e.docs.size }))
    .sort((a, b) => b.value - a.value || a.label.localeCompare(b.label));
  if (!limit || all.length <= limit) return all;
  /* Past the limit the tail is one row, not a dropped remainder — the
     ranked bars must still add up to the headline figure. */
  const head = all.slice(0, limit);
  const tail = all.slice(limit);
  return [...head, {
    key: "__rest", label: `Other ${tail.length} ${field === "partyName" ? "buyers" : "lines"}`,
    value: round2(tail.reduce((s, e) => s + e.value, 0)),
    boxes: round2(tail.reduce((s, e) => s + e.boxes, 0)),
    docs: tail.reduce((s, e) => s + e.docs, 0),
  }];
}

/* Month by month across the range asked for, including the quiet months —
   a month with nothing in it is the point of the chart, not a gap to drop.
   Leading empties are trimmed so a buyer's first shipment opens the chart. */
export function byMonth(rows = [], { from = "", to = "" } = {}) {
  const by = new Map();
  for (const r of rows) by.set(r.month, round2((by.get(r.month) || 0) + r.value));
  const months = [...by.keys()].sort();
  if (!months.length) return [];
  const first = from ? from.slice(0, 7) : months[0];
  const last = to ? to.slice(0, 7) : months[months.length - 1];
  const out = [];
  let [y, m] = first.split("-").map(Number);
  for (let guard = 0; guard < 120; guard += 1) {
    const key = `${y}-${String(m).padStart(2, "0")}`;
    out.push({ key, label: monthLabel(key), year: key.slice(2, 4), value: by.get(key) || 0 });
    if (key >= last) break;
    m += 1; if (m > 12) { m = 1; y += 1; }
  }
  while (out.length > 1 && out[0].value === 0) out.shift();
  return out.some((e) => e.value !== 0) ? out : [];
}

export function monthLabel(key) {
  const d = new Date(`${key}-01T00:00:00Z`);
  if (Number.isNaN(d.getTime())) return key;
  // en-GB writes September as "Sept", which is what the rest of the console shows.
  return d.toLocaleString("en-GB", { month: "short", timeZone: "UTC" });
}

/* The owner's point 5: "in export we are doing both 1) private label
   2) Pintola brand - so something like that sale data". Pintola on one
   side, every other brand together on the other, each still named. */
export function pintolaSplit(rows = []) {
  let own = 0, other = 0;
  const otherBrands = new Set();
  for (const r of rows) {
    if (/^pintola$/i.test(r.brand)) own += r.value;
    else { other += r.value; if (r.brand !== UNCLASSIFIED) otherBrands.add(r.brand); }
  }
  const total = own + other;
  return {
    total: round2(total),
    own: round2(own), other: round2(other),
    ownShare: total ? Math.round((own / total) * 1000) / 10 : 0,
    otherBrands: [...otherBrands].sort(),
  };
}

export const NOT_CLASSIFIED = UNCLASSIFIED;
