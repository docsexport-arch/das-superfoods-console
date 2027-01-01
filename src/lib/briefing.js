/* The sentence under each page's headline, and the two or three figures
   beside it (the "Editorial desk" direction, chosen 2026-12-19).

   A page used to open with a label — "Invoice" — and nothing else. This
   says what is actually happening on it, in words, before the table does
   it in rows. Every figure here is counted from the same list the table
   draws, so the line and the table can never disagree.

   Nothing is invented. Where a figure cannot honestly be given — a value
   across three currencies, say — it is left out rather than guessed. */
import { fmtMoney, fmtNum, toNumber } from "./format.js";
import { valueIn } from "./analytics.js";

const plural = (n, one, many) => `${fmtNum(n, 0)} ${n === 1 ? one : many}`;
const sum = (list, of) => list.reduce((t, x) => t + toNumber(of(x)), 0);

/* The containers on one invoice: the list db/050 gave it, or the single
   box the older console wrote, or none at all. */
const containerCount = (fi) => {
  const list = Array.isArray(fi.containers) ? fi.containers.filter((c) => c && c.no) : [];
  if (list.length > 0) return list.length;
  return fi.containerNo ? 1 : 0;
};

/* Every document read in dollars, each at the rate in force on its own
   date — the same rate book Analytics reads, so the two can never
   disagree. A document no rate reaches is left out and counted, never
   guessed at. Adding a rupee figure to a dollar one, which is what this
   used to avoid by saying nothing at all, is the one thing it will not
   do. */
const inDollars = (docs, rates) => {
  let usd = 0, counted = 0, missing = 0;
  for (const d of docs) {
    const v = valueIn({ currency: d.currency, exchangeRate: d.exchangeRate, date: d.date, value: toNumber(d.value) }, "USD", rates);
    if (v === null) { missing += 1; continue; }
    usd += v; counted += 1;
  }
  return { usd: Math.round(usd * 100) / 100, counted, missing };
};

/* What to print under the figure: the rule it was read by, or what it had
   to leave out. */
const rateNote = (read) => (read.missing === 0
  ? "at the rate on each document date"
  : `${fmtNum(read.missing, 0)} left out — no rate reaches ${read.missing === 1 ? "its" : "their"} date`);

export function invoiceBrief(invoices = [], openPis = [], rates = 0) {
  const n = invoices.length;
  const waiting = openPis.length;
  const raised = n === 0 ? "Nothing invoiced yet" : `${plural(n, "invoice", "invoices")} raised`;
  const next = waiting === 0 ? "nothing waiting to be invoiced"
    : `${plural(waiting, "proforma", "proformas")} waiting to be invoiced`;
  const figures = [];
  if (n > 0) {
    /* The commercial invoice: what the buyer was actually billed, in the
       currency the document was raised in. Not the tax invoice total,
       which carries IGST the export desk never collects. */
    const read = inDollars(invoices.map((fi) => ({
      currency: (fi.commercialInvoice && fi.commercialInvoice.currency) || "",
      exchangeRate: fi.exchangeRate,
      date: fi.date,
      value: fi.commercialInvoice && fi.commercialInvoice.total,
    })), rates);
    if (read.counted > 0) {
      figures.push({ label: "Invoiced value", value: fmtMoney(read.usd, "USD"), note: rateNote(read) });
    }
    const cons = sum(invoices, containerCount);
    if (cons > 0) figures.push({ label: "Containers", value: fmtNum(cons, 0) });
  }
  return { line: `${raised} · ${next}.`, figures };
}

export function proformaBrief(list = [], rates = 0) {
  const open = list.filter((pi) => !pi.linkedFinalInvoiceId);
  const done = list.length - open.length;
  const line = list.length === 0 ? "No proformas raised yet."
    : `${plural(open.length, "proforma", "proformas")} still open · ${fmtNum(done, 0)} already invoiced.`;
  const figures = [];
  if (open.length > 0) {
    const read = inDollars(open.map((pi) => ({
      currency: pi.currency, exchangeRate: pi.exchangeRate, date: pi.date, value: pi.grandTotal,
    })), rates);
    if (read.counted > 0) {
      figures.push({ label: "Open order value", value: fmtMoney(read.usd, "USD"), note: rateNote(read) });
    }
  }
  return { line, figures };
}

export function partyBrief(parties = []) {
  const abroad = parties.filter((p) => p.type === "international").length;
  const home = parties.length - abroad;
  if (parties.length === 0) return { line: "No parties on file yet.", figures: [] };
  return {
    line: `${plural(abroad, "international buyer", "international buyers")} · ${fmtNum(home, 0)} India (private label).`,
    figures: [],
  };
}

export function quotationBrief(list = []) {
  if (list.length === 0) return { line: "No quotations raised yet.", figures: [] };
  return { line: `${plural(list.length, "quotation", "quotations")} raised, newest first.`, figures: [] };
}
