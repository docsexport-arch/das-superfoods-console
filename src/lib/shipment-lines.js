/* The lines of a shipment: how one is split between containers, and how a
   split is put back (db/050).

   A proforma line is an ORDER — 2,000 boxes of creamy. A shipment line is
   what actually went into a container: so many boxes, of one batch, in one
   box. One order line therefore becomes two or more shipment lines when the
   goods are stuffed into two containers, which is why the desk's own invoice
   has always shown one product twice with two batch numbers.

   The rule every function here keeps: SPLITTING AND UNSPLITTING NEVER INVENT
   OR LOSE A BOX. Splitting moves boxes from a line to its new piece;
   unsplitting gives them back. So the invoice totals the same before and
   after, and a difference against what was ordered can only ever be
   something the desk typed on purpose.

   These live out here, away from the form, because the arithmetic is the
   part that can go quietly wrong — and out here it can be tested.           */
import { tempId, toNumber } from "./format.js";

// The rupee figures are never carried over: the database works them out from
// the box count on every save, so a copied one would simply be wrong.
const recount = { inrRate: undefined, inrAmount: undefined };

/* Split one line in half. The piece lands directly under the line it came
   from, carrying the same product, HSN, rate and pack; the boxes, the batch,
   the dates and the container are its own. An odd box stays with the line
   above, so the two halves still add up to what the line held. */
export function splitLine(items, id, today) {
  const at = items.findIndex((x) => x.id === id);
  if (at < 0) return items;
  const line = items[at];
  const total = toNumber(line.boxQty);
  const half = Math.floor(total / 2);
  return [
    ...items.slice(0, at),
    { ...line, boxQty: total - half, ...recount },
    {
      ...line, ...recount,
      id: tempId(),
      // Every piece of one split points at the line it all came from, so a
      // piece of a piece is still put back in the right place.
      splitOf: line.splitOf || line.id,
      boxQty: half, batchNo: "", mfgDate: today, expDate: "", containerNo: "",
    },
    ...items.slice(at + 1),
  ];
}

/* Put a split back. The piece's boxes GO BACK to the line they were taken
   from, so that line reads exactly as it did before it was split — which is
   the whole point of undoing. Dropping the piece and leaving its boxes
   behind would quietly shorten the invoice.

   Only a piece can be put back. The proforma's own line is not a piece and
   is returned untouched, because taking it away would invoice less than was
   ordered with nothing on the page to say so. */
export function unsplitLine(items, id) {
  const piece = items.find((x) => x.id === id);
  if (!piece || !piece.splitOf) return items;
  const back = toNumber(piece.boxQty);
  // The line it came from is always still on the form: it is not a piece, so
  // nothing can have taken it away.
  if (!items.some((x) => x.id === piece.splitOf)) return items;
  return items
    .filter((x) => x.id !== id)
    .map((x) => (x.id === piece.splitOf
      ? { ...x, boxQty: toNumber(x.boxQty) + back, ...recount }
      : x));
}

/* The commonest ask of all: half of everything in each container. Every line
   is cut into one piece per container, in container order. The remainder
   goes to the first container, so the boxes still add up exactly. */
export function splitAcross(items, containerNos, today) {
  if (containerNos.length < 2) return items;
  return items.flatMap((line) => {
    const total = toNumber(line.boxQty);
    const each = Math.floor(total / containerNos.length);
    return containerNos.map((no, k) => ({
      ...line, ...recount,
      id: k === 0 ? line.id : tempId(),
      splitOf: k === 0 ? line.splitOf : line.id,
      boxQty: k === 0 ? total - each * (containerNos.length - 1) : each,
      batchNo: k === 0 ? line.batchNo : "",
      mfgDate: k === 0 ? line.mfgDate : today,
      expDate: k === 0 ? line.expDate : "",
      containerNo: no,
    }));
  });
}

/* What was ordered against what is going, one row per product, counted
   across every proforma this one invoice covers. Only the products that do
   not match are returned: a part shipment is a real thing, so the console
   says so rather than stopping the save — but it says so HERE, where it can
   still be fixed, instead of letting it be found on the printed invoice. */
export function boxesShort(items, pis) {
  const ordered = [];
  (pis || []).forEach((q) => (q.items || []).forEach((line) => {
    const name = String(line.name || "").trim();
    if (name === "") return;
    const seen = ordered.find((x) => x.key === name.toLowerCase());
    if (seen) seen.boxes += toNumber(line.boxQty);
    else ordered.push({ key: name.toLowerCase(), name, boxes: toNumber(line.boxQty) });
  }));
  return ordered
    .map((r) => ({
      ...r,
      going: (items || [])
        .filter((it) => String(it.name || "").trim().toLowerCase() === r.key)
        .reduce((n, it) => n + toNumber(it.boxQty), 0),
    }))
    .filter((r) => r.going !== r.boxes);
}
