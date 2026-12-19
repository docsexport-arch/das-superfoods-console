// The proforma's freight and deductions open the invoice form already filled
// (2026-12-19).
//
// The owner raised a proforma for Romco SRL with freight of 4,950 and a
// deduction of 1,316.25 for a short shipment on the previous consignment,
// then went to raise the invoice and found the boxes at zero: "that freight
// and deduction amount not shows there. only basic amount shows... i want to
// see the freight and deduction amount direct over there and then as per my
// requirement i will add into rate or make it separate."
//
// Class prevented: figures looked up on one screen and retyped on another;
// a deduction silently dropped so the invoice is raised for more than the
// buyer agreed; a sign flipped on the way across; and an invoice already
// raised having its own saved figures overwritten by the proforma's when it
// is edited later.
//
// Every buyer and figure in this file is made up except the shape of the
// Romco case, which is the one that prompted the change.
import React from "react";
import { describe, it, expect } from "vitest";
import { chargesForShipment, chargesTotal } from "../src/lib/money.js";

describe("the proforma's charges carry onto the invoice", () => {
  const romco = [
    { label: "Freight", amount: 4950 },
    { label: "short shipped in last shipment", amount: -1316.25 },
  ];

  it("splits the list into the invoice's freight box and its other box", () => {
    expect(chargesForShipment(romco)).toEqual({
      freight: 4950,
      otherAdj: -1316.25,
      otherReason: "short shipped in last shipment",
    });
  });

  /* The guarantee that matters: nothing is invented and nothing is lost. */
  it("the two boxes always add back up to the proforma's charges total", () => {
    for (const charges of [
      romco,
      [{ label: "Freight", amount: 100 }],
      [{ label: "Insurance", amount: 75.5 }, { label: "Discount", amount: -20 }],
      [{ label: "Ocean freight", amount: 800 }, { label: "Inland freight", amount: 150 }],
      [],
    ]) {
      const { freight, otherAdj } = chargesForShipment(charges);
      expect(freight + otherAdj).toBeCloseTo(chargesTotal(charges), 2);
    }
  });

  it("adds two freight rows together and keeps the rest apart", () => {
    const r = chargesForShipment([
      { label: "Ocean freight", amount: 800 },
      { label: "Inland freight", amount: 150 },
      { label: "Insurance", amount: 75.5 },
      { label: "Short shipped", amount: -20 },
    ]);
    expect(r.freight).toBe(950);
    expect(r.otherAdj).toBe(55.5);
    expect(r.otherReason).toBe("Insurance · Short shipped");
  });

  it("a deduction keeps its minus sign", () => {
    expect(chargesForShipment([{ label: "Credit note", amount: -500 }]).otherAdj).toBe(-500);
  });

  it("a proforma with no charges leaves the boxes at nought, as before", () => {
    expect(chargesForShipment([])).toEqual({ freight: 0, otherAdj: 0, otherReason: "" });
    expect(chargesForShipment(undefined)).toEqual({ freight: 0, otherAdj: 0, otherReason: "" });
  });

  it("a half-typed row, no name and no amount, is not carried", () => {
    expect(chargesForShipment([{ label: "", amount: 0 }, { label: "Freight", amount: 200 }]).freight).toBe(200);
  });

  /* The form reads pi.charges for a NEW invoice only. An invoice already
     raised shows what it was saved with — the proforma may have been edited
     since, and the paper has gone out on the invoice's own figures. */
  it("the form seeds from the proforma, and an edit keeps the invoice's own", () => {
    const src = readSource();
    expect(src).toContain("const fromPi = chargesForShipment(pi.charges);");
    expect(src).toContain("useState(saved.freight ?? fromPi.freight)");
    expect(src).toContain("useState(saved.otherAdj ?? fromPi.otherAdj)");
    expect(src).toContain('useState(saved.otherReason || (editing ? "" : fromPi.otherReason))');
  });

  it("the form says where the figures came from", () => {
    const src = readSource();
    expect(src).toContain("Carried from {pi.docNo}");
    expect(src).toContain("{!editing && chargeRows(pi.charges).length > 0 && (");
  });
});

import { readFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
const readSource = () =>
  readFileSync(join(dirname(fileURLToPath(import.meta.url)), "..", "src", "app.jsx"), "utf8")
    .replace(/\r\n/g, "\n");

/* ------------------------------------------- the real form, not the helper */
import { renderToString } from "react-dom/server";
import { AppCtx, ShipmentForm } from "../src/app.jsx";
import { emptyStore } from "../src/lib/db.js";

const admin = { id: "uuuuuuuu-uuuu-4uuu-8uuu-uuuuuuuuuuuu", email: "desk@example.com", access: {} };
const party = {
  id: "pppppppp-pppp-4ppp-8ppp-pppppppppppp", type: "international", buyerName: "Romco Trading SRL",
  buyerAddress: "Bucharest, Romania", consigneeName: "Romco Trading SRL", consigneeAddress: "Bucharest, Romania",
  country: "Romania", currency: "USD", shipmentTerm: "FOB", paymentTerm: "", conditions: "",
  portOfLoading: "Mundra", destinationPort: "Constanta", consigneeOptions: [], altBuyers: [], products: [],
};
const romcoPi = {
  id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa", docNo: "SFPI2627EXP062", date: "2026-12-18",
  type: "international", currency: "USD", partyId: party.id,
  buyerName: party.buyerName, buyerAddress: party.buyerAddress,
  consigneeName: party.consigneeName, consigneeAddress: party.consigneeAddress,
  consigneeOptions: [], portOfLoading: "Mundra", destinationPort: "Constanta",
  shipmentTerm: "FOB", paymentTerm: "", charges: [
    { label: "Freight", amount: 4950 },
    { label: "short shipped in last shipment", amount: -1316.25 },
  ],
  items: [{ id: "l1", name: "Sample Butter 340g", hsn: "20081100", boxQty: 240, rate: 17.77, mrp: 0,
    packsPerBox: 12, netWt: 4.08, grossWt: 4.6, batchNo: "", mfgDate: "", expDate: "" }],
};

const form = (extra = {}) => renderToString(
  <AppCtx.Provider value={{
    store: { ...emptyStore(), parties: [party], pis: [romcoPi], users: [admin] },
    user: admin, loading: false, refresh: async () => {}, isAdmin: true, can: () => true,
  }}><ShipmentForm pi={romcoPi} onSave={() => {}} onCancel={() => {}} {...extra} /></AppCtx.Provider>
).replace(/<!-- -->/g, "");

describe("the invoice form itself", () => {
  it("opens with the freight and the deduction already in their boxes", () => {
    const html = form();
    expect(html).toContain('value="4950"');
    expect(html).toContain('value="-1316.25"');
    expect(html).toContain("short shipped in last shipment");
  });

  it("says plainly where the figures came from", () => {
    const html = form();
    expect(html).toContain("Carried from");
    expect(html).toContain("SFPI2627EXP062");
    expect(html).toContain("$4,950.00");
    // The console writes a negative as $-1,316.25, sign after the symbol.
    expect(html).toContain("$-1,316.25");
  });

  it("the reason box is open, because the deduction has to be named", () => {
    expect(form()).toContain("Reason (required)");
  });
});
