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
import { emptyStore, partyFromRow, partyNames } from "../src/lib/db.js";
import { PARTY_KEYS, PARTY_PRODUCT_KEYS, RPC_CONTRACT, pick } from "../src/lib/payloads.js";
import { EXPECTED_MIGRATION } from "../src/lib/migrations.js";
import { PACKING_TYPES, masterSuggestions, properCase, properAddress } from "../src/lib/format.js";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const text = (...p) => readFileSync(join(ROOT, ...p), "utf8").replace(/\r\n/g, "\n");
const sql = text("db", "046_master_data_fields.sql");
// db/047 undid a wrong reading of the master file: its "second customer" is
// not a fourth name, it IS the consignee. Both files are read together,
// because the fields the console carries today are what the two leave behind.
const sql47 = text("db", "047_consignee_code_and_notify_is_a_name.sql");
const sql48 = text("db", "048_one_list_of_other_names.sql");
const sql49 = text("db", "049_box_size_in_three.sql");
const bothSql = sql + "\n" + sql47;

const PARTY_FIELDS = ["partyCode", "consigneeCode", "notifyName", "notifyAddress", "notifyContact"];
const PARTY_COLUMNS = ["party_code", "consignee_code", "notify_name", "notify_address", "notify_contact"];
// What db/046 itself added, before db/047 renamed one column and dropped one.
const DB046_PARTY_COLUMNS = ["party_code", "second_party_code", "second_party_name", "notify_name", "notify_address", "notify_contact"];
const LINE_FIELDS = ["sapItemCode", "sapItemName", "boxSize", "packingType", "jarMaterial", "jarType", "segment", "category", "subCategory"];
const LINE_COLUMNS = ["sap_item_code", "sap_item_name", "box_size", "packing_type", "jar_material", "jar_type", "segment", "category", "sub_category"];

// Made-up master data — nobody's real customer, code or item.
const partyRow = (over = {}) => ({
  id: "33333333-3333-4333-8333-333333333333", type: "international",
  buyer_name: "Sample Buyer", buyer_address: "1 Sample Street",
  consignee_name: "Sample Receiver", consignee_address: "2 Sample Dock",
  consignee_options: [], alt_buyers: [], country: "Philippines", currency: "USD",
  shipment_term: "FOB", payment_term: "", conditions: "",
  party_code: "XX000001", consignee_code: "XX000002",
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
    for (const c of [...DB046_PARTY_COLUMNS, ...LINE_COLUMNS]) {
      expect(sql, `${c} must be added`).toContain(`add column if not exists ${c}`);
    }
    // Blank by default is what keeps every party already on file unchanged.
    const adds = [...sql.matchAll(/add column if not exists (\w+)\s+text not null default ''/g)].map((m) => m[1]);
    expect(adds.sort()).toEqual([...DB046_PARTY_COLUMNS, ...LINE_COLUMNS].sort());
  });

  it("two parties cannot claim the same customer code, but any number may have none", () => {
    expect(sql).toMatch(/create unique index if not exists parties_party_code_key/);
    expect(sql).toContain("where party_code <> '' and deleted_at is null");
  });

  it("save_party writes each new field exactly once, and leaves it alone when the key is absent", () => {
    for (const field of [...PARTY_FIELDS, ...LINE_FIELDS]) {
      const guard = new RegExp(`case when (p|e) \\? '${field}' then`, "g");
      const where = field === "consigneeCode" ? sql47 : sql;
      expect(where.match(guard) || [], `${field} must be guarded so an older console cannot wipe it`).toHaveLength(1);
    }
  });

  it("the file ends by claiming its own number, and the console expects it", () => {
    expect(sql).toContain("values (46, '046_master_data_fields')");
    expect(sql47).toContain("values (47, '047_consignee_code_and_notify_is_a_name')");
    expect(sql48).toContain("values (48, '048_one_list_of_other_names')");
    expect(sql49).toContain("values (49, '049_box_size_in_three')");
    expect(EXPECTED_MIGRATION).toBeGreaterThanOrEqual(53);
  });
});

describe("reading a party and its lines back", () => {
  it("every master field comes back under its own name", () => {
    const p = partyFromRow(partyRow(), [lineRow()]);
    expect(PARTY_FIELDS.map((k) => p[k])).toEqual([
      "XX000001", "XX000002", "Sample Notify Co", "3 Sample Quay", "Tel: sample",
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
  it("the customer code opens the form, and the consignee's own code sits with the consignee", () => {
    const seen = labels(form("international"));
    // db/054 put Brand beside the buyer's name — analytics splits Pintola
    // from private label on it, so it is typed with the buyer, not guessed.
    expect(seen.slice(0, 13)).toEqual([
      "Buyer code", "Buyer name", "Brand", "Buyer address",
      "Buyer mobile contact no.", "Buyer mail id", "Buyer tax id",
      "Consignee code", "Consignee name", "Consignee address",
      "Consignee mobile contact no.", "Consignee mail id", "Consignee tax id",
    ]);
  });

  it("a private-label / India party gets the same boxes, named the way that desk names them", () => {
    const seen = labels(form("domestic"));
    expect(seen.slice(0, 4)).toEqual(["Buyer code", "Buyer name", "Brand", "Buyer address"]);
    expect(seen).toContain("Ship-to code");
    expect(seen.join("|")).not.toContain("Consignee");
  });

  // db/048: the notify party and the other names a party orders under were two
  // panels asking for the same thing. They are one list now — the notify party
  // is simply the first name on it — so the panel is named for what the desk
  // calls that list, and each row carries a contact detail of its own.
  it("the other names are one list, named for what each desk calls it", () => {
    expect(form("international")).toContain("Notify party");
    expect(form("domestic")).toContain("Other buyer and ship-to names");
    for (const tab of ["international", "domestic"]) {
      expect(form(tab), tab).not.toContain("Other buyer or consignee");
      expect(labels(form(tab)), tab).not.toContain("Notify name");
    }
  });

  it("a notify party on file opens the list, with its address and contact beside it", () => {
    const html = form("international", { initial: partyFromRow(partyRow(), []) });
    expect(labels(html).slice(13, 16)).toEqual(["Name 1", "Address 1", "Contact 1"]);
    expect(html).toContain(`value="Sample Notify Co"`);
    expect(html).toContain(`value="3 Sample Quay"`);
    expect(html).toContain(`value="Tel: sample"`);
  });

  it("a name kept in both columns is offered once, under the notify spelling", () => {
    const party = partyFromRow({ ...partyRow(), notify_name: "Connect Logistics",
      alt_buyers: [{ name: "CONNECT LOGISTICS", address: "265 Sydney Road, Durban" }] }, []);
    expect(party.notifyParties.map((b) => b.name)).toEqual(["Connect Logistics"]);
    // The address the shouted copy carried is not lost with the spelling.
    expect(party.notifyParties[0].address).toBe("3 Sample Quay");
  });

  it("a product line carries the SAP code, the packing and the three range levels", () => {
    const party = partyFromRow(partyRow(), [lineRow()]);
    const seen = labels(form("international", { initial: party }));
    for (const l of ["SAP code", "SAP item name", "Packing type",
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

describe("db/047 — the second customer IS the consignee", () => {
  it("the master file's second-customer columns are gone, and the code moved to the consignee", () => {
    expect(sql47).toContain("rename column second_party_code to consignee_code");
    expect(sql47).toContain("drop column if exists second_party_name");
    // The rename is only safe because nothing was ever typed into them. The
    // file proves that itself before it touches anything.
    expect(sql47).toMatch(/raise exception[\s\S]*second/i);
  });

  it("save_party knows the new key and no longer knows the old ones", () => {
    const body = { ...pick(partyFromRow(partyRow(), [lineRow()]), PARTY_KEYS) };
    expect(body.consigneeCode).toBe("XX000002");
    expect(Object.keys(body)).not.toContain("secondPartyCode");
    expect(Object.keys(body)).not.toContain("secondPartyName");
    expect(RPC_CONTRACT.save_party).toContain("consigneeCode");
    expect(RPC_CONTRACT.save_party).not.toContain("secondPartyCode");
  });

  it("the form asks for the consignee's code once, not for a second customer", () => {
    for (const tab of ["international", "domestic"]) {
      const seen = labels(form(tab)).join("|");
      expect(seen, tab).not.toContain("Second customer");
    }
  });
});

describe("the notify party is a name a document can be raised in", () => {
  // The desk's own words: "i have a party, purchase goods from us, not sure
  // from which name they have purchase … so i have take section as buyer,
  // consignee and notify party, from this any party i can take as a buyer and
  // consignne in the documents."
  const named = (over) => partyNames(partyFromRow(partyRow(over), [lineRow()]));

  it("all three names are offered, each saying which it is", () => {
    expect(named({}).map((n) => [n.name, n.role])).toEqual([
      ["Sample Buyer", "buyer"],
      ["Sample Receiver", "consignee"],
      ["Sample Notify Co", "notify party"],
    ]);
  });

  it("a party with no notify party offers the other two and no blank row", () => {
    const out = named({ notify_name: "", notify_address: "" });
    expect(out.map((n) => n.name)).toEqual(["Sample Buyer", "Sample Receiver"]);
    expect(out.every((n) => n.name !== "")).toBe(true);
  });

  it("the notify party carries its own address, so a document printed in that name is right", () => {
    expect(named({}).find((n) => n.role === "notify party").address).toBe("3 Sample Quay");
  });
});

describe("names as a document should print them", () => {
  it("a shouted name comes back in legal case, with the form of company intact", () => {
    expect(properCase("MONTEAGLE INTERNATIONAL (UK) LTD")).toBe("Monteagle International (UK) Ltd");
    expect(properCase("PARELI BUSINESS HOUSE PVT. LTD.")).toBe("Pareli Business House Pvt. Ltd.");
    expect(properCase("SPAR ENCORE (PTY) LTD")).toBe("Spar Encore (Pty) Ltd");
    expect(properCase("RENDIC HERMANOS SA")).toBe("Rendic Hermanos SA");
    expect(properCase("ROMCO SRL")).toBe("Romco SRL");
    expect(properCase("QATAR DRD TRADING WLL")).toBe("Qatar DRD Trading WLL");
    expect(properCase("JVC GLOBAL TRADING LLC FZC")).toBe("JVC Global Trading LLC FZC");
  });

  it("an initialism keeps its capitals; a word does not", () => {
    // No vowel and no more than three letters: that is a set of initials, not
    // a word. It is why DRD stays DRD while SPAR becomes Spar.
    expect(properCase("DRD TRADING FZCO")).toBe("DRD Trading FZCO");
    expect(properCase("QS PEANUT BUTTER CREAMY")).toBe("QS Peanut Butter Creamy");
    expect(properCase("CK PEANUT BUTTER CRUNCHY")).toBe("CK Peanut Butter Crunchy");
    expect(properCase("DISTRIBUTION ÉPICERIE C.T.S. INC.")).toBe("Distribution Épicerie C.T.S. Inc.");
    expect(properCase("EST NAQAA AL THAMAR")).toBe("Est Naqaa Al Thamar");
  });

  it("a name already written in mixed case is left exactly as it was typed", () => {
    for (const name of [
      "Youngnam Co Ltd", "Mashkuur General Trading Co.", "Food Mill Ltd",
      "Pintola Peanut Butter Chocolate Creamy", "Interport Global Logistics Pvt Ltd",
      "HP OJ PB", "Rolled oats", "Nut Butter",
    ]) expect(properCase(name), name).toBe(name);
  });

  it("a code or a pack size is never bent", () => {
    for (const code of ["SFPI2627EXP048", "20081100", "QS-0212", "MX-0213", "1A", "19-C"]) {
      expect(properCase(code), code).toBe(code);
    }
    expect(properCase("QS PEANUT BUTTER CREAMY 227g x 12 Jar")).toBe("QS Peanut Butter Creamy 227g x 12 Jar");
  });

  it("sentence case for ordinary text, and nothing is capitalised mid-number", () => {
    expect(properCase("all-natural peanut butter creamy")).toBe("All-natural peanut butter creamy");
    // "10th Avenue" opens with a number; raising the first LETTER gives "10Th".
    expect(properCase("10th avenue")).toBe("10th avenue");
    expect(properCase("  spaced   out  ")).toBe("Spaced out");
    expect(properCase("")).toBe("");
    expect(properCase(null)).toBe("");
    expect(properCase(undefined)).toBe("");
  });

  it("an address is read a line and a comma at a time, and its numbers survive", () => {
    expect(properAddress("55 KINGSHILL AVENUE, WORCESTER PARK, LONDON, KT4 8DE, UNITED KINGDOM."))
      .toBe("55 Kingshill Avenue, Worcester Park, London, KT4 8DE, United Kingdom.");
    expect(properAddress("OFFICE NO: 103, PLOT NO: 1A, SECTOR: 19-C, VASHI, NAVI MUMBAI-400705, MAHARASHTRA, INDIA"))
      .toBe("Office No: 103, Plot No: 1A, Sector: 19-C, Vashi, Navi Mumbai-400705, Maharashtra, India");
    expect(properAddress("LINE ONE\nLINE TWO")).toBe("Line One\nLine Two");
    expect(properAddress("")).toBe("");
  });
});
