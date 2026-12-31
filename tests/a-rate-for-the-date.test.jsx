// A rate for the date (db/057, 2026-12-31).
//
// The owner: "as you can see there is big fluctuation in currency now, we are
// not able to fix it for a year or a month. we have to rate for the invoice
// date, when invoice created... it is fixed on invoice date finalized" — and
// then, on fetching it automatically, "we hold this API plan, Do someting we
// will put manualy Exchnage rate there."
//
// Class prevented: a rate notified AFTER a shipment sailed being used to read
// it; a figure quietly leaning on the standing rate without saying so; and a
// rate arriving from anywhere but the desk's own typing.
//
// Every buyer and figure in this file is made up.
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import React from "react";
import { renderToString } from "react-dom/server";
import { usdRateOn, rateBook, rupeesPerUnit, valueIn, readIn, rateSources, rateSourceFor } from "../src/lib/analytics.js";
import { AppCtx, CompanyPage } from "../src/app.jsx";
import { emptyStore } from "../src/lib/db.js";

const RATES = [
  { effectiveFrom: "2026-11-20", usdRate: 92.40, notification: "33/2026" },
  { effectiveFrom: "2026-12-05", usdRate: 92.85, notification: "34/2026" },
  { effectiveFrom: "2026-12-18", usdRate: 92.30, notification: "35/2026" },
];
const book = (standing = 0) => ({ rates: RATES, standing });
const line = (over = {}) => ({ currency: "INR", exchangeRate: 1, value: 4451775, date: "2026-12-12", ...over });

describe("which rate a date gets", () => {
  it("takes the rate in force on the day, not the nearest one", () => {
    // 12 Dec falls under the 5 Dec notification, even though 18 Dec is nearer.
    expect(usdRateOn("2026-12-12", book()).rate).toBe(92.85);
    expect(usdRateOn("2026-12-12", book()).notification).toBe("34/2026");
  });

  it("takes a rate on the very day it comes into force", () => {
    expect(usdRateOn("2026-12-05", book()).rate).toBe(92.85);
    expect(usdRateOn("2026-12-04", book()).rate).toBe(92.40);
  });

  /* A notification issued after a shipment sailed was not in force when it
     sailed, however close it is. */
  it("never reaches forward to a rate notified later", () => {
    expect(usdRateOn("2026-11-19", book()).rate).toBe(0);
    expect(usdRateOn("2026-11-19", book()).source).toBe("none");
  });

  it("falls back to the standing rate where the list does not reach", () => {
    const found = usdRateOn("2026-11-19", book(88));
    expect(found.rate).toBe(88);
    expect(found.source).toBe("standing");
  });

  it("stays the newest rate for every date after it", () => {
    expect(usdRateOn("2027-06-01", book()).rate).toBe(92.30);
  });

  it("says nothing when there is no list and no standing rate", () => {
    expect(usdRateOn("2026-12-12", 0).rate).toBe(0);
    expect(usdRateOn("", book()).rate).toBe(0);
  });

  it("ignores a row with no date or no rate rather than guessing at it", () => {
    const messy = { rates: [...RATES, { effectiveFrom: "", usdRate: 99 }, { effectiveFrom: "2027-01-01", usdRate: 0 }], standing: 0 };
    expect(usdRateOn("2027-02-01", messy).rate).toBe(92.30);
  });

  it("reads the list however it was ordered", () => {
    const backwards = { rates: [...RATES].reverse(), standing: 0 };
    expect(usdRateOn("2026-12-12", backwards).rate).toBe(92.85);
  });

  /* Every one of these used to take a bare number. They still do. */
  it("still understands a plain standing rate, as it was called before", () => {
    expect(usdRateOn("2026-12-12", 90).rate).toBe(90);
    expect(rateBook(90).standing).toBe(90);
    expect(rateBook(90).rows).toEqual([]);
  });
});

describe("reading a rupee sale in dollars", () => {
  it("uses the rate in force on the invoice date", () => {
    // ₹44,51,775 ÷ 92.85
    expect(valueIn(line(), "USD", book())).toBe(47945.88);
  });

  /* The owner's rule, in one test: move the date and the figure moves with
     it, because the date is the only thing that decides the rate. */
  it("changes when the invoice date changes, and only then", () => {
    expect(valueIn(line({ date: "2026-12-20" }), "USD", book())).toBe(48231.58);
    expect(valueIn(line({ date: "2026-11-21" }), "USD", book())).toBe(48179.38);
    // same date, read twice, a year apart in real time: the same figure
    expect(valueIn(line(), "USD", book())).toBe(valueIn(line(), "USD", book()));
  });

  it("is left out, not guessed at, when no rate reaches its date", () => {
    expect(valueIn(line({ date: "2026-01-04" }), "USD", book())).toBe(null);
  });

  it("leaves a rupee sale alone when the page is read in rupees", () => {
    expect(valueIn(line(), "INR", book())).toBe(4451775);
  });

  it("does not touch a dollar sale that carries its own rate", () => {
    expect(valueIn(line({ currency: "USD", exchangeRate: 92, value: 70392 }), "USD", book())).toBe(70392);
  });
});

describe("saying which rate was used", () => {
  it("names the list when the list answered", () => {
    expect(rateSourceFor(line(), "USD", book(88))).toBe("list");
  });

  it("names the standing rate when it had to fall back", () => {
    expect(rateSourceFor(line({ date: "2026-01-04" }), "USD", book(88))).toBe("standing");
  });

  it("names nothing when neither reached", () => {
    expect(rateSourceFor(line({ date: "2026-01-04" }), "USD", book())).toBe("none");
  });

  it("counts them for the page", () => {
    const rows = [line(), line({ date: "2026-11-25" }), line({ date: "2026-01-04" })];
    expect(rateSources(rows, "USD", book(88))).toEqual({ document: 0, list: 2, standing: 1, none: 0 });
  });

  it("reports the fallback as an estimate in readIn", () => {
    const read = readIn([line(), line({ date: "2026-01-04" })], "USD", book(88));
    expect(read.converted).toBe(2);
    expect(read.estimated).toBe(1);        // only the one that fell back
    expect(read.dropped).toBe(0);
  });
});

describe("a dollar document with no rate of its own", () => {
  it("takes the list rate for its date rather than being dropped", () => {
    const { rate, source } = rupeesPerUnit({ currency: "USD", exchangeRate: 0, date: "2026-12-12" }, book());
    expect(rate).toBe(92.85);
    expect(source).toBe("list");
  });

  it("still prefers the rate typed on the document itself", () => {
    const { rate, source } = rupeesPerUnit({ currency: "USD", exchangeRate: 92, date: "2026-12-12" }, book());
    expect(rate).toBe(92);
    expect(source).toBe("document");
  });
});

describe("the rules the migration has to keep", () => {
  const sql = readFileSync(new URL("../db/057_a_rate_for_the_date.sql", import.meta.url), "utf8");

  it("writes only through a function, never from the browser", () => {
    // A read policy and no insert, update or delete policy is what refuses
    // a direct write from the browser, an admin included.
    expect(sql).toMatch(/create policy exchange_rates_read on public\.exchange_rates for select/);
    // "for update" also appears in the function's own SELECT ... FOR UPDATE,
    // so this looks for a POLICY for one of the three, which is the thing
    // that would open a direct write from the browser.
    expect(sql).not.toMatch(/create policy[\s\S]{0,120}?for (insert|update|delete)/i);
    expect(sql).toMatch(/grant execute on function public\.save_exchange_rate/);
  });

  it("refuses two live rates on one date, so a document never has to choose", () => {
    expect(sql).toMatch(/create unique index if not exists exchange_rates_date_live[\s\S]*?where deleted_at is null/);
  });

  it("guards the decimal point, which is the mistake this screen can make", () => {
    expect(sql).toMatch(/v_rate < 10 or v_rate > 500/);
  });

  it("takes today in India, never in UTC", () => {
    expect(sql).not.toMatch(/\bcurrent_date\b/i);
    expect(sql).toMatch(/public\.ist_today\(\)/);
  });

  it("keeps a record of every change, including a removal", () => {
    expect((sql.match(/_audit\(/g) || []).length).toBe(3);
    expect(sql).toMatch(/set deleted_at = now\(\)/);   // put away, never deleted
    expect(sql).not.toMatch(/delete from public\.exchange_rates/i);
  });

  it("says out loud that it is the export rate, not the import one", () => {
    expect(sql).toMatch(/EXPORT column of the notification, not the import one/);
  });
});

/* The whole class, not just this screen: Dialog shows whenever it is
   mounted, so a prop meant to hold it shut does nothing at all. */
describe("no Dialog in the console is given a prop to hold it shut", () => {
  it("because it shows whenever it is mounted", () => {
    const ui = readFileSync(new URL("../src/ui.jsx", import.meta.url), "utf8");
    expect(ui).toMatch(/export function Dialog\(\{ title, onClose, children \}\)/);
    const app = readFileSync(new URL("../src/app.jsx", import.meta.url), "utf8");
    expect(app).not.toMatch(/<Dialog[^>]*\bopen=/);
  });
});

describe("the screen", () => {
  const src = readFileSync(new URL("../src/app.jsx", import.meta.url), "utf8");
  const page = src.slice(src.indexOf("function RateList()"), src.indexOf("/* ------------------------------------------------------------- users */"));

  it("sends every write through the function, like everything else", () => {
    expect(page).toContain('call("save_exchange_rate"');
    expect(page).not.toMatch(/\.from\(["'`]exchange_rates["'`]\)/);
  });

  it("asks for the export rate in words, because the two look alike", () => {
    expect(page).toContain("export rate");
    expect(page).toContain("not the import one");
  });

  it("asks for the notification number, so a figure can be traced to paper", () => {
    expect(page).toContain("Notification no.");
  });

  it("says what removing one costs before it is removed", () => {
    expect(page).toContain("Remove this rate?");
    expect(page).toContain("fall back to the rate before it");
  });

  /* 2026-12-31. Shipped with an empty "Remove this rate?" box sitting over
     the company profile the moment it opened. Dialog takes NO open prop —
     it shows whenever it is mounted — so open={Boolean(removing)} was read
     as an unknown prop and ignored. The cure is to mount it conditionally,
     which is how every other dialog in the console is written. */
  it("only puts the dialog on screen when something is being removed", () => {
    expect(page).toContain("{removing && (");
    expect(page).not.toMatch(/<Dialog[^>]*\bopen=/);
  });

  it("draws no dialog at all on a quiet company profile", () => {
    const html = renderToString(
      <AppCtx.Provider value={{
        store: { ...emptyStore(), exchangeRates: [] },
        user: { id: "u1", name: "Desk", role: "admin", active: true, sections: [] },
        loading: false, refresh: async () => {}, isAdmin: true, can: () => true,
      }}><CompanyPage /></AppCtx.Provider>);
    expect(html).not.toContain('role="dialog"');
    expect(html).not.toContain("Remove this rate?");
    expect(html).toContain("Exchange rates for reading the sales");
    expect(html).toContain("cannot be read in dollars and are left out");
  });

  it("tells the reader when the list is empty what that costs them", () => {
    expect(page).toContain("cannot be read in dollars and are left out");
  });

  it("only offers the boxes to someone who may keep the company profile", () => {
    expect(page).toContain('const mayEdit = can("company")');
    expect(page).toContain("{mayEdit && (");
  });
});
