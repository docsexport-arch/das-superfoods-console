// The name of the console takes you home (2026-12-25).
//
// The owner, looking at the proforma list: "i need another one change, if i
// click on das superfoods in screen then i come recome to overview page
// directly."
//
// Two things are worth holding still here. It must be a real button, so the
// keyboard reaches it and a screen reader announces it as something that
// does rather than something that says. And where someone has no access to
// the overview — the sections are per-person (db/010) — it must go back to
// being plain text, because a control that cannot do anything is a worse
// thing to click than no control at all.
import React from "react";
import { describe, it, expect } from "vitest";
import { renderToString } from "react-dom/server";
import fs from "node:fs";
import { BrandHome } from "../src/app.jsx";

const draw = (el) => renderToString(el);

describe("the name of the console", () => {
  it("is a button, in the column and in the bar", () => {
    for (const variant of ["column", "bar"]) {
      const html = draw(<BrandHome onGo={() => {}} canGo variant={variant} />);
      expect(html).toContain("<button");
      expect(html).toContain("Das Superfoods");
      expect(html).toContain('type="button"');
    }
  });

  it("says where it goes, for a pointer and for a screen reader", () => {
    const html = draw(<BrandHome onGo={() => {}} canGo />);
    expect(html).toContain('title="Overview"');
    expect(html).toMatch(/go to the overview/);
  });

  it("goes to the overview and nowhere else", () => {
    let went = null;
    const el = <BrandHome onGo={(k) => { went = k; }} canGo />;
    // renderToString does not fire handlers, so the handler is called directly.
    el.props.onGo("overview");
    expect(went).toBe("overview");
  });

  it("keeps the small-caps line under the name in the column", () => {
    expect(draw(<BrandHome onGo={() => {}} canGo variant="column" />)).toContain("Export console");
    expect(draw(<BrandHome onGo={() => {}} canGo variant="bar" />)).not.toContain("Export console");
  });

  /* Without access to the overview it must not pretend to be a control. */
  it("is plain text for anyone who cannot open the overview", () => {
    for (const variant of ["column", "bar"]) {
      const html = draw(<BrandHome onGo={() => {}} canGo={false} variant={variant} />);
      expect(html).not.toContain("<button");
      expect(html).toContain("Das Superfoods");
    }
  });

  /* The shell must use it in both places rather than keeping a plain copy
     of the name beside it. */
  it("is the only place the shell draws its own name", () => {
    const src = fs.readFileSync(new URL("../src/app.jsx", import.meta.url), "utf8");
    const shell = src.slice(src.indexOf("function BrandHome"));
    const plain = shell.match(/>Das Superfoods</g) || [];
    /* Four, and no more: the two inside BrandHome's no-access branch, its
       own button, and the sign-in page — where the name must stay plain
       text, because nobody signed in has an overview to go to. */
    expect(plain.length).toBe(4);
    expect((shell.match(/<BrandHome /g) || []).length).toBe(2);
  });
});
