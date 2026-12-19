/* The sentence under each page's headline, and the two or three figures
   beside it (the "Editorial desk" direction, chosen 2026-12-19).

   A page used to open with a label — "Invoice" — and nothing else. This
   says what is actually happening on it, in words, before the table does
   it in rows. Every figure here is counted from the same list the table
   draws, so the line and the table can never disagree.

   Nothing is invented. Where a figure cannot honestly be given — a value
   across three currencies, say — it is left out rather than guessed. */
import { fmtMoney, fmtNum, toNumber } from "./format.js";

const plural = (n, one, many) => `${fmtNum(n, 0)} ${n === 1 ? one : many}`;
const sum = (list, of) => list.reduce((t, x) => t + toNumber(of(x)), 0);

/* The containers on one invoice: the list db/050 gave it, or the single
   box the older console wrote, or none at all. */
const containerCount = (fi) => {
  const list = Array.isArray(fi.containers) ? fi.containers.filter((c) => c && c.no) : [];
  if (list.length > 0) return list.length;
  return fi.containerNo ? 1 : 0;
};

/* Only quote a total when every row is in the same currency. Three
   currencies added together is a wrong number, however pretty. */
const oneCurrency = (list, of) => {
  const seen = [...new Set(list.map((x) => of(x)).filter(Boolean))];
  return seen.length === 1 ? seen[0] : "";
};

export function invoiceBrief(invoices = [], openPis = []) {
  const n = invoices.length;
  const waiting = openPis.length;
  const raised = n === 0 ? "Nothing invoiced yet" : `${plural(n, "invoice", "invoices")} raised`;
  const next = waiting === 0 ? "nothing waiting to be invoiced"
    : `${plural(waiting, "proforma", "proformas")} waiting to be invoiced`;
  const figures = [];
  if (n > 0) {
    figures.push({ label: "Invoiced value", value: fmtMoney(sum(invoices, (fi) => fi.taxInvoice && fi.taxInvoice.grandTotal), "INR") });
    figures.push({ label: "Boxes shipped", value: fmtNum(sum(invoices, (fi) => fi.packingList && fi.packingList.totalBoxes), 0) });
    const cons = sum(invoices, containerCount);
    if (cons > 0) figures.push({ label: "Containers", value: fmtNum(cons, 0) });
  }
  return { line: `${raised} · ${next}.`, figures };
}

export function proformaBrief(list = []) {
  const open = list.filter((pi) => !pi.linkedFinalInvoiceId);
  const done = list.length - open.length;
  const line = list.length === 0 ? "No proformas raised yet."
    : `${plural(open.length, "proforma", "proformas")} still open · ${fmtNum(done, 0)} already invoiced.`;
  const figures = [];
  if (open.length > 0) {
    const cur = oneCurrency(open, (pi) => pi.currency);
    if (cur) figures.push({ label: "Open order value", value: fmtMoney(sum(open, (pi) => pi.grandTotal), cur) });
    figures.push({ label: "Boxes on order", value: fmtNum(sum(open, (pi) => pi.totalBoxes), 0) });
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
