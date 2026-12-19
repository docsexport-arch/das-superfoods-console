/* Everything the console knows about one buyer, gathered on the overview
   (2026-12-19). The owner: "there is a option of search, where we can search
   any party and find all related details like, open pi, created invoice,
   sales graph, pending orders and all related details."

   The desk's question is almost always about a buyer, not about a document —
   "where are we with Romco?" — and answering it meant opening three screens
   and holding the figures in your head.

   Everything here is counted from the lists the console already has, so a
   figure on this page can never disagree with the table it came from. Where
   a figure cannot honestly be given — a value across two currencies, say —
   it is left out rather than guessed. */
import { toNumber } from "./format.js";

const norm = (s) => String(s == null ? "" : s).trim().toLowerCase();
const sum = (list, of) => list.reduce((t, x) => t + toNumber(of(x)), 0);

/* Buyers matching what has been typed, best first: a code or name that starts
   with it beats one that merely contains it. An empty search matches nothing
   — the panel should sit quiet until it is asked a question. */
export function findParties(parties = [], query, limit = 8) {
  const q = norm(query);
  if (q.length < 2) return [];
  const scored = [];
  for (const p of parties) {
    const name = norm(p.buyerName), code = norm(p.partyCode), country = norm(p.country);
    const hay = `${name} ${code} ${country}`;
    if (!hay.includes(q)) continue;
    scored.push({ p, rank: name.startsWith(q) || code.startsWith(q) ? 0 : 1 });
  }
  return scored
    .sort((a, b) => a.rank - b.rank || norm(a.p.buyerName).localeCompare(norm(b.p.buyerName)))
    .slice(0, limit)
    .map((x) => x.p);
}

/* The invoices raised against a buyer. An invoice points at its proformas,
   not at the buyer, so the party is reached through them (db/050 lets one
   invoice cover several). An invoice raised before db/050 still carries piId,
   which is the first of its list, so nothing is missed. */
export function invoicesFor(party, pis = [], invoices = []) {
  const mine = new Set(pis.filter((pi) => pi.partyId === party.id).map((pi) => pi.id));
  return invoices.filter((fi) =>
    mine.has(fi.piId) || (fi.proformas || []).some((e) => mine.has(e.id)));
}

/* Months oldest first, at most `months` back from the newest invoice on
   file. A month the buyer bought nothing in is kept, at nought, or the bars
   would lie about the gaps — but the empty run BEFORE their first shipment is
   dropped, because that is not a gap, it is just before they were a buyer. */
export function monthlySales(invoices = [], months = 12) {
  const dated = invoices.filter((fi) => fi.date);
  if (dated.length === 0) return [];
  const value = (fi) => toNumber(fi.commercialInvoice && fi.commercialInvoice.total);
  const bucket = new Map();
  for (const fi of dated) {
    const key = String(fi.date).slice(0, 7);
    bucket.set(key, (bucket.get(key) || 0) + value(fi));
  }
  const last = [...bucket.keys()].sort().pop();
  const [ly, lm] = last.split("-").map(Number);
  const out = [];
  for (let back = months - 1; back >= 0; back--) {
    const d = new Date(Date.UTC(ly, lm - 1 - back, 1));
    const key = `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
    out.push({
      key,
      label: d.toLocaleString("en-GB", { month: "short", timeZone: "UTC" }),
      year: d.getUTCFullYear(),
      value: Math.round((bucket.get(key) || 0) * 100) / 100,
    });
  }
  while (out.length > 1 && out[0].value === 0) out.shift();
  return out.some((m) => m.value !== 0) ? out : [];
}

/* How long an order has been waiting, in whole days. */
export const daysOpen = (iso, now = new Date()) => {
  if (!iso) return 0;
  const then = Date.parse(`${String(iso).slice(0, 10)}T00:00:00Z`);
  if (Number.isNaN(then)) return 0;
  return Math.max(0, Math.floor((Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()) - then) / 86400000));
};

/* What the buyer actually buys, by boxes shipped, heaviest first. */
export function productsShipped(invoices = [], limit = 6) {
  const by = new Map();
  for (const fi of invoices) {
    for (const it of fi.items || []) {
      const name = String(it.name || "").trim();
      if (!name) continue;
      const e = by.get(norm(name)) || { name, boxes: 0 };
      e.boxes += toNumber(it.boxQty);
      by.set(norm(name), e);
    }
  }
  return [...by.values()].sort((a, b) => b.boxes - a.boxes).slice(0, limit);
}

/* The whole file on one buyer. */
export function partyFile(party, store = {}, now = new Date()) {
  const pis = (store.pis || []).filter((pi) => pi.partyId === party.id);
  const open = pis.filter((pi) => !pi.linkedFinalInvoiceId)
    .sort((a, b) => String(a.date).localeCompare(String(b.date)));
  const invoices = invoicesFor(party, store.pis || [], store.finalInvoices || [])
    .sort((a, b) => String(b.date).localeCompare(String(a.date)));
  const quotations = (store.quotations || []).filter((q) => norm(q.buyerName) === norm(party.buyerName));

  const currencies = [...new Set(pis.map((pi) => pi.currency).filter(Boolean))];
  const currency = currencies.length === 1 ? currencies[0] : (party.currency || "");

  const figures = [];
  if (open.length > 0 && currency) {
    figures.push({ label: "Open order value", value: sum(open, (pi) => pi.grandTotal || pi.totalValue), currency });
  }
  figures.push({ label: "Boxes on order", value: sum(open, (pi) => pi.totalBoxes), plain: true });
  if (invoices.length > 0 && currency) {
    figures.push({ label: "Invoiced to date", value: sum(invoices, (fi) => fi.commercialInvoice && fi.commercialInvoice.total), currency });
  }
  figures.push({ label: "Boxes shipped", value: sum(invoices, (fi) => fi.packingList && fi.packingList.totalBoxes), plain: true });

  const oldest = open.length > 0 ? daysOpen(open[0].date, now) : 0;
  return {
    party, currency, openPis: open, invoices, quotations,
    figures,
    months: monthlySales(invoices),
    products: productsShipped(invoices),
    oldestOpenDays: oldest,
    lastShipped: invoices.length > 0 ? invoices[0].date : "",
    line: summary(open, invoices, oldest),
  };
}

function summary(open, invoices, oldest) {
  const bits = [];
  bits.push(open.length === 0 ? "No orders open"
    : `${open.length} order${open.length === 1 ? "" : "s"} open`);
  if (open.length > 0 && oldest > 0) bits.push(`oldest waiting ${oldest} day${oldest === 1 ? "" : "s"}`);
  bits.push(invoices.length === 0 ? "nothing shipped yet"
    : `${invoices.length} invoice${invoices.length === 1 ? "" : "s"} raised`);
  return bits.join(" · ") + ".";
}

/* Moving through the search results from the keyboard (2026-12-19). The
   owner: "i am able to move points by keyboard. for select i have to click
   that" — so the list below the box takes the arrow keys, Enter picks what
   is lit, and Escape puts the box back to empty.

   It is kept out of the component so the behaviour can be tested on its own;
   the component only has to do what comes back. Returning null means the key
   was not ours, and the box should get it as ordinary typing. */
export function searchKey(key, cursor, count) {
  if (key === "Escape") return { close: true };
  if (count === 0) return null;
  if (key === "ArrowDown") return { cursor: (cursor + 1) % count };
  if (key === "ArrowUp") return { cursor: (cursor - 1 + count) % count };
  if (key === "Home" || key === "PageUp") return { cursor: 0 };
  if (key === "End" || key === "PageDown") return { cursor: count - 1 };
  if (key === "Enter" || key === "Tab") return { pick: Math.min(Math.max(cursor, 0), count - 1) };
  return null;
}
