// What a page is for now sits behind a round "!" beside the heading
// (decisions/056). Class prevented: the note printed on the page again; a
// note that cannot be reached by keyboard or by someone using a screen
// reader; a note that opens but cannot be shut; a heading that grows an
// empty "!" when it has nothing to say.
import React from "react";
import fs from "node:fs";
import { describe, it, expect } from "vitest";
import { renderToString } from "react-dom/server";
import { PageHead, PageNote } from "../src/ui.jsx";

const ui = fs.readFileSync(new URL("../src/ui.jsx", import.meta.url), "utf8");
const note = "Raised after stuffing, against the quantity actually packed.";

describe("the note behind the ! beside a page heading", () => {
  const html = renderToString(<PageHead title="Invoice" blurb={note} />);

  it("the heading stands alone — the sentence is not printed under it", () => {
    expect(html).toContain("Invoice");
    // The old blurb paragraph: a <p> of its own, straight after the <h1>.
    expect(html).not.toMatch(/<\/h1><p/);
    expect(ui).not.toContain('max-w-2xl text-sm leading-relaxed');
  });

  it("the ! is a button that says what it opens, and starts shut", () => {
    expect(html).toContain('aria-expanded="false"');
    expect(html).toContain("What this page is for");
    expect(html).toContain(">!<");
  });

  it("the sentence is there, folded away until the button is used", () => {
    expect(html).toContain(note);
    const panel = html.slice(html.indexOf('role="note"'), html.indexOf(note));
    expect(panel).toContain("hidden");
    expect(html).toMatch(/aria-controls="[^"]+"/);
  });

  it("a heading with nothing to say grows no !", () => {
    const bare = renderToString(<PageHead title="Invoice" />);
    expect(bare).toContain("Invoice");
    expect(bare).not.toContain("What this page is for");
  });

  it("it opens on hover and on focus, pins on a click, and shuts again", () => {
    const src = ui.slice(ui.indexOf("export function PageNote"), ui.indexOf("export function PageHead"));
    expect(src).toContain("onMouseEnter");
    expect(src).toContain("onMouseLeave");
    expect(src).toContain("onFocus");
    expect(src).toContain("onBlur");
    expect(src).toContain("setPinned((v) => !v)");
    expect(src).toContain('e.key === "Escape"');
    expect(src).toContain("wrap.current.contains(e.target)");
    // The listeners are taken off again when it is unpinned or unmounted.
    expect(src).toContain("removeEventListener");
  });

  it("the note is drawn from tokens only — no colour of its own", () => {
    const src = ui.slice(ui.indexOf("export function PageNote"), ui.indexOf("export function PageHead"));
    expect(src).not.toMatch(/#[0-9a-fA-F]{3,8}\b/);
    expect(renderToString(<PageNote text={note} />)).toContain("var(--line)");
  });
});
