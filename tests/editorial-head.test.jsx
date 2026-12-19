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
  taxInvoice: { grandTotal: 1000 }, packingList: { totalBoxes: 100 },
  containers: [], containerNo: "", ...over,
});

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

  it("adds up the value, the boxes and the containers actually packed", () => {
    const b = invoiceBrief([
      inv({ taxInvoice: { grandTotal: 118250 }, packingList: { totalBoxes: 900 },
        containers: [{ no: "MSNU2321226" }, { no: "UETU3153540" }] }),
      inv({ taxInvoice: { grandTotal: 91433 }, packingList: { totalBoxes: 700 }, containerNo: "TGHU1100455" }),
    ], []);
    expect(b.figures).toEqual([
      { label: "Invoiced value", value: "₹2,09,683.00" },
      { label: "Boxes shipped", value: "1,600" },
      { label: "Containers", value: "3" },
    ]);
  });

  it("leaves the container figure off when no container was ever typed", () => {
    const b = invoiceBrief([inv()], []);
    expect(b.figures.map((f) => f.label)).toEqual(["Invoiced value", "Boxes shipped"]);
  });

  it("a proforma already invoiced leaves the open count but stays in the record", () => {
    const list = [
      { currency: "USD", grandTotal: 30084, totalBoxes: 900, linkedFinalInvoiceId: "" },
      { currency: "USD", grandTotal: 34208, totalBoxes: 700, linkedFinalInvoiceId: "" },
      { currency: "USD", grandTotal: 9000, totalBoxes: 200, linkedFinalInvoiceId: "f1" },
    ];
    const b = proformaBrief(list);
    expect(b.line).toBe("2 proformas still open · 1 already invoiced.");
    expect(b.figures).toEqual([
      { label: "Open order value", value: "$64,292.00" },
      { label: "Boxes on order", value: "1,600" },
    ]);
  });

  /* The one that matters: dollars and rupees do not add up, so the value is
     left out rather than quoted wrong. The box count still holds. */
  it("will not add two currencies together", () => {
    const b = proformaBrief([
      { currency: "USD", grandTotal: 30084, totalBoxes: 900, linkedFinalInvoiceId: "" },
      { currency: "INR", grandTotal: 250000, totalBoxes: 700, linkedFinalInvoiceId: "" },
    ]);
    expect(b.figures.map((f) => f.label)).toEqual(["Boxes on order"]);
    expect(b.figures[0].value).toBe("1,600");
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
