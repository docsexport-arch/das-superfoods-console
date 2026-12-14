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
 *   extra  — lines of the desk's own, each in one of three places.
 *
 * The format is typed once against the buyer in the party master, copied onto
 * an invoice when it is raised, and kept there — so a reprint years later
 * matches the paper that was sent.
 *
 * To offer a new switch, add one entry to DOC_BLOCKS and honour its id where
 * the block is drawn. Nothing else needs to know.
 */

// What can be switched off. Everything is ON unless the desk says otherwise,
// so every buyer already on file draws exactly as it did before db/040.
export const DOC_BLOCKS = [
  {
    id: "marks",
    title: "Marks & Nos. / Container No.",
    note: "The first column of the line table — the container number and the seals. Switch it off for a buyer whose goods do not travel in a container of ours.",
  },
  {
    id: "batch",
    title: "Batch No. / MFG / Best before",
    note: "The second column of the line table — each product's batch number and its two dates.",
  },
  {
    id: "receipt",
    title: "Pre-carriage and port of receipt",
    note: "The two lines above the port of loading in the Shipment block. The port of loading, the port of discharge and the terms stay.",
  },
];

// Where a line of the desk's own can go. Each place exists on all three
// documents, so a line put there appears on every one of them.
export const DOC_PLACES = [
  { id: "details", title: "With the numbers, top right", note: "Beside the invoice number and the proforma number — where a bank reference belongs." },
  { id: "shipment", title: "In the Shipment block", note: "Under the ports and the terms of delivery." },
  { id: "foot", title: "Under the table, with the weights", note: "Above the bank details and the declaration." },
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
