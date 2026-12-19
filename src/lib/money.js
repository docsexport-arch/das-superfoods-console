// The shipment money rule (decisions/002), mirrored from the database so the
// form can PREVIEW what the server will compute. The server's figure is the
// one that is saved — public.create_shipment() does this same arithmetic and
// tests/money.test.js pins this mirror to numbers the database produced.
//
//   · Line amounts, freight and other charges are in the proforma's currency.
//   · The export invoice is always INR: a USD proforma converts at the
//     exchange rate entered for the shipment, LINE BY LINE (db/031), so the
//     printed lines add up to the taxable value. IGST applies to that figure.
//     There is no round off anywhere (db/030): every figure stands at 2 decimals.
//   · The commercial invoice is in the currency chosen for the shipment.
//   · A proforma sold FOB and shipped CIF/CFR can have the freight folded
//     INTO the rates (db/033) instead of charged beside them.
import { toNumber } from "./format.js";

const round2 = (n) => Math.round((n + Number.EPSILON) * 100) / 100;
const flag = (v) => v === true || ["true", "t", "yes", "y", "1"].includes(String(v === undefined || v === null ? "" : v).toLowerCase());
const given = (v) => v !== undefined && v !== null && v !== "";

/* Freight folded into the rate (db/033, spec 5), mirrored from the database
   line for line so the form can show what the server will store.

     freight %  = freight ÷ the value of the lines carrying it
     new rate   = FOB rate × (1 + freight %), to 2 decimals

   Every carrying line rises by the same percentage, so two pack sizes of one
   product keep their ratio. At most three lines carry it: all of them when
   there are three or fewer, else the three biggest by value — unless the desk
   has ticked its own, which always wins. A rate typed by hand wins over the
   worked-out one (spec 5.6), and nothing is rounded off to make the total come
   out: `diff` is the few cents the rounding leaves, shown and never corrected. */
export function freightIntoRate({ items, freight, freightInRate }) {
  const list = (items || []).map((it, i) => ({
    i, id: it.id,
    name: it.name || "",
    boxes: toNumber(it.boxQty),
    // The rate before any freight. On a shipment being edited it is the stored
    // fobRate; on a fresh one the proforma's own rate.
    fob: toNumber(given(it.fobRate) ? it.fobRate : it.rate),
    marked: flag(it.freightApplied),
    typed: toNumber(it.rateTyped),
  }));
  const amount = (l, rate) => round2(l.boxes * rate);
  const off = list.map((l) => ({ ...l, chosen: false, pct: 0, perBox: 0, rate: l.fob, amount: amount(l, l.fob) }));
  if (!freightInRate) return { lines: off, pct: 0, chosenValue: 0, fobTotal: round2(sum(off)), total: round2(sum(off)), diff: 0, tooMany: false };

  const marked = list.filter((l) => l.marked).length;
  let chosen;
  if (marked > 0) chosen = list.map((l) => l.marked);
  else if (list.length <= 3) chosen = list.map(() => true);
  else {
    const top = [...list]
      .sort((p, q) => q.boxes * q.fob - p.boxes * p.fob || p.i - q.i)
      .slice(0, 3)
      .map((l) => l.i);
    chosen = list.map((l) => top.includes(l.i));
  }
  const chosenValue = list.reduce((t, l, i) => t + (chosen[i] ? l.boxes * l.fob : 0), 0);
  const pct = chosenValue > 0 ? toNumber(freight) / chosenValue : 0;
  const lines = list.map((l, i) => {
    const rate = l.typed > 0 ? round2(l.typed) : chosen[i] ? round2(l.fob * (1 + pct)) : l.fob;
    return { ...l, chosen: chosen[i], pct: chosen[i] ? pct : 0, rate, perBox: round2(rate - l.fob), amount: amount(l, rate) };
  });
  const fobTotal = round2(list.reduce((t, l) => t + l.boxes * l.fob, 0));
  const total = round2(sum(lines));
  return { lines, pct, chosenValue: round2(chosenValue), fobTotal, total,
    diff: round2(total - (fobTotal + toNumber(freight))), tooMany: marked > 3 };
}

const sum = (lines) => lines.reduce((t, l) => t + l.boxes * l.rate, 0);

export function shipmentTotals({ items, type, currency, exchangeRate, gstPercent, freight, otherAdj, commercialCurrency, freightInRate }) {
  const international = type === "international";
  const rate = currency === "INR" ? 1 : toNumber(exchangeRate);
  // Freight into the rate is for export invoices alone; a domestic line is
  // priced at its MRP either way.
  const inRate = Boolean(freightInRate) && international;
  const spread = freightIntoRate({ items, freight, freightInRate: inRate });
  let boxes = 0, packs = 0, net = 0, gross = 0, base = 0, inrBase = 0;
  (items || []).forEach((it, i) => {
    const qty = toNumber(it.boxQty);
    boxes += qty;
    packs += qty * toNumber(it.packsPerBox);
    net += qty * toNumber(it.netWt);
    gross += qty * toNumber(it.grossWt);
    const price = international ? spread.lines[i].rate : toNumber(it.mrp);
    base += qty * price;
    // The rupee figures of a line, exactly as the database stores them
    // (db/031): the rate at the exchange rate to 2 decimals, then the boxes.
    inrBase += round2(qty * round2(price * rate));
  });
  // With the freight inside the rates it is already in the lines; charging it
  // again beside them would charge it twice (db/033).
  const charged = inRate ? 0 : toNumber(freight);
  const docTotal = round2(base + charged + toNumber(otherAdj));
  // The export invoice is taxed on the lines AS PRINTED plus the charges
  // beside them — not on the document total at the rate (db/031).
  const inrTotal = round2(inrBase + (charged + toNumber(otherAdj)) * rate);
  const gst = round2(inrTotal * toNumber(gstPercent) / 100);
  const comCurrency = commercialCurrency || currency;
  let commercialTotal = docTotal;
  if (comCurrency !== currency) commercialTotal = comCurrency === "INR" ? inrTotal : (rate > 0 ? round2(docTotal / rate) : 0);
  return {
    boxes, packs, net, gross,
    // The freight preview: screen only, never printed (spec 5.5).
    freightInRate: inRate, freightLines: spread.lines, freightPct: spread.pct,
    freightChosenValue: spread.chosenValue, fobTotal: spread.fobTotal,
    fobPlusFreight: round2(spread.fobTotal + toNumber(freight)),
    freightDiff: spread.diff, freightTooMany: spread.tooMany,
    docTotal, inrTotal, gst,
    grandTotal: round2(inrTotal + gst),
    commercialTotal, commercialCurrency: comCurrency,
    needsExchangeRate: currency !== "INR" && !(rate > 0),
  };
}

export function quotationTotals({ items, country, igst, igstRate }) {
  const total = round2((items || []).reduce((s, it) => s + toNumber(it.boxQty) * toNumber(it.boxRate), 0));
  const domestic = String(country || "").trim().toLowerCase() === "india";
  const rate = domestic && igst ? toNumber(igstRate) : 0;
  const tax = round2(total * rate / 100);
  return { total, tax, grand: round2(total + tax), domestic };
}

export function chargeRows(charges) {
  // A row counts once it has a name or an amount; an empty pair is still
  // being typed and is left out of every figure.
  return (charges || []).filter((c) => c && (String(c.label || "").trim() !== "" || toNumber(c.amount) !== 0));
}

export function chargesTotal(charges) {
  return round2(chargeRows(charges).reduce((sum, c) => sum + toNumber(c.amount), 0));
}

/* The proforma's charges, carried onto the invoice form (2026-12-19).
   The owner raised a proforma for Romco SRL with freight of 4,950 and a
   deduction of 1,316.25 for a short shipment, then found the invoice form
   opening at zero — the figures had to be looked up and retyped.

   A proforma keeps a free list of charges, each a label and an amount. The
   invoice keeps a cruder pair: one freight box and one other-charge box with
   a reason. So the list is folded into that pair: anything called freight is
   freight, everything else is added together under its own labels. Negative
   amounts are deductions and carry their sign.

   Nothing is invented and nothing is lost — the two figures always add up to
   the proforma's own charges total, which is asserted in the tests. */
export function chargesForShipment(charges) {
  const rows = chargeRows(charges);
  const isFreight = (c) => /freight/i.test(String(c.label || ""));
  const freight = round2(rows.filter(isFreight).reduce((s, c) => s + toNumber(c.amount), 0));
  const rest = rows.filter((c) => !isFreight(c));
  return {
    freight,
    otherAdj: round2(rest.reduce((s, c) => s + toNumber(c.amount), 0)),
    otherReason: rest.map((c) => String(c.label || "").trim()).filter(Boolean).join(" · "),
  };
}

export function proformaTotals({ items, type, taxRate, charges }) {
  const international = type === "international";
  let boxes = 0, total = 0, taxable = 0, units = 0;
  for (const it of items || []) {
    const qty = toNumber(it.boxQty);
    boxes += qty;
    units += qty * toNumber(it.packsPerBox);
    total += qty * toNumber(it.rate);
    taxable += qty * toNumber(it.mrp);
  }
  total = round2(total); taxable = round2(taxable);
  const tax = international ? 0 : round2(taxable * toNumber(taxRate) / 100);
  // Other charges come after the goods — and after the tax: a charge typed
  // here is not taxed (db/037, decisions/067).
  const extra = chargesTotal(charges);
  const goods = international ? total : round2(taxable + tax);
  return { boxes, units, total, taxable, tax, charges: extra, goods, grand: round2(goods + extra) };
}
