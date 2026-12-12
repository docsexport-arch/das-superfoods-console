// Other charges on a proforma (db/037, decisions/067): what the goods are
// not — transportation, lab report, documentation — typed as a name and an
// amount, added after the goods and after the tax.
//
// Class prevented: a charge agreed with the buyer that has nowhere to live,
// so it is typed into a product line and corrupts the box count; an amount
// on the proforma with no word saying what it is for; a charge that prints
// but is left out of the grand total, or counted twice; a proforma raised
// before today reading differently than it did.
//
// Every buyer, figure and charge in this file is made up.
import React from "react";
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { renderToString } from "react-dom/server";
import { AppCtx, ProformaForm, ProformaDocument } from "../src/app.jsx";
import { emptyStore, partyFromRow, proformaFromRow } from "../src/lib/db.js";
import { proformaTotals, chargeRows, chargesTotal } from "../src/lib/money.js";
import { proformaModel, proformaSheetRows } from "../src/lib/documents.js";
import { PROFORMA_KEYS, pick } from "../src/lib/payloads.js";
import { PROFORMA_REPORT } from "../src/lib/reports.js";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const read = (...p) => readFileSync(join(ROOT, ...p), "utf8").replace(/\r\n/g, "\n");
const sql = read("db", "037_proforma_other_charges.sql");
const fn = /create or replace function public\.save_proforma\([\s\S]*?\n\$\$;/.exec(sql)[0];

const line = { id: "l1", name: "Sample product 350g", hsn: "18069090", boxQty: 100, rate: 955, mrp: 900, packsPerBox: 12 };
const CHARGES = [{ label: "Transportation charges", amount: 18500 }, { label: "Lab report charges", amount: 4250 }];

describe("the arithmetic", () => {
  it("adds the charges after the goods on an international proforma", () => {
    const t = proformaTotals({ items: [line], type: "international", charges: CHARGES });
    expect(t.total).toBe(95500);          // the goods alone
    expect(t.charges).toBe(22750);
    expect(t.goods).toBe(95500);
    expect(t.grand).toBe(118250);
  });

  it("adds them after the tax on a private-label proforma — a charge is not taxed", () => {
    const t = proformaTotals({ items: [line], type: "domestic", taxRate: 18, charges: CHARGES });
    expect(t.taxable).toBe(90000);
    expect(t.tax).toBe(16200);
    expect(t.goods).toBe(106200);
    expect(t.grand).toBe(128950);         // 106,200 + 22,750, the charges untaxed
  });

  it("a proforma with no charges comes to exactly what it always did", () => {
    const без = proformaTotals({ items: [line], type: "international" });
    expect(без.charges).toBe(0);
    expect(без.grand).toBe(95500);
  });

  it("a half-typed row counts for nothing until it says something", () => {
    expect(chargeRows([{ label: "", amount: "" }])).toHaveLength(0);
    expect(chargesTotal([{ label: "", amount: "" }, { label: "Document charges", amount: "750" }])).toBe(750);
    // a name with no amount is kept: it is a line the buyer will read
    expect(chargeRows([{ label: "Document charges", amount: "" }])).toHaveLength(1);
  });

  it("rounds to the paisa, once", () => {
    expect(chargesTotal([{ label: "a", amount: 0.105 }, { label: "b", amount: 0.105 }])).toBe(0.21);
  });
});

const pi = proformaFromRow({
  id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa", doc_no: "SFPI2627EXP049", doc_date: "2026-11-25", type: "international",
  buyer_name: "Sample Importers Ltd", buyer_address: "Somewhere", consignee_name: "", consignee_address: "",
  consignee_options: [], shipment_term: "FOB", payment_term: "50% advance", conditions: "", currency: "USD",
  items: [line], total_boxes: 100, total_value: 95500, taxable_value: 90000, tax_rate: 0, tax_amount: 0,
  charges: CHARGES, charges_total: 22750, grand_total: 118250, updated_at: "2026-11-25T06:00:00Z",
});

describe("what the buyer receives", () => {
  it("the printed page gives each charge a line of its own, between the goods and the grand total", () => {
    const rows = proformaModel(pi).totals.map((r) => r.map((c) => c.text));
    const flat = rows.map((r) => r.join(" | "));
    const goods = flat.findIndex((r) => r.startsWith("Total"));
    const transport = flat.findIndex((r) => r.startsWith("Transportation charges"));
    const lab = flat.findIndex((r) => r.startsWith("Lab report charges"));
    const grand = flat.findIndex((r) => r.startsWith("Grand total"));
    expect(goods).toBeGreaterThan(-1);
    expect(transport).toBeGreaterThan(goods);
    expect(lab).toBeGreaterThan(transport);
    expect(grand).toBeGreaterThan(lab);
    expect(flat[transport]).toContain("18,500.00");
  });

  it("the Excel sheet says the same, in the same order", () => {
    const rows = proformaSheetRows(pi);
    const at = rows.findIndex((r) => r[5] === "Transportation charges");
    expect(at).toBeGreaterThan(-1);
    expect(rows[at][6]).toBe(18500);
    expect(rows[at + 1][5]).toBe("Lab report charges");
    expect(rows[at + 2][5]).toBe("Grand total (USD)");
    expect(rows[at + 2][6]).toBe(118250);
  });

  it("a proforma with none prints no extra line at all", () => {
    const plain = { ...pi, charges: [], chargesTotal: 0, grandTotal: 95500 };
    const flat = proformaModel(plain).totals.map((r) => r.map((c) => c.text).join(" | "));
    expect(flat).toHaveLength(2);         // the goods' total, then the grand total
    expect(flat[1]).toContain("Grand total");
  });

  it("the printed page carries the charge in the document", () => {
    const admin = { id: "u1", name: "Sai Admin", email: "sai@example.com", role: "admin", active: true, sections: [] };
    const html = renderToString(
      <AppCtx.Provider value={{ store: { ...emptyStore(), users: [admin] }, user: admin, loading: false, refresh: async () => {}, isAdmin: true, can: () => true }}>
        <ProformaDocument pi={pi} company={{ name: "Example Foods" }} />
      </AppCtx.Provider>).replace(/<!-- -->/g, "");
    expect(html).toContain("Transportation charges");
    // the console prints figures in Indian grouping, as it always has
    expect(html).toContain("1,18,250.00");
  });

  it("a report counts them", () => {
    expect(PROFORMA_REPORT.map((c) => c.label)).toContain("Other charges");
    expect(PROFORMA_REPORT.find((c) => c.label === "Other charges").value(pi)).toBe(22750);
  });
});

const party = partyFromRow({
  id: "p1", type: "international", buyer_name: "Sample Importers Ltd", buyer_address: "Somewhere",
  consignee_name: "", consignee_address: "", consignee_options: [], alt_buyers: [], country: "United Kingdom",
  currency: "USD", shipment_term: "FOB", payment_term: "50% advance", conditions: "",
}, []);
const admin = { id: "u1", name: "Sai Admin", email: "sai@example.com", role: "admin", active: true, sections: [] };
const draw = (node) => renderToString(
  <AppCtx.Provider value={{ store: { ...emptyStore(), parties: [party], users: [admin] }, user: admin, loading: false, refresh: async () => {}, isAdmin: true, can: () => true }}>
    {node}
  </AppCtx.Provider>).replace(/<!-- -->/g, "");
const noop = { onSave: () => {}, onSaveDraft: () => {}, onCancel: () => {} };
const form = (() => {
  const src = read("src", "app.jsx");
  return src.slice(src.indexOf("function ProformaForm("), src.indexOf("function ProformaDocument("));
})();

describe("the form", () => {
  it("offers the charges under the product lines, empty to begin with", () => {
    const html = draw(<ProformaForm type="international" {...noop} />);
    const lines = html.indexOf("+ Add product from the party master");
    const panel = html.indexOf(">Other charges</p>");
    expect(panel).toBeGreaterThan(lines);
    expect(html).toContain("Add a charge");
    expect(html).toContain("None. The proforma shows the goods and the grand total");
  });

  it("names the desk uses most are offered, not forced", () => {
    const html = draw(<ProformaForm type="international" {...noop} />);
    for (const n of ["Transportation charges", "Lab report charges", "Document charges"]) {
      expect(html).toContain(`value="${n}"`);
    }
    expect(html).toContain('id="charge-names"');
  });

  it("an edited proforma opens on the charges it was raised with", () => {
    const html = draw(<ProformaForm type="international" editing={pi} {...noop} />);
    expect(html).toContain('value="Transportation charges"');
    expect(html).toContain('value="18500"');
  });

  it("what is sent is the typed rows, trimmed, and the grand total includes them", () => {
    expect(form).toContain("charges: chargesToSave(),");
    expect(form).toContain("grandTotal, linkedFinalInvoiceId: null,");
    expect(form).toContain("terms, paymentTerm, charges,");   // a draft keeps them
    expect(PROFORMA_KEYS).toContain("charges");
    expect(Object.keys(pick({ charges: CHARGES, nonsense: 1 }, PROFORMA_KEYS))).toEqual(["charges"]);
  });
});

describe("what the database does with them", () => {
  it("a proforma has a list of its own and a total, never null", () => {
    expect(sql).toContain("add column if not exists charges jsonb not null default '[]'::jsonb");
    expect(sql).toContain("add column if not exists charges_total numeric(14,2) not null default 0");
  });

  it("a row with an amount but no name is refused", () => {
    expect(fn).toContain("Name every charge you have put an amount against.");
  });

  it("a row with neither is dropped rather than stored", () => {
    expect(fn).toMatch(/where btrim\(coalesce\(e ->> 'label', ''\)\) <> '' or public\._num\(e ->> 'amount'/);
  });

  it("the grand total is worked out once, and the charges are in it both times", () => {
    expect(fn.match(/case when v_intl then v_total else v_taxable \+ v_tax end \+ v_extra/g)).toHaveLength(2);
  });

  it("the goods' own figures are left alone, so the invoice still works from the lines", () => {
    expect(fn).toContain("total_value = v_total, taxable_value = v_taxable");
    expect(fn).not.toMatch(/total_value = v_total \+ v_extra/);
  });

  it("there is a ceiling, and a limit on the name", () => {
    expect(fn).toContain("up to 12 other charges");
    expect(fn).toContain("up to 60 characters");
  });

  it("nothing is dropped by the migration", () => {
    expect(sql).not.toMatch(/drop (table|column)/i);
  });
});
