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

   2. THE FINAL DOCUMENT VALUE (2027-01-01). The owner, shown the warning
      that one invoice had its freight folded into the rates: "take the
      final invoice value, after adding freight and without freight one
      shipment there is no issue."

      So a document is worth what it was billed at. Goods are rate x boxes;
      freight and every other charge are added on top, EXCEPT where the desk
      folded the freight into the rates (db/033, freightInRate) — there it is
      already inside them and adding it again would count it twice. That is
      the "without freight ... there is no issue" half of the instruction.

      This replaces the earlier FOB-only rule ("we take only FOB price not
      add freight rate"). Under that rule one invoice quietly included its
      freight and the rest did not, which the page had to warn about on every
      view; now every figure is the same thing — what the buyer was billed.

      The charges are SPREAD ACROSS THE PRODUCT LINES, each line taking the
      share of the freight its own value carried — "adjust freight in product
      value ... for analytics only" (2027-01-01). Spread by value, not by box
      count, so every product's SHARE of an order is exactly what it was and
      only the money grows; spreading by boxes would quietly shift every
      percentage on the page. The document itself is untouched: an invoice
      still prints its goods and its freight on separate lines.

   3. THE BRAND AND THE RANGE COME FROM THE PARTY FILE, NOT THE PAPER. A
      document line carries a name and a price; segment, category,
      sub-category and brand live on the party's product (db/046, db/054,
      db/055). So each line is matched back to the party product by its id,
      and a line that matches nothing is counted as "Not classified" rather
      than dropped — an unclassified sale is still a sale, and hiding it
      would make the totals disagree with the invoice.                      */

import { toNumber, fmtDate } from "./format.js";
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

/* The first of the month n months back. "Last three months" means three
   months of the chart — October, November, December on 21 December — not
   ninety days ending on an odd date in the middle of October. Whole months
   are what a sales figure is compared against. */
export function monthsBack(iso, n) {
  const d = String(iso || "").slice(0, 10);
  let y = Number(d.slice(0, 4)), m = Number(d.slice(5, 7));
  if (!y || !m) return "";
  m -= n;
  while (m < 1) { m += 12; y -= 1; }
  return `${y}-${String(m).padStart(2, "0")}-01`;
}

export function rangesFor(now, custom = null) {
  const today = String(now || "").slice(0, 10) || "1970-01-01";
  const fy = financialYear(today);
  const year = today.slice(0, 4);
  const out = [];
  // Shortest first, so the list reads from a glance at this quarter out to
  // the whole file.
  out.push({ key: "3m", label: "Last 3 months", from: monthsBack(today, 2), to: today });
  out.push({ key: "6m", label: "Last 6 months", from: monthsBack(today, 5), to: today });
  if (fy) out.push({ key: "fy", label: `${fy.label} to date`, from: fy.from, to: today });
  out.push({ key: "cy", label: `${year} to date`, from: `${year}-01-01`, to: today });
  if (fy) {
    const prev = financialYear(`${fy.start - 1}-04-01`);
    if (prev) out.push({ key: "fy-prev", label: prev.label, from: prev.from, to: prev.to });
  }
  out.push({ key: "all", label: "Everything on file", from: "", to: "" });
  /* Two dates typed by hand. They are put in order rather than refused: a
     range typed back to front is a slip, and reading it the way it was
     plainly meant beats showing an empty page. */
  const a = String((custom && custom.from) || "").slice(0, 10);
  const b = String((custom && custom.to) || "").slice(0, 10);
  const from = a && b ? (a <= b ? a : b) : a;
  const to = a && b ? (a <= b ? b : a) : b;
  out.push({
    key: "custom", custom: true,
    label: from && to ? `${fmtDate(from)} to ${fmtDate(to)}` : "Chosen dates…",
    from, to,
  });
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

/* What a document carries beside its goods. A proforma keeps a free list
   of charges (db/037); an invoice keeps a freight box and one other
   adjustment, which may be negative for a short shipment. */
export function docCharges(doc) {
  if (!doc) return 0;
  if (Array.isArray(doc.charges)) {
    return round2(doc.charges.reduce((sum, c) => sum + toNumber(c && c.amount), 0));
  }
  // Folded into the rates already — adding it again would count it twice.
  const freight = doc.freightInRate ? 0 : toNumber(doc.freight);
  return round2(freight + toNumber(doc.otherAdj));
}

export function lineBoxes(line) {
  return toNumber(line && line.boxQty);
}

/* FREIGHT INSIDE THE PRODUCT VALUE (2027-01-01). The owner, on the separate
   "Freight and other charges" row: "do not shows it separate, adjust freight
   in product value ... For seperate freight like in pareli business, adjust
   the value in product for analytics only."

   Each line takes the share of the charge that its own value carried, so a
   line worth a quarter of the order carries a quarter of the freight.

   Two things this gets right that a naive split does not:

   - The LAST line takes whatever the rounding left over, so the spread
     lands on the document total to the paisa. Rounding eight shares
     separately can miss by a few paise, and a total that is out by paise
     is a total nobody trusts.
   - Goods of nothing means no share to divide by. Rather than divide by
     zero or throw the charge away, it goes on the first line, which is the
     only place left for it to be.

   Returns the charge to add to each line, in the document's order. */
export function spreadCharges(values = [], charge = 0) {
  const n = values.length;
  if (n === 0 || !charge) return values.map(() => 0);
  const goods = values.reduce((t, v) => t + toNumber(v), 0);
  if (goods === 0) return values.map((_, i) => (i === 0 ? round2(charge) : 0));
  const out = values.map((v) => round2((toNumber(v) / goods) * charge));
  // the remainder, so the parts come to the whole exactly
  const spread = round2(out.slice(0, -1).reduce((t, v) => t + v, 0));
  out[n - 1] = round2(charge - spread);
  return out;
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

    /* The charge is spread over the lines before any of them is written,
       because a line's share depends on every other line. */
    const items = doc.items || [];
    const share = spreadCharges(items.map(lineValue), docCharges(doc));

    items.forEach((line, at) => {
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
        // Carried onto the line so it can be read in another currency later
        // without going back to the document (db/056).
        exchangeRate: toNumber(doc.exchangeRate),
        boxes: lineBoxes(line),
        // The goods, plus this line's share of the freight and any other
        // charge. The two are kept apart so a figure can always be explained.
        goodsValue: lineValue(line),
        charge: share[at] || 0,
        value: round2(lineValue(line) + (share[at] || 0)),
      });
    });
  }
  return { rows, freightInRate, unknownParty, docs: docs.length };
}


/* ------------------------------------------------- reading in one money */
/* The owner: "export market value in dollars, and our some client do
   payment on INR... as in export department i need value in USD".

   This is live on the export desk, not a hypothetical. Pareli Business
   House is an EXPORT buyer billed in rupees while every other export buyer
   is billed in dollars. Ranked without converting, Pareli's 4,271,775
   towers over Monteagle's 209,683 and the chart says the wrong thing about
   who matters; converted, Pareli is about $51,000 and sits fourth.

   THE RULE: a document never changes currency. What was invoiced in rupees
   is a rupee invoice for ever. Converting is a way of READING the sales,
   never a rewrite — nothing here touches a stored total.

   WHICH RATE, in order, and the page says which was used:
     1. The rate on the document itself — what the desk typed when raising
        it, which is the rate the bank and customs actually used. Frozen, so
        last March reads the same next March.
     2. The standing working rate from the company profile, where a document
        carries none. Every figure it touches is reported as an estimate.
     3. Nothing. The line is counted apart and named, never guessed at.

   NOT a live rate from the internet. If the page converted at today's
   rate, last March's figure would read differently every morning and would
   never match the shipping bill, the bank advice or the books. */

export const MONEY_VIEWS = [
  { key: "doc", label: "As invoiced", note: "Each document in its own currency" },
  { key: "USD", label: "All in USD", note: "Rupee sales converted" },
  { key: "INR", label: "All in INR", note: "Dollar sales converted" },
];

/* exchangeRate everywhere in this console means RUPEES PER ONE UNIT of the
   document's currency — the same meaning the invoice box has carried since
   the beginning. A rupee document is its own rate: 1. */
/* THE RATE LIST (db/057). The owner: "we have to rate for the invoice date,
   when invoice created... it is fixed on invoice date finalized."

   A rate book is the list the desk types, plus the one standing rate from
   the company profile as a last resort. Everything below takes a book — or
   a bare number, which is read as a standing rate and nothing else, because
   that is how every one of these was called before the list existed.

   A document takes the row whose effective_from is the LATEST date on or
   before the document's own date. Not the nearest: a rate notified after a
   shipment sailed was not in force when it sailed. */
/* The rate book as the store holds it: the dated list first, the standing
   rate behind it, for any page that has to read a document in dollars. */
export function ratesFromStore(store) {
  return {
    rates: (store && store.exchangeRates) || [],
    standing: toNumber(store && store.company && store.company.usdRate),
  };
}

export function rateBook(source) {
  if (source && typeof source === "object" && !Array.isArray(source)) {
    const rows = [...(source.rates || [])]
      .filter((r) => r && r.effectiveFrom && toNumber(r.usdRate) > 0)
      .sort((a, b) => String(a.effectiveFrom).localeCompare(String(b.effectiveFrom)));
    return { standing: toNumber(source.standing), rows };
  }
  if (Array.isArray(source)) return rateBook({ rates: source, standing: 0 });
  return { standing: toNumber(source), rows: [] };
}

/* Rupees per one US dollar on a date: the list first, the standing rate
   after it, and nothing invented when neither reaches. */
export function usdRateOn(date, source) {
  const book = rateBook(source);
  const on = String(date || "").slice(0, 10);
  let found = null;
  if (on) for (const r of book.rows) { if (String(r.effectiveFrom).slice(0, 10) <= on) found = r; else break; }
  if (found) return { rate: toNumber(found.usdRate), source: "list", notification: found.notification || "", from: found.effectiveFrom };
  if (book.standing > 0) return { rate: book.standing, source: "standing", notification: "", from: "" };
  return { rate: 0, source: "none", notification: "", from: "" };
}

export function rupeesPerUnit(doc, source = 0) {
  const own = toNumber(doc && doc.exchangeRate);
  if (own > 0) return { rate: own, source: "document" };
  if (clean(doc && doc.currency) === "INR") return { rate: 1, source: "document" };
  if (clean(doc && doc.currency) === "USD") {
    const found = usdRateOn(doc && doc.date, source);
    if (found.rate > 0) return { rate: found.rate, source: found.source };
  }
  return { rate: 0, source: "none" };
}

/* One line's value read in the currency asked for. Returns null when it
   cannot be converted honestly — the caller counts those and says so,
   rather than quietly dropping them or pretending a rate. */
export function valueIn(row, view, source = 0) {
  if (view === "doc" || view === row.currency) return row.value;
  const { rate } = rupeesPerUnit({ currency: row.currency, exchangeRate: row.exchangeRate, date: row.date }, source);
  if (rate <= 0) return null;
  const inRupees = row.currency === "INR" ? row.value : row.value * rate;
  if (view === "INR") return round2(inRupees);
  if (view === "USD") {
    // Rupees per dollar on THIS line's document date — the rate that was in
    // force when it was raised, not the one in force today.
    const perUsd = row.currency === "USD" ? rate : usdRateOn(row.date, source).rate;
    if (perUsd <= 0) return null;
    return round2(inRupees / perUsd);
  }
  return null;
}

/* Whether reading this line in this currency leaned on the standing rate
   rather than a rate on the line's own paperwork.

   Reading a RUPEE line in dollars is the case worth naming. Its own rate
   is 1 — a rupee is a rupee, which is a fact, not a guess — so the first
   leg of the conversion is sound and the second is not: turning those
   rupees into dollars needs a rupees-per-dollar rate the document never
   carried. Counting that as exact would have let the standing rate pass
   unreported through the figure a reader trusts most. */
export function rateSourceFor(row, view, source = 0) {
  if (view === "doc" || view === row.currency) return "none needed";
  const first = rupeesPerUnit({ currency: row.currency, exchangeRate: row.exchangeRate, date: row.date }, source);
  if (view === "USD" && clean(row.currency) !== "USD") {
    // The rupee-into-dollars leg, which is the one a rupee document's own
    // paperwork can never answer.
    return usdRateOn(row.date, source).source;
  }
  return first.source;
}

export function usedStandingRate(row, view, source = 0) {
  return rateSourceFor(row, view, source) === "standing";
}

/* How many lines leaned on each kind of rate, for the page to report. */
export function rateSources(rows = [], view = "doc", source = 0) {
  const by = { document: 0, list: 0, standing: 0, none: 0 };
  for (const r of rows) {
    const k = rateSourceFor(r, view, source);
    if (k in by) by[k] += 1;
  }
  return by;
}

/* Rewrites a set of lines into one currency, and reports what that cost:
   how many were converted, how many leaned on the standing rate rather
   than their own, and how many could not be converted at all. */
export function readIn(rows = [], view = "doc", source = 0) {
  if (view === "doc") return { rows, view, converted: 0, estimated: 0, dropped: 0, droppedValue: 0, droppedBy: {} };
  const out = [];
  let converted = 0, estimated = 0, dropped = 0, droppedValue = 0;
  /* What was left out, kept in the currency it was billed in. Adding a
     rupee figure to a dollar one to report what could not be converted
     would be the very sum this function refuses to make. */
  const droppedBy = new Map();
  for (const r of rows) {
    const v = valueIn(r, view, source);
    if (v === null) {
      dropped += 1; droppedValue += r.value;
      droppedBy.set(r.currency, round2((droppedBy.get(r.currency) || 0) + r.value));
      continue;
    }
    if (r.currency !== view) {
      converted += 1;
      if (usedStandingRate(r, view, source)) estimated += 1;
    }
    out.push({ ...r, value: v, currency: view, asInvoiced: r.value, invoicedIn: r.currency });
  }
  return { rows: out, view, converted, estimated, dropped, droppedValue, droppedBy: Object.fromEntries(droppedBy) };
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
/* A month holds ONE figure, and under it the currencies that figure was
   billed in (2026-12-31). The owner: "in analytics part can we show both
   INR and USD in single graph. I want to merge it, no need to shows in
   different."

   The merge is the conversion: every line is already read in one currency
   before it gets here, so the figure is a true total and the parts are
   only where it came from. Two scales on one chart would be the other way
   of "showing both", and it is the one that lets either currency be slid
   until it tells whatever story was wanted. */
export function byMonth(rows = [], { from = "", to = "" } = {}) {
  const by = new Map();
  const parts = new Map();
  for (const r of rows) {
    by.set(r.month, round2((by.get(r.month) || 0) + r.value));
    // invoicedIn is set by readIn; without it the row was never converted.
    const billed = clean(r.invoicedIn) || clean(r.currency) || "";
    if (!billed) continue;
    const at = parts.get(r.month) || new Map();
    at.set(billed, round2((at.get(billed) || 0) + r.value));
    parts.set(r.month, at);
  }
  const months = [...by.keys()].sort();
  if (!months.length) return [];
  const first = from ? from.slice(0, 7) : months[0];
  const last = to ? to.slice(0, 7) : months[months.length - 1];
  const out = [];
  let [y, m] = first.split("-").map(Number);
  for (let guard = 0; guard < 120; guard += 1) {
    const key = `${y}-${String(m).padStart(2, "0")}`;
    out.push({ key, label: monthLabel(key), year: key.slice(2, 4), value: by.get(key) || 0,
      parts: Object.fromEntries(parts.get(key) || []) });
    if (key >= last) break;
    m += 1; if (m > 12) { m = 1; y += 1; }
  }
  while (out.length > 1 && out[0].value === 0) out.shift();
  return out.some((e) => e.value !== 0) ? out : [];
}

/* The currencies a set of months was billed in, the one being read in
   first and the rest beside it. Order is fixed by this, never by size, so
   a filter that drops a currency cannot repaint the one that is left. */
export function billedIn(months = [], reading = "") {
  const seen = new Set();
  for (const m of months) for (const k of Object.keys(m.parts || {})) seen.add(k);
  const rest = [...seen].filter((c) => c !== reading).sort();
  return seen.has(reading) ? [reading, ...rest] : rest;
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
    /* Both shares, and the second one is taken FROM the first rather
       than computed again, so the two always add up to 100 on screen.
       Rounding each on its own can print 33.3% and 66.8%. */
    ownShare: total ? Math.round((own / total) * 1000) / 10 : 0,
    otherShare: total ? Math.round((100 - Math.round((own / total) * 1000) / 10) * 10) / 10 : 0,
    otherBrands: [...otherBrands].sort(),
  };
}

export const NOT_CLASSIFIED = UNCLASSIFIED;

/* ---------------------------------------------------------- the panels */
/* The owner showed me three marketing dashboards and asked for the same
   kinds of panel on sales. Each one below is the export desk's version of
   a panel on those pages — the shape is borrowed, the question is ours. */

/* Their funnel: impressions → sessions → cart → purchase.
   Ours: quoted → ordered → invoiced. The useful number is identical —
   where the drop-off is, and how much value is sitting at each stage. */
export function pipeline(store, { from = "", to = "", view = "doc", standing = 0 } = {}) {
  const inRange = (d) => {
    const date = String(d || "").slice(0, 10);
    if (!date) return false;
    if (from && date < from) return false;
    if (to && date > to) return false;
    return true;
  };
  const quotes = ((store && store.quotations) || []).filter((q) => inRange(q.date));
  const orders = salesLines(store, { basis: "orders", from, to });
  const invoices = salesLines(store, { basis: "invoices", from, to });
  const sum = (found, desk) => {
    const rows = readIn(found.rows.filter((r) => !desk || r.desk === desk), view, standing).rows;
    return { value: totals(rows).value, count: new Set(rows.map((r) => r.docId)).size };
  };
  return (desk) => {
    const o = sum(orders, desk), i = sum(invoices, desk);
    return [
      { key: "quoted", label: "Quoted", count: quotes.length, value: 0, noValue: true },
      { key: "ordered", label: "Ordered (proforma)", count: o.count, value: o.value },
      { key: "invoiced", label: "Invoiced", count: i.count, value: i.value },
    ];
  };
}

/* Their cart-abandonment panel: where people stop before paying.
   Ours: orders that have been taken but not shipped, bucketed by how long
   they have been waiting. An order sitting past ninety days is the export
   desk's abandoned cart. */
export const AGE_BUCKETS = [
  { key: "0-30", label: "Under 30 days", max: 30 },
  { key: "30-60", label: "30 to 60 days", max: 60 },
  { key: "60-90", label: "60 to 90 days", max: 90 },
  { key: "90+", label: "Over 90 days — chase these", max: Infinity },
];

export function openOrderAges(store, { now = "", desk = "", view = "doc", standing = 0 } = {}) {
  const parties = new Map(((store && store.parties) || []).map((p) => [p.id, p]));
  const shipped = new Set();
  for (const fi of (store && store.finalInvoices) || []) {
    if (fi.piId) shipped.add(fi.piId);
    for (const e of fi.proformas || []) if (e.id) shipped.add(e.id);
  }
  const out = AGE_BUCKETS.map((b) => ({ ...b, count: 0, value: 0, oldest: 0 }));
  let oldest = null;
  for (const pi of (store && store.pis) || []) {
    if (shipped.has(pi.id)) continue;
    const party = parties.get(pi.partyId) || null;
    if (desk && deskOf(party) !== desk) continue;
    const days = daysBetween(pi.date, now);
    if (days === null) continue;
    const value = toNumber(pi.totalValue);
    const [conv] = readIn([{ currency: clean(pi.currency) || "USD", exchangeRate: toNumber(pi.exchangeRate), value }], view, standing).rows;
    const at = out.find((b) => days <= b.max) || out[out.length - 1];
    at.count += 1;
    at.value = round2(at.value + (conv ? conv.value : 0));
    if (days > at.oldest) at.oldest = days;
    if (!oldest || days > oldest.days) {
      oldest = { days, docNo: pi.docNo, buyer: clean(party && party.buyerName) || clean(pi.buyerName), value, currency: clean(pi.currency) };
    }
  }
  return { buckets: out, oldest, open: out.reduce((s, b) => s + b.count, 0) };
}

export function daysBetween(from, to) {
  const a = Date.parse(`${String(from || "").slice(0, 10)}T00:00:00Z`);
  const b = Date.parse(`${String(to || "").slice(0, 10)}T00:00:00Z`);
  if (Number.isNaN(a) || Number.isNaN(b)) return null;
  return Math.max(0, Math.round((b - a) / 86400000));
}

/* Their optimization-alerts panel: three things worth doing something
   about. Ours is built the same way — each one is a fact already on file,
   never a guess, and each says what to do rather than only what is wrong. */
export function attention(store, { now = "", desk = "", view = "doc", standing = 0 } = {}) {
  const out = [];
  const ages = openOrderAges(store, { now, desk, view, standing });
  const stale = ages.buckets[3];
  if (stale.count > 0 && ages.oldest) {
    out.push({ key: "stale", tone: "warn", title: `${stale.count === 1 ? "1 order has" : `${stale.count} orders have`} waited over 90 days`,
      body: `Oldest is ${ages.oldest.docNo} for ${ages.oldest.buyer}, ${ages.oldest.days} days. Ship it, or close the proforma so it stops counting as open.` });
  }
  const found = salesLines(store, { basis: "orders", from: "", to: "" });
  const mine = found.rows.filter((r) => !desk || r.desk === desk);
  const unclassified = mine.filter((r) => r.category === UNCLASSIFIED);
  if (unclassified.length > 0) {
    const value = totals(unclassified).value;
    out.push({ key: "unclassified", tone: "info", title: `${unclassified.length} product lines have no category`,
      body: `Worth ${Math.round((value / Math.max(1, totals(mine).value)) * 100)}% of what is on file. Fill segment and category on those party products and every chart here sharpens.` });
  }
  /* What matters is not a line's currency but whether it can be READ in
      the other one. A line with no rate of its own and no standing rate to
      fall back on cannot be; a line leaning on the standing rate is an
      estimate, and the owner should know which figures are estimates. */
  const sources = mine.map((r) => rupeesPerUnit({ currency: r.currency, exchangeRate: r.exchangeRate }, standing).source);
  const blind = mine.filter((_, i) => sources[i] === "none");
  const leaning = mine.filter((_, i) => sources[i] === "standing");
  if (blind.length > 0) {
    out.push({ key: "no-rate", tone: "warn", title: `${new Set(blind.map((r) => r.docId)).size} documents cannot be read in another currency`,
      body: "They carry no exchange rate of their own and there is no standing rate to fall back on. Type the rate on the document, or set one in Company details." });
  } else if (leaning.length > 0) {
    out.push({ key: "standing-rate", tone: "info", title: `${new Set(leaning.map((r) => r.docId)).size} documents use the standing rate`,
      body: "They have no rate of their own, so their converted figures are an estimate. Typing the real rate on each document makes them exact." });
  }
  return out;
}
