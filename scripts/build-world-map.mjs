/* Turns the Natural Earth 110m country outlines into a flat list of SVG
   paths this console can draw without fetching anything.
   Run with: node scripts/build-world-map.mjs
   (needs `npm i --no-save world-atlas topojson-client` first — both are
   build-time only and are never shipped.)

   Why the data is committed rather than fetched: the console is used on a
   shipping desk, must work on a bad line, and a map that silently fails to
   load is worse than no map. It also means the shapes never change under
   us — the same countries draw the same way next year.

   Projection is equirectangular, which is what the reference the owner
   sent uses: longitude maps straight to x, latitude straight to y. It is
   not an equal-area projection, so it is used to SHOW WHERE, never to
   compare sizes — the colour carries the value, the shape only says which
   country it is. Antarctica is dropped: no one ships there and it would
   take a quarter of the height. */
import { readFileSync, writeFileSync } from "node:fs";
import { feature } from "topojson-client";

const topo = JSON.parse(readFileSync("node_modules/world-atlas/countries-110m.json", "utf8"));
const geo = feature(topo, topo.objects.countries);

// 360° of longitude across 1000 units; latitude at the same scale, cropped
// to the band people actually live and trade in.
const W = 1000, TOP = 84, BOTTOM = -58;
const S = W / 360;
const H = Math.round((TOP - BOTTOM) * S);
const x = (lon) => Math.round((lon + 180) * S * 10) / 10;
const y = (lat) => Math.round((TOP - lat) * S * 10) / 10;

/* Russia and Fiji straddle the date line, so their outlines contain a
   step from +179° to -179°. Projected straight, that one step draws a line
   clean across the map — the streak you get in every naive world map.

   The fix is to unwrap: walk the ring adding or subtracting a full turn at
   each step so the longitudes run continuously, even past ±180. The ring
   is then whole but hangs off one edge, so it is drawn a second time
   shifted by a turn, which puts the missing piece back on the other edge.
   The SVG viewport crops both. */
function unwrap(coords) {
  const out = [];
  let turn = 0;
  for (let i = 0; i < coords.length; i += 1) {
    const [lon, lat] = coords[i];
    if (i > 0) {
      const step = lon + turn - out[i - 1][0];
      if (step > 180) turn -= 360;
      else if (step < -180) turn += 360;
    }
    out.push([lon + turn, lat]);
  }
  return out;
}

/* Ring to path, dropping points that land on the same tenth of a unit as
   the one before: at this size they are the same pixel, and keeping them
   would double the file for nothing anyone can see. */
function ring(coords, shift) {
  let out = "", lastX = null, lastY = null, n = 0;
  for (const [lon, lat] of coords) {
    const px = x(lon + shift), py = y(lat);
    if (px === lastX && py === lastY) continue;
    out += `${n === 0 ? "M" : "L"}${px} ${py}`;
    lastX = px; lastY = py; n += 1;
  }
  return n >= 3 ? `${out}Z` : "";
}

/* Where to write a country's name once the map is zoomed in far enough
   to hold it, and how much room there is to write it in.

   The anchor is the centroid of the country's BIGGEST piece, not the
   average of all its points: Norway's average falls in the sea between
   its islands, and Indonesia's lands in the ocean. The biggest piece is
   also the one a reader is looking at. The width is that piece's bounding
   box, which is what decides whether a name fits. */
function anchorOf(geometry) {
  const polys = geometry.type === "Polygon" ? [geometry.coordinates]
    : geometry.type === "MultiPolygon" ? geometry.coordinates : [];
  let best = null;
  for (const poly of polys) {
    const pts = unwrap(poly[0] || []).map(([lon, lat]) => [x(lon), y(lat)]);
    if (pts.length < 3) continue;
    let a2 = 0, cx = 0, cy = 0;
    let lo = Infinity, hi = -Infinity, top = Infinity, bot = -Infinity;
    for (let i = 0; i < pts.length; i += 1) {
      const [x1, y1] = pts[i], [x2, y2] = pts[(i + 1) % pts.length];
      const cross = x1 * y2 - x2 * y1;
      a2 += cross; cx += (x1 + x2) * cross; cy += (y1 + y2) * cross;
      if (x1 < lo) lo = x1; if (x1 > hi) hi = x1;
      if (y1 < top) top = y1; if (y1 > bot) bot = y1;
    }
    const area = Math.abs(a2 / 2);
    if (!area || !best || area > best.area) {
      best = { area, cx: cx / (3 * a2), cy: cy / (3 * a2), w: hi - lo, h: bot - top };
    }
  }
  if (!best) return null;
  // Russia's main piece is unwrapped past the edge; bring it back on.
  let cx = best.cx;
  while (cx < 0) cx += W;
  while (cx > W) cx -= W;
  return { cx: Math.round(cx * 10) / 10, cy: Math.round(best.cy * 10) / 10,
    w: Math.round(best.w * 10) / 10, h: Math.round(best.h * 10) / 10 };
}

function pathOf(geometry) {
  const polys = geometry.type === "Polygon" ? [geometry.coordinates]
    : geometry.type === "MultiPolygon" ? geometry.coordinates : [];
  let d = "";
  for (const poly of polys) for (const r of poly) {
    const u = unwrap(r);
    d += ring(u, 0);
    const lons = u.map((p) => p[0]);
    // Hangs off an edge: put the missing piece back on the other one.
    if (Math.max(...lons) > 180) d += ring(u, -360);
    if (Math.min(...lons) < -180) d += ring(u, 360);
  }
  return d;
}

const shapes = [];
for (const f of geo.features) {
  const name = (f.properties && f.properties.name) || "";
  if (!name || name === "Antarctica") continue;
  const d = pathOf(f.geometry);
  if (!d) continue;
  const at = anchorOf(f.geometry);
  if (!at) continue;
  shapes.push({ id: String(f.id || ""), name, d, ...at });
}
shapes.sort((a, b) => a.name.localeCompare(b.name));

/* The 110m outlines drop the small island nations — Mauritius, Singapore,
   Bahrain, Malta — and we ship to some of them. Rather than carry a much
   heavier outline set for a handful of dots, every country the outlines
   lack gets a point from the 50m set, drawn as a marker. A dot is also the
   honest mark for a country too small to see at this scale. */
const fine = JSON.parse(readFileSync("node_modules/world-atlas/countries-50m.json", "utf8"));
const fineGeo = feature(fine, fine.objects.countries);
const have = new Set(shapes.map((s) => s.name));
const points = [];
for (const f2 of fineGeo.features) {
  const name = (f2.properties && f2.properties.name) || "";
  if (!name || have.has(name) || name === "Antarctica") continue;
  const polys = f2.geometry.type === "Polygon" ? [f2.geometry.coordinates]
    : f2.geometry.type === "MultiPolygon" ? f2.geometry.coordinates : [];
  let sx = 0, sy = 0, n = 0;
  for (const poly of polys) for (const [lon, lat] of poly[0] || []) { sx += lon; sy += lat; n += 1; }
  if (!n) continue;
  points.push({ name, x: Math.round(x(sx / n) * 10) / 10, y: Math.round(y(sy / n) * 10) / 10 });
}
points.sort((a, b) => a.name.localeCompare(b.name));

const body = shapes.map((s) =>
  `  { id: ${JSON.stringify(s.id)}, name: ${JSON.stringify(s.name)}, cx: ${s.cx}, cy: ${s.cy}, w: ${s.w}, h: ${s.h}, d: ${JSON.stringify(s.d)} },`).join("\n");

writeFileSync("src/lib/world-shapes.js", `/* Country outlines, generated — do not edit by hand.
   Built by scripts/build-world-map.mjs from Natural Earth 110m via the
   world-atlas package (public domain). Equirectangular, longitude straight
   to x and latitude straight to y, cropped to the band people trade in.
   Antarctica is left out.

   Committed rather than fetched so the map works on a bad line and the
   shapes never change under us. The projection is not equal-area: it says
   WHERE a country is, never how big it is. Colour carries the value.

   cx/cy is where to write the country's name, and w/h is how much room
   there is to write it in — both taken from the country's biggest piece,
   so the label never lands in the sea between a country's islands. */
export const MAP_WIDTH = ${W};
export const MAP_HEIGHT = ${H};
export const WORLD_SHAPES = [
${body}
];
/* Countries too small to outline at this scale, drawn as a marker instead. */
export const WORLD_POINTS = [
${points.map((p) => `  { name: ${JSON.stringify(p.name)}, x: ${p.x}, y: ${p.y} },`).join("\n")}
];
`, "utf8");

console.log(`${shapes.length} outlines + ${points.length} points, ${(Buffer.byteLength(body) / 1024).toFixed(0)} KB of path data`);
