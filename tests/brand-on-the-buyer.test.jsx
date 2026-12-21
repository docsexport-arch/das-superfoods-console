// Whose brand a buyer sells under (db/054, 2026-12-21).
//
// The owner: "add one cell in live link for Brand name, And fill the name
// from directly, from already data you have, then i will check all name is
// okay, if not then i will change it my self."
//
// Analytics has to answer "Pintola against private label" and nothing on
// file could. It cannot be derived either: the word Pintola only ever
// appears inside a SAP item name, and those prefixes mix brands (Netra,
// Spar, Cozina) with DESTINATIONS (Dubai, Nepal, Mauritius). "Dubai Classic
// PB" says where the goods went, not whose brand it is.
//
// Class prevented: the brand being guessed from a product name at read time
// and quietly producing a wrong split; and an older screen that does not
// know the box wiping a brand the owner has corrected by hand.
//
// Every buyer and brand below is made up.
import React from "react";
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { renderToString } from "react-dom/server";
import { AppCtx, PartyForm, ProductRows } from "../src/app.jsx";
import { partyFromRow } from "../src/lib/db.js";
import { emptyStore } from "../src/lib/db.js";
import { PARTY_KEYS } from "../src/lib/payloads.js";
import { EXPECTED_MIGRATION } from "../src/lib/migrations.js";
import { brandOf, brandsInUse, splitByBrand } from "../src/lib/brand.js";

const sql = readFileSync("db/054_whose_brand_it_is.sql", "utf8").replace(/\r\n/g, "\n");
const user = { id: "u1", name: "Desk", email: "d@e.com", sections: null };
const store = { ...emptyStore(), parties: [
  { id: "p1", buyerName: "Harlow Bay Trading Ltd", brand: "Harlow" },
  { id: "p2", buyerName: "Northgate Foods Ltd", brand: "Pintola" },
  { id: "p3", buyerName: "Rendic Hermanos SA", brand: "Pintola" },
  { id: "p4", buyerName: "Ambleside Imports", brand: "" },
] };
const draw = (props) => renderToString(
  <AppCtx.Provider value={{ store, user, loading: false, refresh: async () => {}, isAdmin: true, can: () => true }}>
    <PartyForm tab="international" onSave={() => {}} onCancel={() => {}} {...props} />
  </AppCtx.Provider>);

describe("the brand box", () => {
  it("sits on the party form and is saved with the party", () => {
    expect(draw()).toContain("Brand");
    expect(PARTY_KEYS).toContain("brand");
  });

  it("offers brands already in use, each once, and never a blank one", () => {
    const html = draw();
    const opts = [...html.matchAll(/<option value="([^"]*)"\s*\/?>/g)].map((m) => m[1]);
    expect(opts).toContain("Harlow");
    expect(opts.filter((v) => v === "Pintola")).toHaveLength(1);
    expect(opts).not.toContain("");
  });

  it("a new party starts blank — the brand is typed, never guessed", () => {
    // The box is drawn and empty: nothing is inferred from a product name.
    expect(draw()).toContain('list="known-brands" value=""');
  });

  it("a party read back shows the brand it holds", () => {
    const row = { id: "p9", type: "international", buyer_name: "Harlow Bay Trading Ltd",
      country: "Romania", currency: "USD", brand: "Harlow" };
    expect(partyFromRow(row).brand).toBe("Harlow");
    // A party saved before the column existed reads as empty, not undefined.
    expect(partyFromRow({ ...row, brand: undefined }).brand).toBe("");
  });
});

describe("db/054 itself", () => {
  it("is claimed in the ledger and the console expects it", () => {
    expect(sql).toContain("insert into public.app_schema_migrations (id, name) values (54,");
    expect(EXPECTED_MIGRATION).toBeGreaterThanOrEqual(54);
  });

  /* The db/021 rule: a save that does not carry the key leaves the value
     alone. Without it, any older screen would blank a corrected brand. */
  it("a save without the key leaves the brand alone", () => {
    expect(sql).toContain("brand = case when p ? ''brand'' then btrim(coalesce(p ->> ''brand'', '''')) else brand end");
  });

  /* The backfill is a guess the owner checks, so it is built to be cautious:
     a party whose lines start with a product word is left BLANK rather than
     labelled "Classic". A wrong brand hides; an empty one asks to be filled. */
  it("the backfill refuses to label a product word as a brand", () => {
    expect(sql).toMatch(/lower\(split_part\(btrim\(pp\.sap_item_name\), ' ', 1\)\) in \(select w from prod\) then ''/);
    expect(sql).toContain("'classic','all','all-natural','organic','chocolate'");
  });

  it("the backfill only ever fills a brand that is empty", () => {
    expect(sql).toContain("and p.brand = ''");
  });

  it("every anchored rewrite is proved before it is run", () => {
    expect(sql.match(/raise exception 'anchor \d not found'/g)).toHaveLength(3);
  });
});

/* db/055 — a buyer who sells under two brands. The owner, checking the
   db/054 backfill: "Food Mill - Puregro, Bakeroo (food mill has two
   brands)". The line carries a brand only when it disagrees with the
   buyer's, so correcting the buyer's one box still moves every ordinary
   line with it.

   Class prevented: a second brand forcing the buyer's own box to read
   "Puregro · Bakeroo", which no chart could group on; and a line's blank
   brand being read as a brand called "" rather than as the buyer's. */
describe("a buyer with two brands", () => {
  const sql55 = readFileSync("db/055_a_buyer_with_two_brands.sql", "utf8").replace(/\r\n/g, "\n");
  const party = { brand: "Puregro" };

  it("a line follows the buyer unless it says otherwise", () => {
    expect(brandOf({ brand: "" }, party)).toBe("Puregro");
    expect(brandOf({}, party)).toBe("Puregro");
    expect(brandOf({ brand: "   " }, party)).toBe("Puregro");
    expect(brandOf({ brand: "Bakeroo" }, party)).toBe("Bakeroo");
  });

  it("nothing anywhere gives an empty answer rather than a blank", () => {
    expect(brandOf({}, { brand: "" })).toBe("");
    expect(brandOf(null, null)).toBe("");
    expect(brandOf(undefined, undefined)).toBe("");
  });

  it("the suggestions gather brands from the buyers and from the lines", () => {
    expect(brandsInUse([
      { brand: "Puregro", products: [{ brand: "Bakeroo" }, { brand: "" }] },
      { brand: "Pintola", products: [{ brand: "Pintola" }] },
      { brand: "", products: [] },
    ])).toEqual(["Bakeroo", "Pintola", "Puregro"]);
  });

  it("splits sales by the brand each line actually sells under", () => {
    expect(splitByBrand([
      { brand: "", value: 4000 },
      { brand: "Bakeroo", value: 1500 },
      { brand: "", value: 2000 },
      { brand: "Bakeroo", value: 500 },
    ], party)).toEqual([
      { brand: "Puregro", value: 6000 },
      { brand: "Bakeroo", value: 2000 },
    ]);
  });

  it("a line under no brand at all is named, not dropped", () => {
    expect(splitByBrand([{ brand: "", value: 100 }], { brand: "" }))
      .toEqual([{ brand: "Unnamed", value: 100 }]);
  });

  /* The backfill only touched lines that plainly disagreed with their buyer
     AND sat under a buyer with more than one real prefix on file. Anything
     less certain was left blank for the owner. */
  it("the backfill only filled a line under a buyer that has two brands", () => {
    expect(sql55).toContain("having count(distinct prefix) > 1");
    expect(sql55).toContain("g.prefix is distinct from g.party_brand");
    expect(sql55).toContain("and pp.brand = ''");
  });

  it("a line sent without the key keeps the brand it has", () => {
    expect(sql55).toContain("brand = case when e ? ''brand'' then btrim(coalesce(e ->> ''brand'', '''')) else pp.brand end");
  });

  it("is claimed in the ledger and every rewrite is proved first", () => {
    expect(sql55).toContain("insert into public.app_schema_migrations (id, name) values (55,");
    expect(sql55.match(/raise exception 'anchor \d not found'/g)).toHaveLength(3);
    expect(EXPECTED_MIGRATION).toBeGreaterThanOrEqual(55);
  });

  it("the line box offers the buyer's brand as its placeholder", () => {
    const html = renderToString(
      <AppCtx.Provider value={{ store, user, loading: false, refresh: async () => {}, isAdmin: true, can: () => true }}>
        <ProductRows products={[{ id: "l1", name: "Creamy 340g", brand: "" }]} setProducts={() => {}} mode="international" partyBrand="Puregro" />
      </AppCtx.Provider>);
    expect(html).toContain('aria-label="Brand"');
    expect(html).toContain('placeholder="Puregro"');
    expect(html).toContain("Only if this line is not Puregro");
  });
});
