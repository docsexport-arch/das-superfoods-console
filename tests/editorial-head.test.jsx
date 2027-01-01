// The editorial page head (the "Editorial desk" direction, chosen by the
// owner on 2026-12-19 from three rendered options).
//
// A page used to open with a label — "Invoice" — and the reader had to work
// the state out of the table. It now opens with a sentence, and two or three
// figures beside it.
//
// Class prevented: a headline sentence that disagrees with the table under
// it; a total added up across three currencies and shown as one number; "1
// invoices"; and a figure quoted for a page that has nothing on it yet.
//
// Every buyer, figure and currency in this file is made up.
import React from "react";
import { describe, it, expect } from "vitest";
import { renderToString } from "react-dom/server";
import { PageHead, Figures } from "../src/ui.jsx";
import { invoiceBrief, proformaBrief, partyBrief, quotationBrief } from "../src/lib/briefing.js";

const draw = (el) => renderToString(el).replace(/<!-- -->/g, "");
const inv = (over = {}) => ({
  date: "2026-12-12", exchangeRate: 0,
  commercialInvoice: { currency: "USD", total: 1000 },
  taxInvoice: { grandTotal: 1000 }, packingList: { totalBoxes: 100 },
  containers: [], containerNo: "", ...over,
});

/* One made-up rate, in force from the date it was notified. */
const rates = { rates: [{ effectiveFrom: "2026-11-20", usdRate: 90 }], standing: 0 };

describe("the sentence under the headline", () => {
  it("counts the invoices raised and the proformas still waiting", () => {
    const b = invoiceBrief([inv(), inv(), inv()], [{ id: "a" }, { id: "b" }]);
    expect(b.line).toBe("3 invoices raised · 2 proformas waiting to be invoiced.");
  });

  it("says one invoice, not 1 invoices", () => {
    expect(invoiceBrief([inv()], [{ id: "a" }]).line)
      .toBe("1 invoice raised · 1 proforma waiting to be invoiced.");
  });

  it("an empty console says so rather than showing a row of noughts", () => {
    const b = invoiceBrief([], []);
    expect(b.line).toBe("Nothing invoiced yet · nothing waiting to be invoiced.");
    expect(b.figures).toEqual([]);
    expect(proformaBrief([]).line).toBe("No proformas raised yet.");
    expect(partyBrief([]).line).toBe("No parties on file yet.");
    expect(quotationBrief([]).line).toBe("No quotations raised yet.");
  });

  /* What the buyer was billed, read in dollars whatever the document was
     raised in, and the containers actually packed. The box count is gone:
     the owner asked for it off this head on 2027-01-01. */
  it("reads what was billed in dollars, and counts the containers packed", () => {
    const b = invoiceBrief([
      inv({ commercialInvoice: { currency: "USD", total: 30084 },
        containers: [{ no: "MSNU2321226" }, { no: "UETU3153540" }] }),
      inv({ commercialInvoice: { currency: "INR", total: 450000 }, date: "2026-12-15",
        containerNo: "TGHU1100455" }),
    ], [], rates);
    expect(b.figures).toEqual([
      { label: "Invoiced value", value: "$35,084.00", note: "at the rate on each document date" },
      { label: "Containers", value: "3" },
    ]);
  });

  it("counts no boxes on the invoice head at all", () => {
    const b = invoiceBrief([inv(), inv()], [], rates);
    expect(JSON.stringify(b.figures)).not.toContain("Boxes");
  });

  it("takes the commercial invoice, not the tax invoice with its IGST", () => {
    const b = invoiceBrief([
      inv({ commercialInvoice: { currency: "USD", total: 1000 }, taxInvoice: { grandTotal: 94500 } }),
    ], [], rates);
    expect(b.figures[0].value).toBe("$1,000.00");
  });

  it("leaves the container figure off when no container was ever typed", () => {
    const b = invoiceBrief([inv()], [], rates);
    expect(b.figures.map((f) => f.label)).toEqual(["Invoiced value"]);
  });

  /* The rupee invoice is read at the rate in force on ITS date, not at
     whatever the list says today. */
  it("reads a rupee invoice at the rate in force when it was raised", () => {
    const book = { rates: [
      { effectiveFrom: "2026-11-20", usdRate: 90 },
      { effectiveFrom: "2026-12-20", usdRate: 100 },
    ], standing: 0 };
    const early = invoiceBrief([inv({ commercialInvoice: { currency: "INR", total: 450000 }, date: "2026-12-01" })], [], book);
    const later = invoiceBrief([inv({ commercialInvoice: { currency: "INR", total: 450000 }, date: "2026-12-25" })], [], book);
    expect(early.figures[0].value).toBe("$5,000.00");
    expect(later.figures[0].value).toBe("$4,500.00");
  });

  it("leaves out an invoice no rate reaches, and says how many", () => {
    const b = invoiceBrief([
      inv({ commercialInvoice: { currency: "USD", total: 30084 } }),
      inv({ commercialInvoice: { currency: "INR", total: 450000 }, date: "2026-10-01" }),
    ], [], rates);
    expect(b.figures[0].value).toBe("$30,084.00");
    expect(b.figures[0].note).toBe("1 left out — no rate reaches its date");
  });

  it("a proforma already invoiced leaves the open count but stays in the record", () => {
    const list = [
      { currency: "USD", grandTotal: 30084, totalBoxes: 900, linkedFinalInvoiceId: "" },
      { currency: "USD", grandTotal: 34208, totalBoxes: 700, linkedFinalInvoiceId: "" },
      { currency: "USD", grandTotal: 9000, totalBoxes: 200, linkedFinalInvoiceId: "f1" },
    ];
    const b = proformaBrief(list, rates);
    expect(b.line).toBe("2 proformas still open · 1 already invoiced.");
    expect(b.figures).toEqual([
      { label: "Open order value", value: "$64,292.00", note: "at the rate on each document date" },
    ]);
  });

  /* The one that matters: dollars and rupees still do not add up. They are
     not added — each is read into dollars at the rate its own date carries,
     and one no rate reaches is left out and counted. */
  it("reads both currencies into dollars rather than adding them raw", () => {
    const b = proformaBrief([
      { currency: "USD", grandTotal: 30084, date: "2026-12-01", linkedFinalInvoiceId: "" },
      { currency: "INR", grandTotal: 450000, date: "2026-12-01", linkedFinalInvoiceId: "" },
    ], rates);
    expect(b.figures.map((f) => f.label)).toEqual(["Open order value"]);
    expect(b.figures[0].value).toBe("$35,084.00");
  });

  it("counts no boxes on the proforma head at all", () => {
    const b = proformaBrief([
      { currency: "USD", grandTotal: 30084, totalBoxes: 900, date: "2026-12-01", linkedFinalInvoiceId: "" },
    ], rates);
    expect(JSON.stringify(b.figures)).not.toContain("Boxes");
  });

  it("says nothing at all when no rate reaches any open proforma", () => {
    const b = proformaBrief([
      { currency: "INR", grandTotal: 450000, date: "2026-10-01", linkedFinalInvoiceId: "" },
    ], rates);
    expect(b.figures).toEqual([]);
  });

  it("splits the parties the way the console does, international and India", () => {
    expect(partyBrief([
      { type: "international" }, { type: "international" }, { type: "india" },
    ]).line).toBe("2 international buyers · 1 India (private label).");
  });

  it("counts the quotations", () => {
    expect(quotationBrief([{ id: "a" }, { id: "b" }]).line).toBe("2 quotations raised, newest first.");
  });
});

describe("how the head is drawn", () => {
  it("the headline is the serif, and the sentence sits under it", () => {
    const html = draw(<PageHead title="Invoice" line="3 invoices raised." />);
    expect(html).toContain("font-display");
    expect(html).toContain("Invoice");
    expect(html).toContain("3 invoices raised.");
    // the sentence follows the heading, it does not sit beside it
    expect(html.indexOf("Invoice")).toBeLessThan(html.indexOf("3 invoices raised."));
  });

  it("a page with no sentence draws no empty line", () => {
    const html = draw(<PageHead title="Reports" />);
    expect(html).not.toContain("mt-2 text-sm");
  });

  it("the figures take the warm panel and the mono face", () => {
    const html = draw(<Figures items={[{ label: "Boxes shipped", value: "1,600" }]} />);
    expect(html).toContain("Boxes shipped");
    expect(html).toContain("1,600");
    expect(html).toContain("var(--panel)");
    expect(html).toContain("font-num");
  });

  it("no figures means nothing is drawn at all, not an empty strip", () => {
    expect(draw(<Figures items={[]} />)).toBe("");
    expect(draw(<Figures />)).toBe("");
  });
});
