/* The sales map (2026-12-23).

   The owner: "i want to add an world map graph, and it shows country wise
   sales, also base on sales it shows color effect, more sale more dark...
   if i put arrow on any country on map showing their sales with country
   name".

   What these tests hold still:
   - a country the desk spells its own way still finds its place;
   - a country that is simply WRONG is never quietly corrected;
   - the shading gets darker as the money gets bigger, in both themes;
   - no country's outline draws a line across the ocean. */
import React from "react";
import { describe, it, expect } from "vitest";
import { renderToString } from "react-dom/server";
import { readFileSync } from "node:fs";
import { findCountry, shadeScale, mapCountries, COUNTRY_ALIASES, ZOOM_MIN, ZOOM_MAX, AT_REST, settle, zoomedTo, wheelFactor, takesWheel } from "../src/lib/world-map.js";
import { WORLD_SHAPES, WORLD_POINTS, MAP_WIDTH, MAP_HEIGHT } from "../src/lib/world-shapes.js";
import { WorldMap, MapKey } from "../src/ui.jsx";
import { fmtMoney } from "../src/lib/format.js";

const draw = (el) => renderToString(el);

describe("placing a country", () => {
  it("finds the ones the desk actually ships to", () => {
    for (const name of ["Canada", "Chile", "Nepal", "Qatar", "Romania", "Somalia",
      "South Africa", "South Korea", "Philippines", "Saudi Arabia", "Mauritius", "India"]) {
      expect(findCountry(name), name).toBeTruthy();
    }
  });

  /* The desk writes the short name. These are the same country under
     another name, never a guess at what someone meant. */
  it("reads the short names the desk writes", () => {
    expect(findCountry("USA").name).toBe("United States of America");
    expect(findCountry("UK").name).toBe("United Kingdom");
    expect(findCountry("UAE").name).toBe("United Arab Emirates");
    expect(findCountry("uk").name).toBe("United Kingdom");
    expect(findCountry("  U.K.  ").name).toBe("United Kingdom");
  });

  /* "Balize" is on a party today. The map must NOT read it as Belize:
     a figure quietly moved to the wrong country is worse than a figure
     the page admits it cannot place. */
  it("refuses to guess at a misspelling", () => {
    expect(findCountry("Balize")).toBeNull();
    expect(findCountry("Untied Kingdom")).toBeNull();
    expect(findCountry("")).toBeNull();
    expect(findCountry(null)).toBeNull();
  });

  it("every alias points at a country that exists", () => {
    for (const [from, to] of Object.entries(COUNTRY_ALIASES)) {
      expect(findCountry(to), `${from} -> ${to}`).toBeTruthy();
    }
  });

  /* The small island nations are not in the outline set — they would be
     a pixel. They get a marker instead, and must still be findable. */
  it("the islands too small to outline still have a place", () => {
    const m = findCountry("Mauritius");
    expect(m.kind).toBe("point");
    expect(typeof m.x).toBe("number");
    expect(m.x).toBeGreaterThan(0);
    expect(m.x).toBeLessThan(MAP_WIDTH);
    expect(m.y).toBeGreaterThan(0);
    expect(m.y).toBeLessThan(MAP_HEIGHT);
  });
});

describe("how dark a country goes", () => {
  it("more money lands on a higher step", () => {
    const s = shadeScale([100, 500, 1000, 5000, 20000, 90000]);
    expect(s.stepOf(100)).toBeLessThan(s.stepOf(90000));
    let last = -1;
    for (const v of [100, 500, 1000, 5000, 20000, 90000]) {
      expect(s.stepOf(v)).toBeGreaterThanOrEqual(last);
      last = s.stepOf(v);
    }
    expect(s.stepOf(90000)).toBe(4);
  });

  it("nothing sold is not a step at all", () => {
    const s = shadeScale([10, 20, 30]);
    expect(s.stepOf(0)).toBe(-1);
    expect(s.stepOf(-5)).toBe(-1);
  });

  /* One buyer is often several times the next. On a straight-line scale
     that leaves every other country the same pale wash, so the steps are
     quantile — and the key prints the real money behind each one. */
  it("one giant country does not wash out the rest", () => {
    const s = shadeScale([5000, 9000, 12000, 18000, 900000]);
    const steps = [5000, 9000, 12000, 18000, 900000].map(s.stepOf);
    expect(new Set(steps).size).toBeGreaterThan(2);
    expect(steps[4]).toBe(4);
  });

  it("fewer countries than steps means a step each, not a tie", () => {
    const s = shadeScale([100, 900]);
    expect(s.stepOf(100)).not.toBe(s.stepOf(900));
    expect(s.bands.length).toBe(2);
  });

  it("no sales anywhere is not a crash", () => {
    const s = shadeScale([]);
    expect(s.bands).toEqual([]);
    expect(s.stepOf(10)).toBe(-1);
  });

  it("the key prints the money behind every step", () => {
    const s = shadeScale([5000, 9000, 12000, 18000, 90000]);
    expect(s.bands[s.bands.length - 1].last).toBe(true);
    for (const b of s.bands) expect(b.to).toBeGreaterThanOrEqual(b.from);
  });
});

describe("gathering the countries", () => {
  const rows = [
    { country: "USA", value: 1000, boxes: 10, docId: "a", partyId: "p1" },
    { country: "USA", value: 500, boxes: 5, docId: "a", partyId: "p1" },
    { country: "UK", value: 300, boxes: 3, docId: "b", partyId: "p2" },
    { country: "Balize", value: 200, boxes: 2, docId: "c", partyId: "p3" },
  ];

  it("adds a country up across its documents and buyers", () => {
    const m = mapCountries(rows);
    const usa = m.all.find((c) => c.name === "USA");
    expect(usa.value).toBe(1500);
    expect(usa.boxes).toBe(15);
    expect(usa.docs).toBe(1);
    expect(usa.buyers).toBe(1);
    expect(m.total).toBe(2000);
  });

  /* A country we cannot place is COUNTED and NAMED, never dropped. The
     totals on the page must not quietly disagree with the map. */
  it("counts what it cannot place, and says which", () => {
    const m = mapCountries(rows);
    expect(m.missing.map((c) => c.name)).toEqual(["Balize"]);
    expect(m.placed.map((c) => c.name)).toEqual(["USA", "UK"]);
    expect(m.total).toBe(2000);
    expect(m.placed.reduce((s, c) => s + c.value, 0) + m.missing.reduce((s, c) => s + c.value, 0)).toBe(2000);
  });

  it("shares are of everything, placed or not", () => {
    const m = mapCountries(rows);
    expect(m.all.find((c) => c.name === "USA").share).toBe(75);
    expect(m.all.find((c) => c.name === "Balize").share).toBe(10);
  });

  it("a party with no country is named, not blank", () => {
    const m = mapCountries([{ country: "", value: 50, boxes: 1 }]);
    expect(m.all[0].name).toBe("Not given");
    expect(m.missing.length).toBe(1);
  });

  it("biggest first", () => {
    const m = mapCountries(rows);
    expect(m.all[0].name).toBe("USA");
  });
});

describe("the outlines themselves", () => {
  it("covers the world without Antarctica", () => {
    expect(WORLD_SHAPES.length).toBeGreaterThan(150);
    expect(WORLD_SHAPES.find((s) => s.name === "Antarctica")).toBeUndefined();
    expect(WORLD_POINTS.find((p) => p.name === "Antarctica")).toBeUndefined();
  });

  /* Russia and Fiji straddle the date line. Projected naively, their
     outlines draw a line clean across the map — the streak in every bad
     world map. No single step may cross a third of the width. */
  it("no outline draws a line across the ocean", () => {
    const limit = MAP_WIDTH / 3;
    for (const s of WORLD_SHAPES) {
      for (const run of s.d.split("M").slice(1)) {
        const xs = run.replace("Z", "").split("L").map((p) => Number(p.trim().split(" ")[0]));
        for (let i = 1; i < xs.length; i += 1) {
          const jump = Math.abs(xs[i] - xs[i - 1]);
          expect(jump, `${s.name} jumps ${jump.toFixed(0)}`).toBeLessThan(limit);
        }
      }
    }
  });

  it("every shape is a closed path with a name", () => {
    for (const s of WORLD_SHAPES) {
      expect(s.name, "a shape with no name").toBeTruthy();
      expect(s.d.startsWith("M"), s.name).toBe(true);
      expect(s.d.endsWith("Z"), s.name).toBe(true);
    }
  });

  it("the frame is the shape of the world, not a square", () => {
    expect(MAP_WIDTH).toBe(1000);
    // 360° across, cropped to the band people trade in.
    expect(MAP_HEIGHT).toBeGreaterThan(300);
    expect(MAP_HEIGHT).toBeLessThan(MAP_WIDTH);
  });
});

describe("drawing it", () => {
  const countries = mapCountries([
    { country: "USA", value: 44198, boxes: 2009, docId: "a", partyId: "p1" },
    { country: "Mauritius", value: 9394, boxes: 427, docId: "b", partyId: "p2" },
  ]).placed;
  const map = <WorldMap countries={countries} money={fmtMoney} currency="USD" />;

  // Counted by their fill, not by <path>: the zoom buttons are icons, and
  // icons are paths too.
  const outlines = (html) => (html.match(/fill="var\(--map-[0-4b]/g) || []).length;

  it("draws every country, shaded or plain", () => {
    const html = draw(map);
    expect(outlines(html)).toBeGreaterThanOrEqual(WORLD_SHAPES.length);
    expect(html).toContain("var(--map-blank)");
  });

  /* The card used to be cleared by the FRAME's mouseleave. The frame
     includes the ocean, so moving the pointer off a country and into the
     sea left the last country's figures sitting on screen — which is what
     the owner saw: "my arrow is any where and still showing canada data".

     Handlers do not survive renderToString, so this reads the source: the
     shape of the fix is the fix. Anything that can put the card up must be
     able to take it down, and the frame must not be the one doing it. */
  it("every country that shows a card also takes it away", () => {
    const src = readFileSync(new URL("../src/ui.jsx", import.meta.url), "utf8");
    const from = src.indexOf("export function WorldMap");
    const to = src.indexOf("export function MapKey");
    expect(from).toBeGreaterThan(0);
    expect(to).toBeGreaterThan(from);
    const body = src.slice(from, to);
    const puts = (body.match(/onMouseMove=/g) || []).length;
    const takes = (body.match(/onMouseLeave=/g) || []).length;
    expect(puts).toBeGreaterThan(0);
    expect(takes).toBe(puts);
    // The frame is the ocean too, so it is never the one clearing it.
    expect(body).not.toMatch(/<div className="relative" ref=\{boxRef\}[^>]*onMouseLeave/);
  });

  /* Focus is the keyboard's pointer: it must put the card up and take it
     down just the same. */
  it("the keyboard puts the card up and takes it down too", () => {
    const src = readFileSync(new URL("../src/ui.jsx", import.meta.url), "utf8");
    const body = src.slice(src.indexOf("export function WorldMap"), src.indexOf("export function MapKey"));
    expect((body.match(/onBlur=/g) || []).length).toBe((body.match(/onFocus=/g) || []).length);
  });

  /* 2026-12-24. The owner: "when i zoom in and zoom out map that time, over
     all page is scroling". React attaches wheel at the page root as a
     PASSIVE listener, so the preventDefault() in a React onWheel handler is
     ignored and the page scrolls away underneath the zoom. The only cure is
     a listener of our own with passive: false — so the test is that the
     React prop is gone and the hand-bound listener is there. */
  it("claims the wheel with a listener of its own, not React's passive one", () => {
    const src = readFileSync(new URL("../src/ui.jsx", import.meta.url), "utf8");
    const body = src.slice(src.indexOf("export function WorldMap"), src.indexOf("export function MapKey"));
    expect(body).not.toMatch(/onWheel=\{/);
    expect(body).toMatch(/addEventListener\("wheel", onWheel, \{ passive: false \}\)/);
    expect(body).toMatch(/removeEventListener\("wheel", onWheel\)/);
    // Bound to the map itself, so the wheel elsewhere on the page is untouched.
    expect(body).toMatch(/const el = svgRef\.current;/);
  });

  /* The wheel must not be swallowed when the map cannot act on it, or the
     map becomes a trap: the reader scrolls down a long page, the pointer
     crosses the map, and the page stops dead. */
  describe("the wheel is claimed only while there is somewhere to go", () => {
    it("zooms in while there is room to zoom in", () => {
      expect(takesWheel({ k: 1, tx: 0, ty: 0 }, -120)).toBe(true);
      expect(takesWheel({ k: 6, tx: 0, ty: 0 }, -120)).toBe(true);
    });

    it("lets the page scroll up once the map is as close as it goes", () => {
      expect(takesWheel({ k: ZOOM_MAX, tx: 0, ty: 0 }, -120)).toBe(false);
    });

    it("lets the page scroll down at the whole world", () => {
      expect(takesWheel(AT_REST, 120)).toBe(false);
    });

    it("zooms out while the map is still zoomed in", () => {
      expect(takesWheel({ k: 2, tx: 0, ty: 0 }, 120)).toBe(true);
    });

    it("ignores a turn of nothing, as a sideways trackpad swipe reports", () => {
      expect(takesWheel({ k: 4, tx: 0, ty: 0 }, 0)).toBe(false);
    });
  });

  describe("the zoom maths", () => {
    it("reads the wheel direction the way every other map does", () => {
      expect(wheelFactor(-120)).toBeGreaterThan(1);   // away from you: closer in
      expect(wheelFactor(120)).toBeLessThan(1);
    });

    it("never goes past its limits however hard the wheel is turned", () => {
      let v = AT_REST;
      for (let i = 0; i < 80; i += 1) v = zoomedTo(v, wheelFactor(-120), null);
      expect(v.k).toBe(ZOOM_MAX);
      for (let i = 0; i < 200; i += 1) v = zoomedTo(v, wheelFactor(120), null);
      expect(v.k).toBe(ZOOM_MIN);
    });

    it("holds the pointed-at spot still while the zoom changes", () => {
      const spot = { x: 300, y: 120 };
      const v = zoomedTo(AT_REST, 2, spot);
      // The map unit under the pointer must still be under the pointer.
      expect(spot.x * v.k + v.tx).toBeCloseTo(spot.x, 6);
      expect(spot.y * v.k + v.ty).toBeCloseTo(spot.y, 6);
    });

    it("comes back to the whole world square in its frame", () => {
      const v = zoomedTo(zoomedTo(AT_REST, 4, { x: 900, y: 40 }), 1 / 4, null);
      expect(v).toEqual(AT_REST);
    });

    it("never leaves a band of empty beside the world", () => {
      const v = settle({ k: 3, tx: 500, ty: 500 });
      expect(v.tx).toBe(0);
      expect(v.ty).toBe(0);
      const far = settle({ k: 3, tx: -99999, ty: -99999 });
      expect(far.tx).toBe(MAP_WIDTH - MAP_WIDTH * 3);
      expect(far.ty).toBe(MAP_HEIGHT - MAP_HEIGHT * 3);
    });
  });

  it("the map can be zoomed without a wheel or a trackpad", () => {
    const html = draw(map);
    expect(html).toContain('aria-label="Zoom in"');
    expect(html).toContain('aria-label="Zoom out"');
    expect(html).toContain('aria-label="Whole world"');
  });

  /* Zoomed out, the buttons that would do nothing are plainly disabled
     rather than quietly doing nothing. */
  it("zoom out is disabled at the whole world", () => {
    const html = draw(map);
    expect(html).toMatch(/aria-label="Zoom out"[^>]*disabled/);
    expect(html).toMatch(/aria-label="Whole world"[^>]*disabled/);
    expect(html).not.toMatch(/aria-label="Zoom in"[^>]*disabled/);
  });

  /* At the whole world almost nothing has room for its name; the map must
     not open as a wall of text. The names arrive as you zoom in. */
  it("holds its names back until there is room for them", () => {
    const html = draw(map);
    expect(html).not.toContain(">Belize<");
    expect(html).not.toContain(">Qatar<");
  });

  it("an island too small to outline gets a marker", () => {
    expect(draw(map)).toContain("<circle");
  });

  /* Pointing is no use on a phone or to a keyboard, so every country we
     sell to is also a button with its figure in its name. */
  it("a country with sales can be reached without a mouse", () => {
    const html = draw(map);
    expect(html).toContain('aria-label="USA: $44,198.00"');
    expect(html).toContain('tabindex="0"');
    expect(html).toContain('role="button"');
  });

  it("a country with no sales is not a button", () => {
    const html = draw(map);
    // One button per selling country (USA) plus the island marker. The
    // zoom controls are real <button>s, so they carry no role.
    expect((html.match(/role="button"/g) || []).length).toBe(2);
  });

  it("the whole map says what it shows, for a screen reader", () => {
    expect(draw(map)).toContain("Sales by country. USA $44,198.00");
  });

  it("an empty desk draws a plain map, not a broken one", () => {
    const html = draw(<WorldMap countries={[]} money={fmtMoney} currency="USD" />);
    expect(html).toContain("No sales to place on the map");
    expect(html).not.toContain('role="button"');
  });

  /* On paper the ramp runs light to dark; on the dark theme it runs dark
     to bright, because a dark fill on a dark page recedes and the biggest
     market would be the hardest thing to see. "Less" and "More" are true
     of both, where "darker is more" would be a lie in one of them. */
  it("the key says Less and More, never 'darker'", () => {
    const html = draw(<MapKey scale={mapCountries([
      { country: "USA", value: 44198, boxes: 1 }, { country: "UK", value: 9394, boxes: 1 },
    ]).scale} money={fmtMoney} currency="USD" />);
    expect(html).toContain("Less");
    expect(html).toContain("More");
    expect(html).toContain("No sales");
    expect(html.toLowerCase()).not.toContain("darker");
  });

  it("the key prints the money behind each shade", () => {
    const html = draw(<MapKey scale={mapCountries([
      { country: "USA", value: 44198, boxes: 1 }, { country: "UK", value: 9394, boxes: 1 },
    ]).scale} money={fmtMoney} currency="USD" />);
    expect(html).toContain("K");
    expect(html).toContain("+");
  });

  it("the map wears tokens, never a colour of its own", () => {
    const src = readFileSync(new URL("../src/lib/world-map.js", import.meta.url), "utf8");
    expect(src).not.toMatch(/#[0-9a-f]{6}/i);
    expect(draw(map)).not.toMatch(/fill="#/i);
  });
});

/* The ramp only reads as an order if its lightness moves one way. This is
   what makes it legible in grey, in print, and to a colour-blind reader —
   so it is pinned, not left to a later eye. */
describe("the shades themselves", () => {
  const css = readFileSync(new URL("../src/tokens.css", import.meta.url), "utf8");
  const lum = (hex) => {
    const c = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
      .map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
    return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
  };
  const rampIn = (block) => [0, 1, 2, 3, 4].map((i) => {
    const m = block.match(new RegExp(`--map-${i}:\\s*(#[0-9A-Fa-f]{6})`));
    expect(m, `--map-${i} is missing`).toBeTruthy();
    return m[1];
  });
  const [dark, light] = (() => {
    const at = css.indexOf('[data-theme="light"]');
    expect(at).toBeGreaterThan(0);
    return [css.slice(0, at), css.slice(at)];
  })();

  it("on paper the ramp gets steadily darker", () => {
    const l = rampIn(light).map(lum);
    for (let i = 1; i < l.length; i += 1) expect(l[i], `step ${i}`).toBeLessThan(l[i - 1]);
  });

  it("on the dark theme it gets steadily brighter", () => {
    const l = rampIn(dark).map(lum);
    for (let i = 1; i < l.length; i += 1) expect(l[i], `step ${i}`).toBeGreaterThan(l[i - 1]);
  });

  /* The darkest step on paper carries white text on top of it. */
  it("the strongest shade can be written on", () => {
    const top = lum(rampIn(light)[4]);
    expect((1.05) / (top + 0.05)).toBeGreaterThan(4.5);
  });

  it("every step is its own shade, in both themes", () => {
    for (const block of [light, dark]) expect(new Set(rampIn(block)).size).toBe(5);
  });
});
