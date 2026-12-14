/* The shape a buyer's documents take (db/040).
 *
 * Buyers do not all want the same page. One under a letter of credit wants no
 * batch column, no container or seal, no port of receipt — and wants four
 * lines of its own that nobody else needs. Writing a buyer's name into the
 * document builder does not scale: the next buyer wants something else again.
 *
 * So the shape is data, not code, and it comes in exactly two kinds:
 *
 *   hide   — blocks the console already draws, switched off by name;
 *   extra  — lines of the desk's own, each in one place on the page.
 *
 * The format is typed once against the buyer in the party master, copied onto
 * an invoice when it is raised, and kept there — so a reprint years later
 * matches the paper that was sent.
 *
 * To offer a new switch, add one entry to DOC_BLOCKS and honour its id where
 * the block is drawn. Nothing else needs to know.
 */

/* What can be switched off. Everything is ON unless the desk says otherwise,
   so every buyer already on file draws exactly as it did before db/040.

   db/043: the first three were the three one Nepal buyer needed. These twelve
   are what the documents actually HAVE that a buyer might not want — read off
   shipment-docs.js, not guessed. The goods and the box count stay: a line
   table with no goods and no count is not an invoice.

   `group` only sorts them on the screen. To offer a new switch, add an entry
   here and honour its id where the block is drawn; nothing else needs to know. */
export const DOC_BLOCKS = [
  // ---- the columns of the line table
  {
    id: "marks", group: "In the line table",
    title: "Marks & Nos. / Container No.",
    note: "The first column — the container number, the customs and line seals, the vehicle. Leave it off for a buyer whose goods do not travel in a container of ours.",
  },
  {
    id: "batch", group: "In the line table",
    title: "Batch No. / MFG / Best before",
    note: "Each product's batch number and its two dates.",
  },
  {
    id: "hsn", group: "In the line table",
    title: "HSN Code",
    note: "The tariff code against each product. Customs in some countries do not want ours.",
  },
  {
    id: "packing", group: "In the line table",
    title: "Packing",
    note: "How each product is packed — the column, not the carton count, which stays.",
  },
  {
    id: "perbox", group: "In the line table",
    title: "Weight of a box, under each product",
    note: "The \"NET Wt. … Gr wt …\" line printed under each product's name. The product name itself stays, and so do the totals.",
  },
  // ---- the Shipment block, top right of the page
  {
    id: "receipt", group: "In the Shipment block",
    title: "Pre-carriage and port of receipt",
    note: "The two lines above the port of loading. The port of loading, the port of discharge and the terms of delivery stay.",
  },
  {
    id: "payment", group: "In the Shipment block",
    title: "Payment terms",
    note: "The payment wording carried over from the proforma, or typed on the invoice.",
  },
  // ---- blocks of the page
  {
    id: "consignee", group: "Elsewhere on the page",
    title: "Consignee",
    note: "The whole consignee block under the buyer. Leave it off only for a buyer who is also the consignee and says so.",
  },
  {
    id: "weights", group: "Elsewhere on the page",
    title: "Net and gross weight, under the table",
    note: "The two bold lines under the line table. The packing list's carton count stays, and so does any line of your own put there.",
  },
  {
    id: "words", group: "Elsewhere on the page",
    title: "Amount in words",
    note: "The italic line that spells the total out. The packing list never had one.",
  },
  {
    id: "bank", group: "Elsewhere on the page",
    title: "Bank details for transfer",
    note: "The whole boxed block at the foot. The signature beside it stays.",
  },
  {
    id: "declaration", group: "Elsewhere on the page",
    title: "Declaration",
    note: "The grey wording above the bank block, and the packing list's returnable-packing note.",
  },
];

// The parts of the page the switches are grouped under, in the order the
// panel shows them. Drawn from DOC_BLOCKS so the two can never drift.
export const DOC_GROUPS = [...new Set(DOC_BLOCKS.map((b) => b.group))];

/* Where a line of the desk's own can go. Each place exists on all three
   documents, so a line put there appears on every one of them.

   db/043: nine places, one for each part of the page, after the owner asked
   for "heading, in shipment, In table, below table and all as per invoice
   section". A line inside the goods table itself is not offered: it would
   have to fit the columns and be counted in the totals, which is a product,
   not a note. "As a row under the table" is the honest version of that. */
export const DOC_PLACES = [
  { id: "head", title: "Under the company name, top left", note: "Below the address and the GSTIN — where a licence or a registration goes." },
  { id: "details", title: "With the numbers, top right", note: "Beside the invoice number and the proforma number — where a bank reference belongs." },
  { id: "buyer", title: "In the Buyer block", note: "Under the buyer's name and address." },
  { id: "consignee", title: "In the Consignee block", note: "Under the consignee. Nothing shows here if the consignee block is left off." },
  { id: "shipment", title: "In the Shipment block", note: "Under the ports and the terms of delivery." },
  { id: "table", title: "As a row under the table", note: "A full-width row below the totals, inside the line table's own border." },
  { id: "foot", title: "Under the table, with the weights", note: "Above the amount in words and the declaration." },
  { id: "bank", title: "In the bank details block", note: "Under the account and the Swift code. Nothing shows here if the bank block is left off." },
  { id: "declaration", title: "With the declaration, at the foot", note: "After the declaration wording, above the bank block." },
];

// A line with a heading and nothing typed under it is ASKED on every invoice
// drawn in this shape (db/042). Left unanswered there too, the document
// prints a rule for the desk to fill in by hand after it comes off the
// printer — which is what db/040 always did.
export const FILL_IN = "______________________";

const knownBlock = (id) => DOC_BLOCKS.some((b) => b.id === id);
const knownPlace = (id) => DOC_PLACES.some((p) => p.id === id);

/* Anything unrecognised is dropped rather than refused — the same rule the
   database keeps. A browser that has never heard of a block simply draws it. */
export function docFormat(raw) {
  const f = raw && typeof raw === "object" ? raw : {};
  return {
    hide: (Array.isArray(f.hide) ? f.hide : []).filter(knownBlock),
    extra: (Array.isArray(f.extra) ? f.extra : [])
      .map((e) => ({
        label: String((e && e.label) || "").trim(),
        value: String((e && e.value) || "").trim(),
        place: (e && e.place) || "details",
      }))
      .filter((e) => (e.label || e.value) && knownPlace(e.place))
      .slice(0, 10),
  };
}

export const EMPTY_FORMAT = { hide: [], extra: [] };

// True when a format is the plain one — nothing hidden, nothing added. The
// forms show this as "the usual documents".
export const isPlain = (fmt) => !fmt.hide.length && !fmt.extra.length;

export const hides = (fmt, id) => fmt.hide.includes(id);
export const extrasAt = (fmt, place) => fmt.extra.filter((e) => e.place === place);

/* The lines this shape asks for on every invoice (db/042): the ones with a
   heading and nothing typed under them. A line that already says something
   says it on every invoice, so there is nothing to ask. */
export const asked = (fmt) => fmt.extra.filter((e) => e.label && !e.value);

/* The answers given on one invoice, by the heading they were asked under.
   Anything unrecognised is dropped, as everywhere else. */
export function docFills(raw) {
  const f = raw && typeof raw === "object" && !Array.isArray(raw) ? raw : {};
  const out = {};
  for (const [k, v] of Object.entries(f)) {
    const key = String(k).trim();
    const value = String(v == null ? "" : v).trim();
    if (key && value && Object.keys(out).length < 10) out[key] = value.slice(0, 60);
  }
  return out;
}

// A line as a heading and what follows it, for the two-column blocks. What
// follows is this invoice's answer, else the shape's own words, else a rule.
export const extraPair = (e, fills = {}) =>
  [e.label, e.label ? (fills[e.label] || e.value || FILL_IN) : e.value];
// …and as one piece of text, for the blocks that are a list of lines.
export const extraText = (e, fills) => extraPair(e, fills).filter(Boolean).join(" ");

// How one line will print, for the preview beside it in the shape editor.
export const extraPreview = (e) => extraText(docFormat({ extra: [{ ...e, place: "details" }] }).extra[0] || { label: "", value: "" });
