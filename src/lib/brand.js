/* Whose brand a thing sells under (db/054, db/055).

   Analytics has to answer "Pintola against private label", and nothing on
   file could. It cannot be read off a product name either: the word Pintola
   only ever appears inside a SAP item name, and those prefixes mix brands
   (Netra, Spar, Cozina, Bakeroo) with destinations (Dubai, Nepal,
   Mauritius). "Dubai Classic PB" says where the goods went, not whose brand
   it is. So the brand is held, not guessed.

   It lives in two places and the rule between them is one line: the buyer
   carries the brand, and a product line carries one only when it disagrees.
   Food Mill is why — the owner, 2026-12-21: "Food Mill - Puregro, Bakeroo
   (food mill has two brands)". Blank on a line is the normal case, so
   correcting the buyer's one box still moves every ordinary line with it. */

const clean = (v) => String(v == null ? "" : v).trim();

/* What this line actually sells under. The line wins where it has an answer
   of its own; otherwise the buyer's. */
export function brandOf(line, party) {
  return clean(line && line.brand) || clean(party && party.brand);
}

/* Every brand on file, each once, in alphabetical order — what the boxes
   offer back as you type, so one brand never ends up spelled two ways. */
export function brandsInUse(parties = []) {
  const seen = new Set();
  for (const p of parties) {
    const b = clean(p && p.brand);
    if (b) seen.add(b);
    for (const line of (p && p.products) || []) {
      const lb = clean(line && line.brand);
      if (lb) seen.add(lb);
    }
  }
  return [...seen].sort((a, b) => a.localeCompare(b));
}

/* Sales split by brand, for the analytics page. Values are only ever added
   together within one currency — the caller does that filtering, because
   dollars and rupees must never land in the same total. */
export function splitByBrand(lines = [], party = null) {
  const by = new Map();
  for (const line of lines) {
    const b = brandOf(line, party) || "Unnamed";
    by.set(b, (by.get(b) || 0) + Number(line && line.value || 0));
  }
  return [...by.entries()]
    .map(([brand, value]) => ({ brand, value: Math.round(value * 100) / 100 }))
    .sort((a, b) => b.value - a.value || a.brand.localeCompare(b.brand));
}
