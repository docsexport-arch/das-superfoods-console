/* Sales on a world map (2026-12-23).

   The owner: "i want to add an world map graph, and it shows country wise
   sales, also base on sales it shows color effect, more sale more dark...
   if i put arrow on any country on map showing their sales with country
   name".

   Everything here is a pure function, so the shading and the matching can
   be tested without a browser. The drawing is in ui.jsx.

   TWO THINGS THE MAP IS NOT, said here so they are not forgotten:

   1. It is not an equal-area projection. Greenland looks enormous and
      Nigeria looks small; that is the projection, not the sales. The map
      answers WHERE, and the colour answers HOW MUCH. Every figure is also
      in the table underneath, which is what anyone comparing should read.

   2. It does not correct the country on a party. A country we cannot place
      is counted, named and reported — never quietly dropped and never
      guessed at. "Balize" on a party today is a typo for Belize, and the
      map saying so out loud is how it gets fixed. */

import { WORLD_SHAPES, WORLD_POINTS, MAP_WIDTH, MAP_HEIGHT } from "./world-shapes.js";

const clean = (v) => String(v == null ? "" : v).trim();
const key = (v) => clean(v).toLowerCase().replace(/[.']/g, "").replace(/\s+/g, " ");

/* The desk writes a country the short way; the atlas uses the long one.
   These are spellings, not corrections — each one is the same country
   under another name, never a guess at what someone meant. A real typo
   stays unmatched on purpose. */
export const COUNTRY_ALIASES = {
  "usa": "United States of America",
  "us": "United States of America",
  "united states": "United States of America",
  "u s a": "United States of America",
  "uk": "United Kingdom",
  "u k": "United Kingdom",
  "great britain": "United Kingdom",
  "england": "United Kingdom",
  "uae": "United Arab Emirates",
  "u a e": "United Arab Emirates",
  "emirates": "United Arab Emirates",
  "korea": "South Korea",
  "republic of korea": "South Korea",
  "ivory coast": "Côte d'Ivoire",
  "czech republic": "Czechia",
  "holland": "Netherlands",
  "burma": "Myanmar",
  "russia": "Russia",
  "vietnam": "Vietnam",
  "tanzania": "Tanzania",
  "drc": "Dem. Rep. Congo",
  "congo": "Dem. Rep. Congo",
  "bosnia": "Bosnia and Herz.",
  "dominican rep": "Dominican Rep.",
  "south sudan": "S. Sudan",
  "central african republic": "Central African Rep.",
  "equatorial guinea": "Eq. Guinea",
  "solomon islands": "Solomon Is.",
};

const BY_NAME = new Map();
for (const s of WORLD_SHAPES) BY_NAME.set(key(s.name), { kind: "shape", ...s });
for (const p of WORLD_POINTS) BY_NAME.set(key(p.name), { kind: "point", ...p });

/* The atlas entry for a country as the desk spells it, or null. */
export function findCountry(name) {
  const k = key(name);
  if (!k) return null;
  const direct = BY_NAME.get(k);
  if (direct) return direct;
  const alias = COUNTRY_ALIASES[k];
  return alias ? BY_NAME.get(key(alias)) || null : null;
}

/* Five steps, darkest is most. Quantile rather than straight-line: one
   buyer is often several times the next, and on a straight-line scale that
   leaves every other country the same pale wash with nothing to read. The
   legend prints the real range behind each step, so "darker is more" stays
   true without the steps pretending to be evenly spaced in money. */
export const STEPS = 5;

export function shadeScale(values = []) {
  const sorted = values.filter((v) => v > 0).sort((a, b) => a - b);
  if (sorted.length === 0) return { cuts: [], stepOf: () => -1, bands: [] };
  const uniq = [...new Set(sorted)];
  // Fewer distinct figures than steps: one step each, so no two countries
  // share a shade when their sales plainly differ.
  const n = Math.min(STEPS, uniq.length);
  const cuts = [];
  for (let i = 1; i < n; i += 1) cuts.push(uniq[Math.floor((i / n) * uniq.length)]);
  const stepOf = (v) => {
    if (!(v > 0)) return -1;
    let i = 0;
    while (i < cuts.length && v >= cuts[i]) i += 1;
    return i;
  };
  const bands = [];
  for (let i = 0; i < n; i += 1) {
    const from = i === 0 ? uniq[0] : cuts[i - 1];
    const to = i === cuts.length ? uniq[uniq.length - 1] : cuts[i];
    bands.push({ step: i, from, to, last: i === n - 1 });
  }
  return { cuts, stepOf, bands, steps: n };
}

/* Every country with sales, ready to draw: the shape or point to use, the
   figure, the share, and which shade it lands on. Countries we cannot
   place are handed back separately so the page can name them. */
export function mapCountries(rows = []) {
  const by = new Map();
  for (const r of rows) {
    const name = clean(r.country) || "Not given";
    const at = by.get(name) || { name, value: 0, boxes: 0, docs: new Set(), buyers: new Set() };
    at.value += r.value; at.boxes += r.boxes;
    if (r.docId) at.docs.add(r.docId);
    if (r.partyId) at.buyers.add(r.partyId);
    by.set(name, at);
  }
  const all = [...by.values()].map((e) => ({
    name: e.name, value: Math.round(e.value * 100) / 100, boxes: Math.round(e.boxes),
    docs: e.docs.size, buyers: e.buyers.size, place: findCountry(e.name),
  })).sort((a, b) => b.value - a.value || a.name.localeCompare(b.name));

  const total = all.reduce((s, e) => s + e.value, 0);
  const scale = shadeScale(all.map((e) => e.value));
  const placed = [], missing = [];
  for (const e of all) {
    const row = { ...e, share: total ? Math.round((e.value / total) * 1000) / 10 : 0, step: scale.stepOf(e.value) };
    (row.place ? placed : missing).push(row);
  }
  return { all: all.map((e, i) => ({ ...e, share: total ? Math.round((e.value / total) * 1000) / 10 : 0, step: scale.stepOf(e.value) })),
    placed, missing, total: Math.round(total * 100) / 100, scale };
}

/* ZOOM (2026-12-24).

   The owner: "when i zoom in and zoom out map that time, over all page is
   scroling... if i have to zoom and zoom out the map then i put my arrow
   on map area only and able to zoom in and out, in other area beyon map if
   i scroling mouse then over all page is going up and down."

   So the wheel belongs to the map while the pointer is on it, and to the
   page everywhere else. The maths lives here, away from the browser, so
   the limits can be tested without one. */
export const ZOOM_MIN = 1;
export const ZOOM_MAX = 12;
export const WHEEL_STEP = 1.18;
export const AT_REST = { k: 1, tx: 0, ty: 0 };

/* Keep the map covering its frame: panning may not drag the world off and
   leave a band of empty beside it. */
export function settle(v) {
  const k = Math.min(Math.max(v.k, ZOOM_MIN), ZOOM_MAX);
  return {
    k,
    tx: Math.min(0, Math.max(MAP_WIDTH - MAP_WIDTH * k, v.tx)),
    ty: Math.min(0, Math.max(MAP_HEIGHT - MAP_HEIGHT * k, v.ty)),
  };
}

/* Multiply the zoom, holding one spot of the map still underneath it. With
   no spot — the buttons — the middle of the frame stays put. */
export function zoomedTo(view, factor, spot) {
  const kk = Math.min(Math.max(view.k * factor, ZOOM_MIN), ZOOM_MAX);
  const p = spot || { x: MAP_WIDTH / 2, y: MAP_HEIGHT / 2 };
  return settle({
    k: kk,
    tx: p.x - (p.x - view.tx) * (kk / view.k),
    ty: p.y - (p.y - view.ty) * (kk / view.k),
  });
}

export function wheelFactor(deltaY) {
  return deltaY < 0 ? WHEEL_STEP : 1 / WHEEL_STEP;
}

/* Whether the map should claim this wheel turn. It claims it only while
   there is somewhere to go: at the whole world a further zoom-out does
   nothing, and at the limit a further zoom-in does nothing, so the turn is
   left to the page. Otherwise the map is a trap halfway down a long page —
   the reader scrolls, the pointer crosses the map, and everything stops. */
export function takesWheel(view, deltaY) {
  if (!deltaY) return false;
  return deltaY < 0 ? view.k < ZOOM_MAX : view.k > ZOOM_MIN;
}

export { WORLD_SHAPES, WORLD_POINTS, MAP_WIDTH, MAP_HEIGHT };
