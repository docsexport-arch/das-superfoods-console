// The payment term travels and stays editable (decisions/064): typed once on
// the party, shown and rewordable on the proforma, shown and rewordable again
// on the invoice raised against it.
//
// Class prevented: a proforma printing a term that no longer matches what was
// agreed, because the only place to change it was the party master; rewording
// one order's term quietly changing the party, and so every later order; an
// invoice printing the proforma's wording when the dates have since moved; an
// invoice raised before db/036 losing its payment line altogether.
//
// Every buyer, number and figure in this file is made up.
import React from "react";
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { renderToString } from "react-dom/server";
import { AppCtx, ProformaForm, ShipmentForm } from "../src/app.jsx";
import { emptyStore, partyFromRow, proformaFromRow, shipmentFromRow } from "../src/lib/db.js";
import { shipmentLines } from "../src/lib/shipment-docs.js";
import { SHIPMENT_KEYS } from "../src/lib/payloads.js";
import { INVOICE_REPORT } from "../src/lib/reports.js";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const read = (...p) => readFileSync(join(ROOT, ...p), "utf8").replace(/\r\n/g, "\n");
const appSource = read("src", "app.jsx");
const proformaForm = appSource.slice(appSource.indexOf("function ProformaForm("), appSource.indexOf("function ProformaDocument("));
const shipmentForm = appSource.slice(appSource.indexOf("function ShipmentForm("), appSource.indexOf("function ShipmentDocuments("));
const migration = read("db", "036_shipment_payment_term.sql");

const STANDING = "50% advance with Proforma Invoice confirmation; 50% balance against scanned BL copy.";
const THIS_ORDER = "Pay 50% (31,248.00 $) upfront via T/T, remaining balance in mid-January";

const party = (over = {}) => partyFromRow({
  id: "22222222-2222-4222-8222-222222222222", type: "international", buyer_name: "Sample Importers Ltd",
  buyer_address: "Somewhere", consignee_name: "", consignee_address: "", consignee_options: [], alt_buyers: [],
  country: "United Kingdom", currency: "USD", shipment_term: "FOB", payment_term: STANDING, conditions: "", ...over,
}, []);
const line = { id: "l1", name: "Sample product 340g", hsn: "20081100", boxQty: 240, rate: 17.77, mrp: 0,
  netWt: 1.36, grossWt: 1.52, packsPerBox: 4, weightPerPackG: 340, packWeightUnit: "g" };
const proforma = (over = {}) => proformaFromRow({
  id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa", doc_no: "PI/25-26/014", doc_date: "2026-10-03", type: "international",
  party_id: "22222222-2222-4222-8222-222222222222", buyer_name: "Sample Importers Ltd", buyer_address: "Somewhere",
  consignee_name: "", consignee_address: "", consignee_options: [], port_of_loading: "Mundra", destination_port: "Jebel Ali",
  shipment_term: "FOB", payment_term: THIS_ORDER, conditions: "", currency: "USD", items: [line],
  tax_rate: 0, updated_at: "2026-10-03T06:00:00Z", ...over,
});
const admin = { id: "u1", name: "Sai Admin", email: "sai@example.com", role: "admin", active: true, sections: [] };
const draw = (node, parties = [party()]) => renderToString(
  <AppCtx.Provider value={{ store: { ...emptyStore(), parties, users: [admin] }, user: admin, loading: false, refresh: async () => {}, isAdmin: true, can: () => true }}>
    {node}
  </AppCtx.Provider>).replace(/<!-- -->/g, "");
const noop = { onSave: () => {}, onSaveDraft: () => {}, onCancel: () => {} };
const termBox = (html, label) => {
  const at = html.indexOf(`aria-label="${label}"`);
  if (at < 0) return undefined;
  const from = html.indexOf(">", at) + 1;
  return html.slice(from, html.indexOf("</textarea>", from));
};

describe("the proforma form", () => {
  it("starts from the party's standing term, in a box that can be typed in", () => {
    const html = draw(<ProformaForm type="international" {...noop} />);
    expect(termBox(html, "Payment term for this proforma")).toBe(STANDING);
    expect(html).toContain("It starts as the party&#x27;s standing term");
  });

  it("an edited proforma opens on its own wording, not the party's", () => {
    const html = draw(<ProformaForm type="international" editing={proforma()} {...noop} />);
    expect(termBox(html, "Payment term for this proforma")).toBe(THIS_ORDER);
    // and the party's is still in sight, so the desk can see what it departed from
    expect(html).toContain("The party&#x27;s standing term: " + STANDING);
    expect(html).toContain("Use the party&#x27;s term");
  });

  it("a party with no term says so, instead of printing a blank line", () => {
    const html = draw(<ProformaForm type="international" {...noop} />, [party({ payment_term: "" })]);
    expect(termBox(html, "Payment term for this proforma")).toBe("");
    expect(html).toContain("This party has no payment term saved");
    // nothing to go back to, so nothing is offered
    expect(html).not.toContain("Use the party&#x27;s term");
  });

  it("what is saved is the box, and the party is never written to", () => {
    expect(proformaForm).toContain("paymentTerm: paymentTerm.trim(), shipmentTerm: party.shipmentTerm");
    expect(proformaForm).toContain("setPaymentTerm(partyPay(next));");  // another party, its own term
    expect(proformaForm).toContain("terms, paymentTerm,");               // a draft keeps the wording
    // the form never writes a party row
    expect(proformaForm).not.toMatch(/save_party|savePartyFromProforma/);
  });

  it("a hand-typed proforma uses the same one box", () => {
    const html = draw(<ProformaForm type="international" {...noop} />, []);
    expect(html).toContain('aria-label="Payment term for this proforma"');
    expect(html).toContain("the invoice raised against it starts from this wording");
    // the typed block no longer carries a second box for it
    const typed = html.slice(html.indexOf("Buyer and terms, typed by hand"), html.indexOf("Payment term"));
    expect(typed).not.toContain("Payment term");
  });
});

describe("the invoice form", () => {
  it("starts from the proforma's wording", () => {
    const html = draw(<ShipmentForm pi={proforma()} {...noop} error="" />);
    expect(termBox(html, "Payment term on this invoice")).toBe(THIS_ORDER);
    expect(html).toContain("It starts as the proforma&#x27;s wording");
  });

  it("an edited invoice opens on its own wording, with the proforma's in sight", () => {
    const shipment = shipmentFromRow({
      id: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb", doc_no: "DS-INV-2026-0007", doc_date: "2026-12-06",
      proforma_id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa", proforma_no: "PI/25-26/014", buyer_name: "Sample Importers Ltd",
      exchange_rate: 83.25, payment_term: "Balance settled on 10 January against the scanned BL",
      tax_invoice: { consignee: "TO THE ORDER" }, commercial_invoice: { currency: "USD" }, packing_list: {},
      items: [line], updated_at: "2026-12-06T06:00:00Z",
    });
    const html = draw(<ShipmentForm pi={proforma()} editing={shipment} {...noop} error="" />);
    expect(termBox(html, "Payment term on this invoice")).toBe("Balance settled on 10 January against the scanned BL");
    expect(html).toContain("On the proforma: " + THIS_ORDER);
    expect(html).toContain("Use the proforma&#x27;s term");
  });

  it("the wording is sent with the invoice and kept in a draft", () => {
    expect(shipmentForm).toContain("preCarriage, portOfReceipt, paymentTerm,");
    expect(SHIPMENT_KEYS).toContain("paymentTerm");
  });
});

describe("what the three documents print", () => {
  const pi = proforma();
  it("the invoice's own wording when it has one", () => {
    const lines = shipmentLines({ portOfLoading: "Mundra", incoterm: "CIF", paymentTerm: "Balance on 10 January" }, pi);
    expect(lines.join("\n")).toContain("Payment terms: Balance on 10 January");
    expect(lines.join("\n")).not.toContain(THIS_ORDER);
  });

  it("the proforma's when the invoice has none — an invoice raised before db/036", () => {
    const lines = shipmentLines({ portOfLoading: "Mundra", incoterm: "CIF", paymentTerm: "" }, pi);
    expect(lines.join("\n")).toContain("Payment terms: " + THIS_ORDER);
  });

  it("no payment line at all when neither has one, rather than an empty label", () => {
    const lines = shipmentLines({ portOfLoading: "Mundra" }, proforma({ payment_term: "" }));
    expect(lines.join("\n")).not.toContain("Payment terms");
  });

  it("a report carries the invoice's term", () => {
    expect(INVOICE_REPORT.map((c) => c.label)).toContain("Payment term");
    expect(INVOICE_REPORT.find((c) => c.label === "Payment term").value({ paymentTerm: "x" })).toBe("x");
  });
});

describe("what the database does with it", () => {
  it("an invoice has a term of its own, never null", () => {
    expect(migration).toContain("add column if not exists payment_term text not null default ''");
  });

  it("an edit keeps the wording it was not sent — an older browser cannot wipe it", () => {
    expect(migration).toContain("payment_term = coalesce(p ->> 'paymentTerm', payment_term)");
  });

  it("a new invoice falls back to its proforma's wording", () => {
    expect(migration).toContain("coalesce(nullif(p ->> 'paymentTerm', ''), v_pi.payment_term, '')");
  });

  it("nothing is dropped by the migration", () => {
    expect(migration).not.toMatch(/drop (table|column)/i);
  });
});
