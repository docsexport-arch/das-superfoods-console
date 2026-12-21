// A product line describes its pack (db/020, decisions/023): the product name
// on its own, then the weight of one piece with its unit, pieces per box, and
// a secondary name. Class prevented: two packs of one product that cannot be
// told apart; "1 kg" coming back as 1000 g, or as 1 g; the weight of a piece
// confused with the weight of a box; a secondary name typed but never saved.
import React from "react";
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { renderToString } from "react-dom/server";
import { AppCtx, PartyForm, ProformaForm } from "../src/app.jsx";
import { emptyStore, partyFromRow, draftFromRow } from "../src/lib/db.js";
import { gramsFromWeight, weightFromGrams, packWeightText, packLabel } from "../src/lib/format.js";
import { PARTY_PRODUCT_KEYS, RPC_CONTRACT, pick } from "../src/lib/payloads.js";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const sql = readFileSync(join(ROOT, "db", "020_product_pack_and_secondary_name.sql"), "utf8").replace(/\r\n/g, "\n");
const saveParty = /create or replace function public\.save_party\([\s\S]*?\n\$\$;/.exec(sql)[0];
const appSource = readFileSync(join(ROOT, "src", "app.jsx"), "utf8");

// The owner's own example: one product, two packs.
const productRow = (id, over = {}) => ({ id, name: "High Protein Oats Dark Chocolate", hsn: "19041090", rate: 24, mrp: 3000, net_wt: 8, gross_wt: 8.6,
  packs_per_box: 20, weight_per_pack_g: 400, pack_weight_unit: "g", secondary_name: "High protein oats 400gm*20 pcs", weight_unit: "kg", ...over });
const rows = [
  productRow("11111111-1111-4111-8111-111111111111"),
  productRow("11111111-1111-4111-8111-111111111112", { packs_per_box: 10, weight_per_pack_g: 1000, pack_weight_unit: "kg", secondary_name: "High protein oats 1kg*10 pcs", net_wt: 10, gross_wt: 10.7 }),
  productRow("11111111-1111-4111-8111-111111111113", { name: "Old Line", packs_per_box: 6, weight_per_pack_g: 0, pack_weight_unit: undefined, secondary_name: undefined }),
];
const partyOf = (type) => partyFromRow({
  id: "22222222-2222-4222-8222-222222222222", type, buyer_name: "Sample Buyer", buyer_address: "", consignee_name: "", consignee_address: "", consignee_options: [],
  alt_buyers: [], country: "X", currency: type === "domestic" ? "INR" : "USD", shipment_term: "", payment_term: "", conditions: "",
}, rows);

const admin = { id: "u1", name: "Sai Admin", email: "docs.export@dasfoodindia.com", role: "admin", active: true, sections: [] };
const draw = (node, parties = []) => renderToString(
  <AppCtx.Provider value={{ store: { ...emptyStore(), parties, users: [admin] }, user: admin, loading: false, refresh: async () => {}, isAdmin: true, can: () => true }}>
    {node}
  </AppCtx.Provider>).replace(/<!-- -->/g, "");
// One card per product, so a value can be tied to the product it sits beside.
const rowsOf = (html) => html.split('role="group" aria-label="Product ').slice(1);
// The visible labels inside one card, in the order they are laid out.
// A Field's label text sits in a span of its own inside the label's row,
// beside the round "!" when the box has one (decisions/065).
const labelsIn = (card) => [...card.matchAll(/<span class="[^"]*\bmb-2\b[^"]*">(?:<span>)?([^<]*)<\/span>/g)].map((m) => m[1]);
const packOf = (row) => ({
  name: (/aria-label="Primary product name"[^>]*value="([^"]*)"/.exec(row) || [])[1],
  weight: (/aria-label="Weight of one piece"[^>]*value="([^"]*)"/.exec(row) || [])[1],
  unit: (/aria-label="Unit for the weight of one piece"[\s\S]*?<option value="(g|kg|mt)" selected="">/.exec(row) || [])[1],
  pieces: (/aria-label="Pieces per box"[^>]*value="([^"]*)"/.exec(row) || [])[1],
  secondary: (/aria-label="Secondary name"[^>]*value="([^"]*)"/.exec(row) || [])[1],
});

describe("the weight of one piece", () => {
  it("is kept in grams whatever unit it was typed in", () => {
    expect(gramsFromWeight(400, "g")).toBe(400);
    expect(gramsFromWeight(1, "kg")).toBe(1000);
    expect(gramsFromWeight("0.5", "kg")).toBe(500);
    expect(gramsFromWeight(1, "mt")).toBe(1000000);
    expect(gramsFromWeight("", "kg")).toBe(0);
  });

  it("and reads back in the unit it was typed in — 1 kg is 1 kg, not 1000 g", () => {
    expect(weightFromGrams(1000, "kg")).toBe(1);
    expect(weightFromGrams(400, "g")).toBe(400);
    expect(weightFromGrams(500, "kg")).toBe(0.5);
    for (const unit of ["g", "kg", "mt"]) {
      for (const typed of [1, 2.5, 20, 340, 400, 750, 1000]) expect(weightFromGrams(gramsFromWeight(typed, unit), unit), `${typed} ${unit}`).toBe(typed);
    }
  });

  it("in words: 400 g, 1 kg — and nothing when none is given", () => {
    expect(packWeightText(400, "g")).toBe("400 g");
    expect(packWeightText(1000, "kg")).toBe("1 kg");
    expect(packWeightText(1000000, "mt")).toBe("1 MT");
    for (const none of [0, "", null, undefined]) expect(packWeightText(none, "g")).toBe("");
  });
});

describe("telling two packs of one product apart", () => {
  const party = partyOf("international");

  it("the product name is the same on both lines; the pack is held beside it", () => {
    expect(party.products.slice(0, 2).map((p) => [p.name, p.weightPerPackG, p.packWeightUnit, p.packsPerBox, p.secondaryName])).toEqual([
      ["High Protein Oats Dark Chocolate", 400, "g", 20, "High protein oats 400gm*20 pcs"],
      ["High Protein Oats Dark Chocolate", 1000, "kg", 10, "High protein oats 1kg*10 pcs"],
    ]);
  });

  it("a line saved before any of this reads as no pack weight, in grams, with no secondary name", () => {
    expect(party.products[2]).toMatchObject({ name: "Old Line", weightPerPackG: 0, packWeightUnit: "g", secondaryName: "" });
  });

  // The owner's party master holds secondary names typed out in full
  // ("All-Natural Peanut Butter Crunchy 340g x 12 Jar"). The packing column of
  // a document stands beside the product's name, so it says the pack alone
  // (decisions/054).
  it("says the pack, not the product's name over again", () => {
    const of = (name, secondaryName) => packLabel({ name, secondaryName, weightPerPackG: 340, packWeightUnit: "g", packsPerBox: 12 });
    expect(of("All-Natural Peanut Butter Crunchy", "All-Natural Peanut Butter Crunchy 340g x 12 Jar")).toBe("340g x 12 Jar");
    expect(of("High Protein Muesli Dark Chocolate", "High Protein Muesli Dark Chocolate 400g x 20 PCS")).toBe("400g x 20 PCS");
    // typed with a stray double space, or a dash between
    expect(of("Chocolate Peanut Butter Creamy", "Chocolate peanut Butter Creamy 340g x  12 Jar")).toBe("340g x 12 Jar");
    expect(of("CK Peanut Butter Creamy", "CK Peanut Butter Creamy — 1kg x 6 Jar")).toBe("1kg x 6 Jar");
    // the name and nothing else says nothing new: the pack in words is used
    expect(of("All-Natural Peanut Butter Creamy", "All-Natural Peanut Butter Creamy")).toBe("340 g × 12");
    // a secondary name that is not the product's name is kept whole
    expect(of("High Protein Oats Dark Chocolate", "High protein oats 400gm*20 pcs")).toBe("High protein oats 400gm*20 pcs");
  });

  it("the label for a line is its secondary name, or failing that its pack in words", () => {
    expect(packLabel(party.products[0])).toBe("High protein oats 400gm*20 pcs");
    expect(packLabel({ weightPerPackG: 1000, packWeightUnit: "kg", packsPerBox: 10 })).toBe("1 kg × 10");
    expect(packLabel({ secondaryName: "   ", weightPerPackG: 400, packWeightUnit: "g", packsPerBox: 20 })).toBe("400 g × 20");
    expect(packLabel(party.products[2])).toBe("");
    expect(packLabel(null)).toBe("");
  });
});

describe("the product rows on the party form", () => {
  for (const tab of ["international", "domestic"]) {
    it(`a ${tab === "domestic" ? "private-label / India" : "international"} party reads its product line in bands, the SAP code first`, () => {
      const heads = labelsIn(rowsOf(draw(<PartyForm tab={tab} initial={partyOf(tab)} onSave={() => {}} onCancel={() => {}} />))[0]);
      // The card opens with the code the desk reconciles against, then the
      // names a document prints.
      expect(heads.slice(0, 6)).toEqual(["SAP code", "SAP item name", "Primary product name",
        "Secondary name", "HSN", tab === "international" ? "Rate / box" : "MRP / box"]);
      // Then the pack, then what the box weighs and how long it keeps.
      expect(heads.slice(6, 10)).toEqual(["Weight", "Unit", "Pieces per box", "Packing type"]);
      expect(heads.slice(10, 14)).toEqual(["Net wt / box", "Gross wt / box", "Box wt unit", "Shelf life"]);
      // Then where it sits in the range, and the jar — its type before what it
      // is made of.
      // db/055 put Brand at the foot of the range band — blank on a line
      // means the buyer's own brand, which is the normal case.
      expect(heads.slice(14)).toEqual(["Segment", "Category", "Sub-category", "Brand", "Jar type", "Material of jar"]);
      // db/049: the carton is no longer one box with a label — it is three
      // under a legend, which "the carton, in three" below pins.
      expect(heads).not.toContain("Box size");
      expect(heads).not.toContain("Packs / box");
      expect(heads).not.toContain("SAP item code");
      expect(heads).not.toContain("Product");
      // Every band is named, so no box stands on its own.
      for (const band of ["What this line is called", "How it is packed",
                          "What the box weighs, and how long it keeps",
                          "Where it sits in the range", "The jar"]) {
        expect(rowsOf(draw(<PartyForm tab={tab} initial={partyOf(tab)} onSave={() => {}} onCancel={() => {}} />))[0], band).toContain(band);
      }
    });
  }

  it("shows the owner's example exactly as it would be typed", () => {
    const r = rowsOf(draw(<PartyForm tab="international" initial={partyOf("international")} onSave={() => {}} onCancel={() => {}} />));
    expect(packOf(r[0])).toEqual({ name: "High Protein Oats Dark Chocolate", weight: "400", unit: "g", pieces: "20", secondary: "High protein oats 400gm*20 pcs" });
    expect(packOf(r[1])).toEqual({ name: "High Protein Oats Dark Chocolate", weight: "1", unit: "kg", pieces: "10", secondary: "High protein oats 1kg*10 pcs" });
  });

  it("a line with no pack weight shows an empty box, not a zero", () => {
    const r = rowsOf(draw(<PartyForm tab="international" initial={partyOf("international")} onSave={() => {}} onCancel={() => {}} />));
    expect(packOf(r[2])).toEqual({ name: "Old Line", weight: "", unit: "g", pieces: "6", secondary: "" });
  });

  it("the unit of a piece offers g, kg and MT, and is separate from the unit of the box weights", () => {
    const r = rowsOf(draw(<PartyForm tab="international" initial={partyOf("international")} onSave={() => {}} onCancel={() => {}} />));
    const piece = r[1].slice(r[1].indexOf('aria-label="Unit for the weight of one piece"'), r[1].indexOf('aria-label="Pieces per box"'));
    expect([...piece.matchAll(/<option value="(g|kg|mt)"[^>]*>([^<]*)<\/option>/g)].map((m) => m[2])).toEqual(["g", "kg", "MT"]);
    // This line's pieces are in kg AND its box weights are in kg — each from its own choice.
    expect(/aria-label="Box weight unit"[\s\S]*?<option value="(g|kg|mt)" selected="">/.exec(r[0])[1]).toBe("kg");
    expect(packOf(r[0]).unit).toBe("g");
  });

  it("a new product line starts with an empty pack: no weight, grams, no secondary name", () => {
    expect(appSource).toMatch(/const add = \(\) => setProducts\(\[\.\.\.products, \{ id: tempId\(\), name: "", secondaryName: "", packWtIn: "", packWeightUnit: "g",/);
  });

  it("a draft brings the pack back as it was left; one saved before packs existed opens with an empty one", () => {
    const draft = (products) => draftFromRow({ id: "d", kind: "party", title: "t", saved_by: "x", updated_at: "2026-10-08T06:40:00Z", payload: { tab: "international", f: { buyerName: "Half Done" }, products, conditions: [""] } });
    const now = rowsOf(draw(<PartyForm tab="international" draft={draft([{ id: "t1", name: "Oats", packWtIn: "0.75", packWeightUnit: "kg", packsPerBox: 12, secondaryName: "Oats 750g*12", netWtIn: "9", grossWtIn: "9.6", weightUnit: "kg" }])} onSave={() => {}} onSaveDraft={() => {}} onCancel={() => {}} />));
    expect(packOf(now[0])).toEqual({ name: "Oats", weight: "0.75", unit: "kg", pieces: "12", secondary: "Oats 750g*12" });
    const before = rowsOf(draw(<PartyForm tab="international" draft={draft([{ id: "t1", name: "Oats", netWtIn: "9", grossWtIn: "9.6", weightUnit: "kg", packsPerBox: 12 }])} onSave={() => {}} onSaveDraft={() => {}} onCancel={() => {}} />));
    expect(packOf(before[0])).toEqual({ name: "Oats", weight: "", unit: "g", pieces: "12", secondary: "" });
  });
});

describe("saving the pack", () => {
  it("the weight of a piece goes as grams, converted from its own unit, with the unit and the secondary name beside it", () => {
    expect(appSource).toMatch(/packWeightUnit: weightUnitOf\(p\.packWeightUnit\), weightPerPackG: gramsFromWeight\(packWtIn, p\.packWeightUnit\),/);
    expect(appSource).toMatch(/secondaryName: String\(p\.secondaryName \|\| ""\)\.trim\(\),/);
    for (const k of ["secondaryName", "packWeightUnit", "weightPerPackG", "packsPerBox"]) {
      expect(PARTY_PRODUCT_KEYS).toContain(k);
      expect(RPC_CONTRACT.save_party).toContain(k);
    }
    // The as-typed box is the form's own and is never sent.
    expect(PARTY_PRODUCT_KEYS).not.toContain("packWtIn");
    expect(pick({ name: "Oats", weightPerPackG: 1000, packWeightUnit: "kg", packsPerBox: 10, secondaryName: "Oats 1kg*10", packWtIn: "1" }, PARTY_PRODUCT_KEYS))
      .toEqual({ name: "Oats", weightPerPackG: 1000, packWeightUnit: "kg", packsPerBox: 10, secondaryName: "Oats 1kg*10" });
  });

  it("the weight of a piece is converted by the piece's unit, never by the box's", () => {
    // Class: 1 kg pieces in a box weighed in grams being stored as 1 g.
    expect(appSource).not.toMatch(/gramsFromWeight\(packWtIn, p\.weightUnit\)/);
    expect(appSource).not.toMatch(/kgFromWeight\((netWtIn|grossWtIn), p\.packWeightUnit\)/);
  });

  it("the database reads both new fields on a new line and on an edited one, and keeps them when an older page does not send them", () => {
    expect(saveParty).toContain("btrim(coalesce(e ->> 'secondaryName', '')), coalesce(nullif(e ->> 'packWeightUnit', ''), 'g')");
    expect(saveParty).toMatch(/secondary_name = case when e \? 'secondaryName' then btrim\(coalesce\(e ->> 'secondaryName', ''\)\) else pp\.secondary_name end/);
    expect(saveParty).toMatch(/pack_weight_unit = case when e \? 'packWeightUnit' then e ->> 'packWeightUnit' else pp\.pack_weight_unit end/);
  });

  it("the database stores the grams it is sent, and allows the same product name on more than one line", () => {
    expect(saveParty).toContain("weight_per_pack_g = public._num(e ->> 'weightPerPackG', 'Weight per pack')");
    expect(saveParty).not.toMatch(/packWeightUnit[^\n]*\*|\* ?1000|\/ ?1000/);
    expect(sql).not.toMatch(/unique[^;]*\(party_id, name\)/i);
    expect(sql).toMatch(/check \(pack_weight_unit in \('g', 'kg', 'mt'\)\)/);
  });

  it("the rest of save_party is untouched: box-weight unit, shelf life, other names, access check", () => {
    expect(saveParty).toContain("else pp.weight_unit end");
    expect(saveParty).toContain("else pp.shelf_life_unit end");
    expect(saveParty).toContain("alt_buyers = case when p ? 'altBuyers' then v_alt else alt_buyers end");
    expect(saveParty).toContain("has_access('parties')");
  });
});

describe("raising a proforma for a party with two packs of one product", () => {
  const html = draw(<ProformaForm type="international" onSave={() => {}} onSaveDraft={() => {}} onCancel={() => {}} />, [partyOf("international")]);
  const picker = html.slice(html.indexOf("+ Add product from the party master"));

  it("the product picker tells the two packs apart", () => {
    expect(picker).toContain("High Protein Oats Dark Chocolate — High protein oats 400gm*20 pcs</option>");
    expect(picker).toContain("High Protein Oats Dark Chocolate — High protein oats 1kg*10 pcs</option>");
    // A product with no pack described is listed by its name alone.
    expect(picker).toContain(">Old Line</option>");
  });

  it("a line carries its pack along, so the proforma knows which one it is", () => {
    expect(appSource).toMatch(/secondaryName: p\.secondaryName \|\| "", packWeightUnit: weightUnitOf\(p\.packWeightUnit\),/);
  });
});

// A value the master file carries but this list has not heard of. Class
// prevented: opening a party and saving it quietly blanking a packing type,
// because a <select> cannot show what is not among its options.
describe("a packing type the list does not know", () => {
  it("stays on offer, and selected, instead of falling back to —", () => {
    const party = partyOf("international");
    const odd = { ...party, products: party.products.map((p, i) => (i === 0 ? { ...p, packingType: "Pouch" } : p)) };
    const card = rowsOf(draw(<PartyForm tab="international" initial={odd} onSave={() => {}} onCancel={() => {}} />))[0];
    const picker = card.slice(card.indexOf('aria-label="Packing type"'));
    expect(picker.slice(0, picker.indexOf("</select>"))).toMatch(/<option value="Pouch" selected="">Pouch<\/option>/);
    // The ones we do know are still there, and listed once each.
    for (const t of ["Box", "Tray"]) {
      expect(picker.slice(0, picker.indexOf("</select>")).match(new RegExp(`value="${t}"`, "g"))).toHaveLength(1);
    }
  });
});

// db/049: a carton has three sides, so the form asks for three. Class
// prevented: a measurement typed as free text that no sum can use, and — once
// there are three boxes — one of them silently not being saved.
describe("the carton, in three", () => {
  const cartonOf = (card) => ({
    legend: /<legend[^>]*><span>([^<]*)<\/span>/.exec(card.slice(card.indexOf("<legend"))) || [],
    l: (/aria-label="Box length in centimetres"[^>]*value="([^"]*)"/.exec(card) || [])[1],
    b: (/aria-label="Box breadth in centimetres"[^>]*value="([^"]*)"/.exec(card) || [])[1],
    h: (/aria-label="Box height in centimetres"[^>]*value="([^"]*)"/.exec(card) || [])[1],
  });

  it("asks for L, B and H under one name, and shows what is on file", () => {
    const party = partyOf("international");
    const sized = { ...party, products: party.products.map((p, i) => (i === 0 ? { ...p, boxLength: 31, boxBreadth: 24, boxHeight: 12.5 } : p)) };
    const card = rowsOf(draw(<PartyForm tab="international" initial={sized} onSave={() => {}} onCancel={() => {}} />))[0];
    const carton = cartonOf(card);
    expect(carton.legend[1]).toBe("Box size");
    expect([carton.l, carton.b, carton.h]).toEqual(["31", "24", "12.5"]);
    // The three sit under one name, so they are a group and not three
    // unrelated boxes: L alone means nothing.
    for (const side of [">L<", ">B<", ">H<"]) expect(card, side).toContain(side);
    // The readable form is written by save_party, never typed here.
    expect(card).not.toContain('aria-label="Box size"');
  });

  it("a carton not yet known shows empty boxes, not three zeros", () => {
    const card = rowsOf(draw(<PartyForm tab="international" initial={partyOf("international")} onSave={() => {}} onCancel={() => {}} />))[0];
    const carton = cartonOf(card);
    expect([carton.l, carton.b, carton.h]).toEqual(["", "", ""]);
  });

  it("all three travel to the database, and the readable form is derived there", () => {
    for (const k of ["boxLength", "boxBreadth", "boxHeight", "boxSize"]) expect(PARTY_PRODUCT_KEYS).toContain(k);
    const sql = readFileSync(join(ROOT, "db", "049_box_size_in_three.sql"), "utf8").replace(/\r\n/g, "\n");
    // Written from the numbers on both the update and the insert.
    // Once where it is defined, then on the update and on the insert.
    expect([...sql.matchAll(/public\._box_size\(/g)]).toHaveLength(3);
    expect(sql).toContain("add column if not exists box_length");
    expect(sql).toContain("add column if not exists box_breadth");
    expect(sql).toContain("add column if not exists box_height");
    // Nothing is dropped: the text column stays, as the readable form.
    expect(sql).not.toMatch(/drop column[^\n]*box_size/);
  });

  it("reads the three back off a row, and a row from before 049 as nothing", () => {
    const line = (extra) => partyFromRow({ id: "p1", type: "international", buyer_name: "B", buyer_address: "",
      consignee_name: "", consignee_address: "", consignee_options: [], alt_buyers: [], country: "", currency: "USD",
      shipment_term: "", payment_term: "", conditions: "" },
      [{ id: "l1", name: "X", hsn: "", rate: 0, mrp: 0, net_wt: 0, gross_wt: 0, packs_per_box: 1, weight_per_pack_g: 0, ...extra }]).products[0];
    expect(line({ box_length: "31", box_breadth: 24, box_height: 12.5 })).toMatchObject({ boxLength: 31, boxBreadth: 24, boxHeight: 12.5 });
    expect(line({})).toMatchObject({ boxLength: 0, boxBreadth: 0, boxHeight: 0 });
  });
});
