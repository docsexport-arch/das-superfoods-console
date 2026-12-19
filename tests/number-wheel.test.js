// A number box must not change because the wheel went over it (2026-12-19).
//
// The owner: "there scroling chnage the value automaticaly, stop that
// function, because sometime due to scroll change the value auto matic and
// we dont know."
//
// Class prevented: a weight, a rate or a piece count quietly stepped by a
// scroll on the way down a form, with nothing on screen to say so — and the
// over-correction, a guard that eats the wheel and stops the page scrolling
// at all, or that blurs a box the pointer is nowhere near.
//
// There is no DOM in this suite, so the guard is handed a stand-in document.
// That is the point: it means the rule can be checked without a browser.
import { describe, it, expect } from "vitest";
import { guardNumberWheel, isNumberBox } from "../src/lib/number-wheel.js";

const box = (type) => {
  const el = { tagName: "INPUT", type, blurred: 0 };
  el.blur = () => { el.blurred += 1; };
  return el;
};
const fakeDoc = () => {
  const doc = { activeElement: null, listeners: [], removed: [] };
  doc.addEventListener = (name, fn, opts) => doc.listeners.push({ name, fn, opts });
  doc.removeEventListener = (name, fn) => doc.removed.push({ name, fn });
  doc.wheelOver = (target) => doc.listeners[0].fn({ target });
  return doc;
};

describe("the wheel never edits a number box", () => {
  it("knows a number box from every other kind", () => {
    expect(isNumberBox(box("number"))).toBe(true);
    expect(isNumberBox(box("NUMBER"))).toBe(true);
    expect(isNumberBox(box("text"))).toBe(false);
    expect(isNumberBox({ tagName: "SELECT", type: "number" })).toBe(false);
    expect(isNumberBox(null)).toBe(false);
    expect(isNumberBox(undefined)).toBe(false);
  });

  it("drops the focus when the wheel turns over the focused number box", () => {
    const doc = fakeDoc(), el = box("number");
    guardNumberWheel(doc);
    doc.activeElement = el;
    doc.wheelOver(el);
    expect(el.blurred).toBe(1);
  });

  /* The page must still scroll. Listening passively is what guarantees the
     browser is never asked to hold the event back. */
  it("listens without claiming the wheel, so the page still scrolls", () => {
    const doc = fakeDoc();
    guardNumberWheel(doc);
    expect(doc.listeners).toHaveLength(1);
    expect(doc.listeners[0].name).toBe("wheel");
    expect(doc.listeners[0].opts).toEqual({ passive: true });
  });

  it("leaves a text box, a dropdown and an unfocused number box alone", () => {
    const doc = fakeDoc();
    guardNumberWheel(doc);

    const text = box("text");
    doc.activeElement = text; doc.wheelOver(text);
    expect(text.blurred).toBe(0);

    // Focused number box, but the wheel is somewhere else on the page.
    const num = box("number"), elsewhere = box("number");
    doc.activeElement = num; doc.wheelOver(elsewhere);
    expect(num.blurred).toBe(0);
    expect(elsewhere.blurred).toBe(0);

    // Nothing focused at all.
    doc.activeElement = null; doc.wheelOver(num);
    expect(num.blurred).toBe(0);
  });

  it("gives back a working undo and survives having no document", () => {
    const doc = fakeDoc();
    const undo = guardNumberWheel(doc);
    undo();
    expect(doc.removed).toHaveLength(1);
    expect(doc.removed[0].name).toBe("wheel");
    expect(doc.removed[0].fn).toBe(doc.listeners[0].fn);
    // Server-side render: no document, no listener, no crash.
    expect(() => guardNumberWheel(null)()).not.toThrow();
    expect(() => guardNumberWheel({})()).not.toThrow();
  });
});
