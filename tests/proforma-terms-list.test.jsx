// Terms & conditions on the proforma form (decisions/036): one editable list,
// starting from the party's conditions, saved with the proforma. Class
// prevented: a proforma printing no terms because the party had none and
// nobody noticed; an edit to the terms on one proforma quietly changing the
// party; an edited proforma losing the terms it was raised with; terms typed
// for one party carried over to another when the party is changed.
import React from "react";
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { renderToString } from "react-dom/server";
import { AppCtx, ProformaForm } from "../src/app.jsx";
import { emptyStore, partyFromRow, proformaFromRow, draftFromRow } from "../src/lib/db.js";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const appSource = readFileSync(join(ROOT, "src", "app.jsx"), "utf8").replace(/\r\n/g, "\n");
const form = appSource.slice(appSource.indexOf("function ProformaForm("), appSource.indexOf("function ProformaDocument("));

const party = (id, name, conditions) => partyFromRow({
  id, type: "international", buyer_name: name, buyer_address: "Somewhere", consignee_name: "", consignee_address: "", consignee_options: [],
  alt_buyers: [], country: "United Kingdom", currency: "USD", shipment_term: "FOB", payment_term: "100% against scanned copy of BL", conditions,
}, []);
const withTerms = party("22222222-2222-4222-8222-222222222222", "Sample Importers Ltd", "Goods as per NON-EU Regulations\nFOB contract: empty container at Mundra");
const noTerms = party("33333333-3333-4333-8333-333333333333", "Sample Buyer Without Terms", "");

const admin = { id: "u1", name: "Sai Admin", email: "docs.export@dasfoodindia.com", role: "admin", active: true, sections: [] };
const draw = (node, parties = [withTerms, noTerms]) => renderToString(
  <AppCtx.Provider value={{ store: { ...emptyStore(), parties, users: [admin] }, user: admin, loading: false, refresh: async () => {}, isAdmin: true, can: () => true }}>
    {node}
  </AppCtx.Provider>).replace(/<!-- -->/g, "");
const noop = { onSave: () => {}, onSaveDraft: () => {}, onCancel: () => {} };
const termBoxes = (html) => [...html.matchAll(/>Term (\d+)<\/span>[\s\S]*?value="([^"]*)"/g)].map((m) => m[2]);

describe("the Terms & conditions list on the proforma form", () => {
  it("sits below the product lines, before the totals", () => {
    const html = draw(<ProformaForm type="international" {...noop} />);
    const lines = html.indexOf("+ Add product from the party master");
    const list = html.indexOf(">Terms &amp; conditions</p>");
    // the foot of the form, where the figures are (it reads "Goods …" since
    // other charges were added — decisions/067)
    const total = html.indexOf("US Dollars");
    expect(lines).toBeGreaterThan(-1);
    expect(list).toBeGreaterThan(lines);
    expect(total).toBeGreaterThan(list);
  });

  it("starts with the party's conditions, and says changes here are for this proforma only", () => {
    const html = draw(<ProformaForm type="international" {...noop} />);
    expect(termBoxes(html)).toEqual(["Goods as per NON-EU Regulations", "FOB contract: empty container at Mundra"]);
    expect(html).toContain("changes here are for this proforma only — the party is not changed.");
  });

  it("the party summary no longer repeats them — the list is what prints", () => {
    const html = draw(<ProformaForm type="international" {...noop} />);
    expect(html.split(">Terms &amp; conditions</p>").length).toBe(2);
  });

  it("picking another party brings that party's conditions, not the last one's", () => {
    expect(form).toContain("setPartyId(e.target.value); setItems([]); setBuyerIdx(0); setConsigneeIdx(null); setTerms(partyTerms(next));");
  });

  it("'Use the party's conditions' puts the party's back, and shows only when the list differs from them", () => {
    expect(form).toContain("onClick={() => setTerms(partyTerms(party))}>Use the party's conditions</button>");
    expect(form).toContain("conditionsToText(terms) !== conditionsToText(conditionsFromText(party.conditions))");
    expect(draw(<ProformaForm type="international" {...noop} />)).not.toContain("Use the party&#x27;s conditions");
  });

  it("what is saved is the list as it stands — not re-read from the party", () => {
    expect(form).toContain("paymentTerm: paymentTerm.trim(), shipmentTerm: party.shipmentTerm, conditions: conditionsToText(terms),");
    expect(form).not.toContain("conditions: party.conditions,");
    // nothing on this form writes to a party
    expect(form).not.toMatch(/save_party/);
  });

  it("a draft keeps the list, and opens again with it", () => {
    expect(form).toMatch(/manual: isManual \? manual : undefined,\s+terms,/);
    const draft = draftFromRow({ id: "d", kind: "proforma", title: "t", saved_by: "x", updated_at: "2026-12-02T06:40:00Z",
      payload: { docNo: "PI/1", type: "international", partyId: withTerms.id, items: [], terms: ["Only this term", "And this one"] } });
    expect(termBoxes(draw(<ProformaForm type="international" draft={draft} {...noop} />))).toEqual(["Only this term", "And this one"]);
  });
});

describe("a party with no conditions", () => {
  const html = draw(<ProformaForm type="international" {...noop} />, [noTerms]);

  it("gives one empty box to type in, and says the party has none", () => {
    expect(termBoxes(html)).toEqual([""]);
    expect(html).toContain("This party has no conditions saved.");
    expect(html).toContain("Party creation → View or Edit party → Edit");
  });

  it("says plainly when nothing will print", () => {
    expect(html).toContain("None — the proforma will print no terms &amp; conditions.");
  });
});

describe("editing a proforma", () => {
  const pi = (conditions, partyId = withTerms.id) => proformaFromRow({
    id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa", doc_no: "PI/26-27/001", doc_date: "2026-12-02", type: "international", party_id: partyId,
    quotation_ref: "", buyer_name: withTerms.buyerName, buyer_address: withTerms.buyerAddress, consignee_name: "", consignee_address: "", consignee_options: [],
    port_of_loading: "", destination_port: "", shipment_term: "FOB", payment_term: "x", conditions, currency: "USD", order_no: "", order_date: null,
    additional_details: "", total_boxes: 1, total_value: 10, taxable_value: 0, tax_rate: 0, tax_amount: 0, grand_total: 10,
    items: [{ id: "l1", name: "p", boxQty: 1, rate: 10, packsPerBox: 6 }], shipment_id: null, updated_at: "2026-12-02T00:00:00Z",
  });

  it("starts with the proforma's own terms, not the party's current ones", () => {
    const html = draw(<ProformaForm type="international" editing={pi("Typed on this PI")} {...noop} />);
    expect(termBoxes(html)).toEqual(["Typed on this PI"]);
    // and offers the party's, because they differ
    expect(html).toContain("Use the party&#x27;s conditions");
  });

  it("a proforma raised with none, for a party that now has some, offers to take them", () => {
    const html = draw(<ProformaForm type="international" editing={pi("")} {...noop} />);
    expect(termBoxes(html)).toEqual([""]);
    expect(html).toContain("Use the party&#x27;s conditions");
  });
});

describe("Manual entry", () => {
  it("uses the same list, and the typed-details block has no second one", () => {
    const html = draw(<ProformaForm type="international" {...noop} />, []);
    expect(termBoxes(html)).toEqual([""]);
    expect(html).not.toContain(">Condition 1</span>");
    expect(html).not.toContain("Use the party&#x27;s conditions");
    expect(html).not.toContain("This party has no conditions saved");
  });

  it("a hand-typed draft from before this change brings its conditions into the list", () => {
    const draft = draftFromRow({ id: "d", kind: "proforma", title: "t", saved_by: "x", updated_at: "2026-11-02T06:40:00Z",
      payload: { docNo: "PI/2", type: "international", partyId: "", items: [], manual: { buyerName: "Old Draft Buyer", conditions: ["Older one", "Older two"] } } });
    expect(termBoxes(draw(<ProformaForm type="international" draft={draft} {...noop} />))).toEqual(["Older one", "Older two"]);
  });
});
