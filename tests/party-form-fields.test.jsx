// The party form after decisions/014: "Ship to" and "Shipping address", no
// ports, and no INR for an international party — with the ports typed on the
// proforma instead. Class prevented: a field taken off one form that nothing
// can enter any more; a value left behind on the party and used unseen; a
// party's currency changing just because it was opened.
import React from "react";
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { renderToString } from "react-dom/server";
import { AppCtx, PartyForm, ProformaForm, ProformaDocument } from "../src/app.jsx";
import { emptyStore, partyFromRow, proformaFromRow, draftFromRow } from "../src/lib/db.js";
import { proformaSheetRows } from "../src/lib/documents.js";
import { PARTY_KEYS, PROFORMA_KEYS } from "../src/lib/payloads.js";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const appSource = readFileSync(join(ROOT, "src", "app.jsx"), "utf8");

const product = { id: "11111111-1111-4111-8111-111111111111", name: "Peanut Butter Creamy 340g", hsn: "20081100", rate: 17.77, mrp: 1500, net_wt: 1.36, gross_wt: 1.52, packs_per_box: 6, weight_per_pack_g: 0 };
const partyRow = (over = {}) => ({
  id: "22222222-2222-4222-8222-222222222222", type: "international",
  buyer_name: "Crosschannel Imports Inc.", buyer_address: "Newark, NJ", consignee_name: "Crosschannel Logistics", consignee_address: "Port Newark",
  consignee_options: [], alt_buyers: [], country: "United States", currency: "USD", shipment_term: "FOB", payment_term: "30% advance",
  conditions: "", port_of_loading: "", destination_port: "", ...over,
});
const fresh = partyFromRow(partyRow(), [product]);                                                    // made after the change: no ports
const older = partyFromRow(partyRow({ port_of_loading: "Mundra", destination_port: "New York" }), [product]);   // made before it
const domestic = partyFromRow(partyRow({ id: "33333333-3333-4333-8333-333333333333", type: "domestic", buyer_name: "Private Label Co", country: "India", currency: "INR" }), [product]);

const admin = { id: "u1", name: "Sai Admin", email: "docs.export@dasfoodindia.com", role: "admin", active: true, sections: [] };
const draw = (node, parties = []) => renderToString(
  <AppCtx.Provider value={{
    store: { ...emptyStore(), parties, users: [admin] }, user: admin, loading: false, refresh: async () => {}, isAdmin: true, can: () => true,
  }}>{node}</AppCtx.Provider>).replace(/<!-- -->/g, "");
// The label's text sits in a span of its own inside the label's row, which
// may also hold the round "!" (decisions/065).
const labels = (html) => [...html.matchAll(/<label[^>]*><span[^>]*><span[^>]*>([^<]*)<\/span>/g)].map((m) => m[1]);
const field = (html, label) => {
  const at = html.indexOf(`>${label}</span>`);
  return at < 0 ? "" : html.slice(at, html.indexOf("</label>", at));
};
const partyForm = (tab, initial) => draw(<PartyForm tab={tab} initial={initial} onSave={() => {}} onCancel={() => {}} />);
const proformaForm = (type, parties, props = {}) => draw(<ProformaForm type={type} onSave={() => {}} onSaveDraft={() => {}} onCancel={() => {}} {...props} />, parties);

describe("the party form", () => {
  // decisions/017: the second party is called what the desk calls it — the
  // consignee on an international party, the ship-to on a private-label one.
  it("an international party says Consignee name and Consignee address", () => {
    const html = partyForm("international");
    const names = labels(html);
    expect(names).toContain("Consignee name");
    expect(names).toContain("Consignee address");
    expect(names).toContain("Consignee code");
    expect(names).not.toContain("Ship-to name");
    expect(names).not.toContain("Shipping address");
    // db/048: the other names and the notify party are one list, and on an
    // export party the desk calls that list the notify party.
    expect(html).toContain("Notify party");
    expect(html).toContain("along with the buyer and the consignee");
    expect(html).not.toContain("Other buyer or consignee");
    expect(html).not.toMatch(/Ship-to|Ship to|Shipping address/);
  });

  it("a private-label party still says Ship-to name and Shipping address", () => {
    const html = partyForm("domestic");
    const names = labels(html);
    expect(names).toContain("Ship-to name");
    expect(names).toContain("Shipping address");
    expect(names).toContain("Ship-to code");
    expect(names).not.toContain("Consignee name");
    expect(names).not.toContain("Consignee address");
    expect(html).toContain("Other buyer and ship-to names");
    expect(html).toContain("along with the buyer and the ship-to name");
    expect(html).not.toContain("Other buyer or consignee");
  });

  it("the wording follows the kind of party being edited, not just a new one", () => {
    expect(labels(partyForm("international", older))).toContain("Consignee address");
    expect(labels(partyForm("domestic", domestic))).toContain("Shipping address");
  });

  it("it is the same two fields under either name — a label, not different data", () => {
    const html = partyForm("international", older);
    expect(field(html, "Consignee name")).toContain('value="Crosschannel Logistics"');
    expect(field(html, "Consignee address")).toContain('value="Port Newark"');
    const pl = partyForm("domestic", { ...domestic, consigneeName: "MRK Foods Pvt Ltd", consigneeAddress: "Bhandup, Mumbai" });
    expect(field(pl, "Ship-to name")).toContain('value="MRK Foods Pvt Ltd"');
    expect(field(pl, "Shipping address")).toContain('value="Bhandup, Mumbai"');
    for (const k of ["consigneeName", "consigneeAddress"]) expect(PARTY_KEYS).toContain(k);
  });

  it("has no port of loading and no destination port, for either kind of party", () => {
    for (const html of [partyForm("international"), partyForm("international", older), partyForm("domestic")]) {
      expect(labels(html)).not.toContain("Port of loading");
      expect(labels(html)).not.toContain("Destination port");
      // Not hidden in a box under another name either.
      expect(html).not.toContain('value="Mundra"');
    }
    expect(appSource).not.toMatch(/set\("portOfLoading"|set\("destinationPort"/);
  });

  it("an international party starts on USD and can still be set to INR", () => {
    // decisions/015 corrects 014: "remove Currency: INR" was about the line on
    // the proforma, not this choice. Both currencies stay on the party form.
    const currency = field(partyForm("international"), "Currency");
    expect(currency).toMatch(/<option[^>]*value="USD"[^>]*selected=""/);
    expect(currency).toContain('value="INR"');
  });

  it("a private-label / India party still has INR, and starts on it", () => {
    expect(field(partyForm("domestic"), "Currency")).toMatch(/<option[^>]*value="INR"[^>]*selected=""/);
  });

  it("a party already saved in INR keeps it when opened — its currency is not changed unasked", () => {
    const inr = partyFromRow(partyRow({ currency: "INR" }), [product]);
    const currency = field(partyForm("international", inr), "Currency");
    expect(currency).toMatch(/<option[^>]*value="INR"[^>]*selected=""/);
    expect(currency).toContain('value="USD"');
  });

  it("the party list no longer exports ports", () => {
    expect(appSource).not.toMatch(/r\.p\.portOfLoading|r\.p\.destinationPort/);
  });
});

describe("ports are typed on the proforma instead", () => {
  it("an international proforma has both boxes, and sends what is typed", () => {
    const names = labels(proformaForm("international", [fresh]));
    expect(names).toContain("Port of loading");
    expect(names).toContain("Destination port");
    for (const k of ["portOfLoading", "destinationPort"]) expect(PROFORMA_KEYS).toContain(k);
    // What is saved is what is in the boxes — never read off the party behind the form's back.
    expect(appSource).not.toMatch(/portOfLoading: party\.portOfLoading/);
    expect(appSource).toMatch(/portOfLoading: isIntl \? portOfLoading\.trim\(\) : ""/);
  });

  it("the boxes start empty for a party that has no ports", () => {
    const html = proformaForm("international", [fresh]);
    expect(field(html, "Port of loading")).toContain('value=""');
    expect(field(html, "Destination port")).toContain('value=""');
  });

  it("a party saved before the change offers its old ports in the boxes, where they can be seen and changed", () => {
    const html = proformaForm("international", [older]);
    expect(field(html, "Port of loading")).toContain('value="Mundra"');
    expect(field(html, "Destination port")).toContain('value="New York"');
  });

  it("a private-label proforma has no port boxes", () => {
    const names = labels(proformaForm("domestic", [domestic]));
    expect(names).not.toContain("Port of loading");
    expect(names).not.toContain("Destination port");
  });

  it("a draft brings back the ports that were typed, not the party's", () => {
    const draft = draftFromRow({ id: "d1", kind: "proforma", title: "t", saved_by: "x", updated_at: "2026-10-06T06:40:00Z",
      payload: { type: "international", partyId: older.id, items: [], portOfLoading: "Nhava Sheva", destinationPort: "Savannah" } });
    const html = proformaForm("international", [older], { draft });
    expect(field(html, "Port of loading")).toContain('value="Nhava Sheva"');
    expect(field(html, "Destination port")).toContain('value="Savannah"');
  });

  it("editing a proforma shows the ports it was raised with — blank stays blank", () => {
    const row = (over) => proformaFromRow({
      id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa", doc_no: "PI/25-26/014", doc_date: "2026-10-05", type: "international", party_id: older.id,
      buyer_name: "Crosschannel Imports Inc.", buyer_address: "Newark, NJ", consignee_name: "Crosschannel Logistics", consignee_address: "Port Newark",
      consignee_options: [], shipment_term: "FOB", payment_term: "30% advance", conditions: "", currency: "USD", order_no: "", order_date: "2026-10-01",
      additional_details: "", total_boxes: 1, total_value: 1, taxable_value: 0, tax_rate: 0, tax_amount: 0, grand_total: 1, items: [],
      shipment_id: null, updated_at: "2026-10-05T11:53:08+00:00", ...over,
    });
    const withPorts = proformaForm("international", [older], { editing: row({ port_of_loading: "Kandla", destination_port: "Houston" }) });
    expect(field(withPorts, "Port of loading")).toContain('value="Kandla"');
    expect(field(withPorts, "Destination port")).toContain('value="Houston"');
    // Raised with no ports: the party's old pair must not creep in on edit.
    const without = proformaForm("international", [older], { editing: row({ port_of_loading: "", destination_port: "" }) });
    expect(field(without, "Port of loading")).toContain('value=""');
    expect(field(without, "Destination port")).toContain('value=""');
  });
});

describe("the proforma document", () => {
  const pi = (over = {}) => ({
    id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa", docNo: "PI/25-26/014", date: "2026-10-05", type: "international",
    buyerName: "Crosschannel Imports Inc.", buyerAddress: "Newark, NJ", consigneeName: "Crosschannel Logistics", consigneeAddress: "Port Newark",
    currency: "USD", shipmentTerm: "FOB", paymentTerm: "30% advance", conditions: "", totalBoxes: 10, totalValue: 177.7, grandTotal: 177.7,
    portOfLoading: "", destinationPort: "", items: [{ id: "l1", name: "Peanut Butter Creamy 340g", hsn: "20081100", boxQty: 10, rate: 17.77, packsPerBox: 6 }], ...over,
  });

  it("prints the ports when the proforma has them", () => {
    const html = draw(<ProformaDocument pi={pi({ portOfLoading: "Mundra", destinationPort: "New York" })} company={{}} />);
    expect(html).toContain('<span class="muted">Port of loading:</span> Mundra');
    expect(html).toContain('<span class="muted">Destination port:</span> New York');
    expect(proformaSheetRows(pi({ portOfLoading: "Mundra", destinationPort: "New York" }), {}))
      .toContainEqual(["Port of loading", "Mundra", "", "Destination port", "New York"]);
  });

  it("says nothing about ports when there are none, instead of printing dashes", () => {
    const html = draw(<ProformaDocument pi={pi()} company={{}} />);
    expect(html).not.toContain("Port of loading:");
    expect(html).not.toContain("Destination port:");
    expect(html).toContain('<span class="muted">Shipment terms:</span> FOB');
    expect(proformaSheetRows(pi(), {}).some((r) => r[0] === "Port of loading")).toBe(false);
  });

  it("a private-label proforma says Ship to — never 'Manufactured by'", () => {
    // Removed on the owner's instruction: the party shown there is where the
    // goods go, not who made them.
    const domesticPi = pi({ type: "domestic", currency: "INR", taxRate: 5, taxAmount: 0, taxableValue: 0 });
    const html = draw(<ProformaDocument pi={domesticPi} company={{}} />);
    expect(html).toMatch(/<p[^>]*>Ship to<\/p>/);
    expect(html).not.toMatch(/manufactur/i);
    expect(proformaSheetRows(domesticPi, {}).find((r) => r[0] === "Buyer")[3]).toBe("Ship to");
    expect(JSON.stringify(proformaSheetRows(domesticPi, {}))).not.toMatch(/manufactur/i);
    // Nor on the form that raises it, nor anywhere else in the client.
    expect(proformaForm("domestic", [domestic])).not.toMatch(/manufactur/i);
    // Nowhere in the client is a party called the maker of the goods. The one
    // place the word stands is the label the EXPORT INVOICE gives our own
    // block, "Manufacturer/Exporter" (spec 1, decisions/049) — which is us.
    expect(appSource).not.toMatch(/manufactured by/i);
    expect(appSource.replace(/Manufacturer\/Exporter/g, "")).not.toMatch(/manufactur/i);
    // An international proforma is unchanged: it still says Consignee.
    expect(draw(<ProformaDocument pi={pi()} company={{}} />)).toMatch(/<p[^>]*>Consignee<\/p>/);
  });

  it("with only one of the two, shows it and marks the other as missing", () => {
    const html = draw(<ProformaDocument pi={pi({ portOfLoading: "Mundra" })} company={{}} />);
    expect(html).toContain('<span class="muted">Port of loading:</span> Mundra');
    expect(html).toContain('<span class="muted">Destination port:</span> —');
  });
});
