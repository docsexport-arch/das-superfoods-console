// Every explanation is behind the round "!" (decisions/065, extending 056):
// no grey sentence under a box, none under a panel heading.
//
// Class prevented: a form that reads as a wall of grey instructions, so the
// boxes themselves are hard to find; and the other half — the explanations
// simply deleted, leaving a desk with no way to learn what a box is for.
import React from "react";
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { renderToString } from "react-dom/server";
import { Field, PanelHead, PageNote } from "../src/ui.jsx";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const read = (...p) => readFileSync(join(ROOT, ...p), "utf8").replace(/\r\n/g, "\n");
const app = read("src", "app.jsx");
const ui = read("src", "ui.jsx");
const draw = (node) => renderToString(node).replace(/<!-- -->/g, "");

describe("a box with something to explain", () => {
  const html = draw(
    <Field label="Proforma no." hint="Typed by hand — it must not repeat">
      <input value="" readOnly />
    </Field>);

  it("shows the label and the mark, and no grey line under the box", () => {
    expect(html).toContain(">Proforma no.</span>");
    expect(html).toContain(">!</span>");
    // the sentence is in the note, which is hidden until it is asked for
    const note = html.slice(html.indexOf('role="note"'));
    expect(note).toContain("Typed by hand — it must not repeat");
    expect(note).toContain("hidden");
  });

  it("the mark is a real button with a spoken name", () => {
    expect(html).toContain('aria-expanded="false"');
    expect(html).toContain("What this box is for");
  });

  it("a box with nothing to explain grows no mark", () => {
    expect(draw(<Field label="Date"><input value="" readOnly /></Field>)).not.toContain(">!</span>");
  });
});

describe("a panel heading", () => {
  const html = draw(<PanelHead title="Terms & conditions" note="Printed below the amount in words." />);

  it("is the title and the mark, with the sentence folded away", () => {
    expect(html).toContain("Terms &amp; conditions");
    expect(html).toContain(">!</span>");
    expect(html.slice(html.indexOf('role="note"'))).toContain("Printed below the amount in words.");
  });

  it("a heading with nothing to explain grows no mark", () => {
    expect(draw(<PanelHead title="Products" />)).not.toContain(">!</span>");
  });
});

describe("clicking the mark", () => {
  it("does not put the cursor in the box it sits beside", () => {
    // the mark sits inside the <label>, so without this the click would be
    // forwarded to the box as well as opening the note
    expect(ui).toContain("onClick={(e) => { e.preventDefault(); setPinned((v) => !v); }}");
  });
});

describe("across the console", () => {
  it("no grey sentence is left under a panel heading", () => {
    // the pattern that was swept away: a heading followed by a muted line
    expect(app).not.toMatch(/text-sm font-medium">[^<]*<\/p>\s*<p className="mb-[0-9] text-xs text-\[var\(--muted\)\]/);
  });

  it("no heading carries a grey tail after a dash", () => {
    expect(app).not.toMatch(/<span className="font-normal text-\[var\(--muted\)\]"> — /);
  });

  it("Field is the only place a hint is drawn, so none can escape", () => {
    expect(ui).toContain('{hint && <PageNote text={hint} name="What this box is for" small />}');
    expect(ui).not.toContain('<span className="mt-1.5 block text-xs text-[var(--muted)]">{hint}</span>');
  });

  it("the sentences themselves are kept, not deleted", () => {
    for (const kept of [
      "Typed by hand — it must not repeat",
      "One number goes on the commercial invoice, the export invoice and the packing list.",
      "Printed on all three documents.",
      "Printed on every proforma raised for this party, each on its own line.",
      "Used on this proforma only. Nothing is added to Party creation.",
    ]) expect(app).toContain(kept);
  });
});

describe("the page mark it grew from (decisions/056)", () => {
  it("still says what a page is for by default", () => {
    expect(draw(<PageNote text="What this page does" />)).toContain("What this page is for");
  });
});

// The documents are set in Roboto (decisions/066): the printed PDF and the
// Word file alike, with a sans-serif behind it so neither can fall back to a
// serif and print unlike the other.
describe("what the documents are set in", () => {
  const css = read("src", "tokens.css").replace(/\r\n/g, "\n");
  const page = read("index.html");

  it("the printed page is Roboto, then Arial, never a serif", () => {
    // What matters is the stack and its order, not the size — decisions/071
    // took the size to 11.5px to fit a document on one sheet, and will take
    // it somewhere else again one day.
    expect(css).toMatch(/font: [\d.]+px\/[\d.]+ "Roboto", Arial, Helvetica, sans-serif;/);
    expect(css).not.toMatch(/font: [\d.]+px\/[\d.]+ Georgia/);
    expect(css).not.toMatch(/font: [\d.]+px\/[\d.]+ (?:serif|"Times)/);
  });

  it("the Word file asks for the same face", () => {
    expect(read("src", "lib", "word.js")).toContain('font: "Roboto"');
  });

  it("Roboto is in the page, so a browser can print with it", () => {
    expect(page).toContain("family=Roboto");
  });
});
