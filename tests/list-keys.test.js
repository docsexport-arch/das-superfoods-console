// Walking a list of results from the keyboard (2026-12-19).
//
// The owner, on the buyer look-up: "i am able to move points by keyboard.
// for select i have to click that, can you please add me system like this?"
// Then, seeing it on one box only: "Our last to last chnage not applicable
// every where, please see and amend it every where."
//
// So the rule lives in one module and every search box in the console shares
// it. These tests are what stops the two boxes drifting apart: the behaviour
// is pinned here once, not re-argued in each component.
//
// Class prevented: Enter opening nothing because the list shortened under
// the cursor; an arrow key swallowed when there is nothing to walk; and an
// ordinary letter being eaten by the list instead of reaching the box.
import { describe, it, expect } from "vitest";
import { searchKey } from "../src/lib/list-keys.js";

describe("moving through the results from the keyboard", () => {
  it("the arrows walk the list and wrap round at both ends", () => {
    expect(searchKey("ArrowDown", 0, 3)).toEqual({ cursor: 1 });
    expect(searchKey("ArrowDown", 2, 3)).toEqual({ cursor: 0 });
    expect(searchKey("ArrowUp", 0, 3)).toEqual({ cursor: 2 });
    expect(searchKey("ArrowUp", 2, 3)).toEqual({ cursor: 1 });
  });

  it("Home and End jump to the ends", () => {
    expect(searchKey("Home", 2, 3)).toEqual({ cursor: 0 });
    expect(searchKey("End", 0, 3)).toEqual({ cursor: 2 });
    expect(searchKey("PageUp", 2, 3)).toEqual({ cursor: 0 });
    expect(searchKey("PageDown", 0, 3)).toEqual({ cursor: 2 });
  });

  it("Enter opens whatever is lit, and Tab does the same", () => {
    expect(searchKey("Enter", 1, 3)).toEqual({ pick: 1 });
    expect(searchKey("Tab", 2, 3)).toEqual({ pick: 2 });
  });

  /* The list shortens as you keep typing, so the lit row can fall off the
     end before the key arrives. Enter must still open something real. */
  it("Enter past the end of a shortened list opens the last row, never nothing", () => {
    expect(searchKey("Enter", 7, 2)).toEqual({ pick: 1 });
    expect(searchKey("Enter", -1, 2)).toEqual({ pick: 0 });
  });

  it("Escape clears the box, even with nothing found", () => {
    expect(searchKey("Escape", 0, 3)).toEqual({ close: true });
    expect(searchKey("Escape", 0, 0)).toEqual({ close: true });
  });

  /* Anything else must fall through and type as normal — a buyer with a
     "p" in the name is not reachable otherwise. */
  it("an ordinary key is not the list's, and neither is an arrow with nothing found", () => {
    expect(searchKey("p", 0, 3)).toBe(null);
    expect(searchKey(" ", 0, 3)).toBe(null);
    expect(searchKey("Backspace", 0, 3)).toBe(null);
    expect(searchKey("ArrowDown", 0, 0)).toBe(null);
    expect(searchKey("Enter", 0, 0)).toBe(null);
  });
});

