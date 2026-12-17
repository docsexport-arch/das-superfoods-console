// The export master file's own fields reach the console (db/046). The desk
// keeps one workbook of every item it exports; until now the console held a
// subset of it, so the master had to be kept twice. Class prevented: a field
// that the form types into but the payload drops; a field read back as
// "undefined"; a save from an older copy of the console wiping a value it
// does not know; the three range levels missing from a line, which would
// leave Analytics unable to group by anything.
import React from "react";
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { renderToString } from "react-dom/server";
import { AppCtx, PartyForm } from "../src/app.jsx";
import { emptyStore, partyFromRow } from "../src/lib/db.js";
import { PARTY_KEYS, PARTY_PRODUCT_KEYS, RPC_CONTRACT, pick } from "../src/lib/payloads.js";
import { EXPECTED_MIGRATION } from "../src/lib/migrations.js";
import { PACKING_TYPES, masterSuggestions } from "../src/lib/format.js";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const text = (...p) => readFileSync(join(ROOT, ...p), "utf8").replace(/\r\n/g, "\n");
const sql = text("db", "046_master_data_fields.sql");

const PARTY_FIELDS = ["partyCode", "secondPartyCode", "secondPartyName", "notifyName", "notifyAddress", "notifyContact"];
const PARTY_COLUMNS = ["party_code", "second_party_code", "second_party_name", "notify_name", "notify_address", "notify_contact"];
const LINE_FIELDS = ["sapItemCode", "sapItemName", "boxSize", "packingType", "jarMaterial", "jarType", "segment", "category", "subCategory"];
const LINE_COLUMNS = ["sap_item_code", "sap_item_name", "box_size", "packing_type", "jar_material", "jar_type", "segment", "category", "sub_category"];

// Made-up master data — nobody's real customer, code or item.
const partyRow = (over = {}) => ({
  id: "33333333-3333-4333-8333-333333333333", type: "international",
  buyer_name: "Sample Buyer", buyer_address: "1 Sample Street",
  consignee_name: "Sample Receiver", consignee_address: "2 Sample Dock",
  consignee_options: [], alt_buyers: [], country: "Philippines", currency: "USD",
  shipment_term: "FOB", payment_term: "", conditions: "",
  party_code: "XX000001", second_party_code: "XX000002", second_party_name: "Sample Second Customer",
  notify_name: "Sample Notify Co", notify_address: "3 Sample Quay", notify_contact: "Tel: sample",
  ...over,
});
const lineRow = (over = {}) => ({
  id: "44444444-4444-4444-8444-444444444444", name: "Sample Butter", hsn: "20081100",
  rate: 10, mrp: 0, net_wt: 2.7, gross_wt: 3.1, packs_per_box: 12, weight_per_pack_g: 227,
  sap_item_code: "SM-0001", sap_item_name: "Sample Classic Creamy 227gm",
  box_size: "", packing_type: "Box", jar_material: "", jar_type: "",
  segment: "Nut Butter", category: "Peanut Butter", sub_category: "Classic PB",
  ...over,
});

const admin = { id: "u1", name: "Sai Admin", email: "sample@example.test", role: "admin", active: true, sections: [] };
const draw = (node, parties = []) => renderToString(
  <AppCtx.Provider value={{ store: { ...emptyStore(), users: [admin], parties }, user: admin, loading: false, refresh: async () => {}, isAdmin: true, can: () => true }}>
    {node}
  </AppCtx.Provider>).replace(/<!-- -->/g, "");
const labels = (html) => [...html.matchAll(/<label[^>]*><span[^>]*><span[^>]*>([^<]*)<\/span>/g)].map((m) => m[1]);
const form = (tab, props = {}, parties = []) => draw(<PartyForm tab={tab} onSave={() => {}} onCancel={() => {}} {...props} />, parties);

describe("db/046 adds the master file's columns", () => {
  it("six on the party and nine on each product line, every one defaulting to blank", () => {
    for (const c of [...PARTY_COLUMNS, ...LINE_COLUMNS]) {
      expect(sql, `${c} must be added`).toContain(`add column if not exists ${c}`);
    }
    // Blank by default is what keeps every party already on file unchanged.
    const adds = [...sql.matchAll(/add column if not exists (\w+)\s+text not null default ''/g)].map((m) => m[1]);
    expect(adds.sort()).toEqual([...PARTY_COLUMNS, ...LINE_COLUMNS].sort());
  });

  it("two parties cannot claim the same customer code, but any number may have none", () => {
    expect(sql).toMatch(/create unique index if not exists parties_party_code_key/);
    expect(sql).toContain("where party_code <> '' and deleted_at is null");
  });

  it("save_party writes each new field exactly once, and leaves it alone when the key is absent", () => {
    for (const field of [...PARTY_FIELDS, ...LINE_FIELDS]) {
      const guard = new RegExp(`case when (p|e) \\? '${field}' then`, "g");
      expect(sql.match(guard) || [], `${field} must be guarded so an older console cannot wipe it`).toHaveLength(1);
    }
  });

  it("the file ends by claiming its own number, and the console expects it", () => {
    expect(sql).toContain("values (46, '046_master_data_fields')");
    expect(EXPECTED_MIGRATION).toBe(46);
  });
});

describe("reading a party and its lines back", () => {
  it("every master field comes back under its own name", () => {
    const p = partyFromRow(partyRow(), [lineRow()]);
    expect(PARTY_FIELDS.map((k) => p[k])).toEqual([
      "XX000001", "XX000002", "Sample Second Customer", "Sample Notify Co", "3 Sample Quay", "Tel: sample",
    ]);
    expect(LINE_FIELDS.map((k) => p.products[0][k])).toEqual([
      "SM-0001", "Sample Classic Creamy 227gm", "", "Box", "", "", "Nut Butter", "Peanut Butter", "Classic PB",
    ]);
  });

  it("a party saved before db/046 reads as blank, never as undefined or null", () => {
    const bare = partyRow();
    const line = lineRow();
    for (const c of PARTY_COLUMNS) delete bare[c];
    for (const c of LINE_COLUMNS) delete line[c];
    const p = partyFromRow(bare, [line]);
    for (const k of PARTY_FIELDS) expect(p[k], k).toBe("");
    for (const k of LINE_FIELDS) expect(p.products[0][k], k).toBe("");
  });

  it("nothing is lost between reading a party and sending it back", () => {
    const p = partyFromRow(partyRow(), [lineRow()]);
    const body = { ...pick(p, PARTY_KEYS), products: p.products.map((x) => pick(x, PARTY_PRODUCT_KEYS)) };
    for (const k of PARTY_FIELDS) expect(body[k], k).toBeDefined();
    for (const k of LINE_FIELDS) expect(body.products[0][k], k).toBeDefined();
    // The contract is what the RPC is allowed to be sent; a key outside it
    // would be dropped on the way and the field would silently never save.
    for (const k of [...PARTY_FIELDS, ...LINE_FIELDS]) expect(RPC_CONTRACT.save_party, k).toContain(k);
  });
});

describe("the boxes on the party form", () => {
  it("the customer code opens the form, and the second customer sits under the consignee", () => {
    const seen = labels(form("international"));
    expect(seen.slice(0, 13)).toEqual([
      "Customer code", "Buyer name", "Buyer address",
      "Buyer mobile contact no.", "Buyer mail id", "Buyer tax id",
      "Consignee", "Consignee address",
      "Consignee mobile contact no.", "Consignee mail id", "Consignee tax id",
      "Second customer code", "Second customer name",
    ]);
  });

  it("a private-label / India party gets the same boxes, named the way that desk names them", () => {
    const seen = labels(form("domestic"));
    expect(seen.slice(0, 3)).toEqual(["Customer code", "Buyer name", "Buyer address"]);
    expect(seen).toContain("Second customer code");
    expect(seen.join("|")).not.toContain("Consignee");
  });

  it("the notify party has a panel of its own, on both kinds of party", () => {
    for (const tab of ["international", "domestic"]) {
      const html = form(tab);
      expect(html).toContain("Notify party");
      for (const l of ["Notify name", "Notify address", "Notify contact details"]) {
        expect(labels(html), `${l} on a ${tab} party`).toContain(l);
      }
    }
  });

  it("a product line carries the SAP code, the packing and the three range levels", () => {
    const party = partyFromRow(partyRow(), [lineRow()]);
    const seen = labels(form("international", { initial: party }));
    for (const l of ["SAP item code", "SAP item name", "Box size", "Packing type",
                     "Segment", "Category", "Sub-category", "Material of jar", "Jar type"]) {
      expect(seen, l).toContain(l);
    }
  });

  it("a line already on file shows its master values back", () => {
    const party = partyFromRow(partyRow(), [lineRow()]);
    const html = form("international", { initial: party });
    expect(html).toContain('value="SM-0001"');
    expect(html).toContain('value="Nut Butter"');
    expect(html).toContain('value="Classic PB"');
  });
});

describe("the words the master file uses are offered back, never policed", () => {
  it("every segment, category and sub-category already on file is suggested", () => {
    const parties = [
      partyFromRow(partyRow(), [lineRow(), lineRow({ id: "5", segment: "Cereals", category: "Oats", sub_category: "Rolled oats" })]),
      partyFromRow(partyRow({ id: "6" }), [lineRow({ id: "7", segment: "Snacks", category: "Rice cake", sub_category: "Salted Rice cake" })]),
    ];
    const s = masterSuggestions(parties);
    expect(s.segment).toEqual(["Cereals", "Nut Butter", "Snacks"]);
    expect(s.category).toEqual(["Oats", "Peanut Butter", "Rice cake"]);
    expect(s.subCategory).toEqual(["Classic PB", "Rolled oats", "Salted Rice cake"]);
  });

  it("nothing on file suggests nothing, and the form still draws", () => {
    expect(masterSuggestions([])).toEqual({ segment: [], category: [], subCategory: [] });
    expect(masterSuggestions(undefined)).toEqual({ segment: [], category: [], subCategory: [] });
    expect(form("international")).toContain('id="master-segments"');
  });

  it("the suggestions are a list to pick from, not a list to be held to", () => {
    const html = form("international", { initial: partyFromRow(partyRow(), [lineRow({ segment: "Something New" })]) });
    // A datalist offers; a select would refuse. The range grows, so it offers.
    expect(html).toContain('list="master-segments"');
    expect(html).toContain('value="Something New"');
  });

  it("packing type is the short list the master file uses", () => {
    expect(PACKING_TYPES).toEqual(["Box", "Tray"]);
  });
});
