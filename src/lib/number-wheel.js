/* A number box must not change because the mouse wheel went over it
   (2026-12-19). The owner: "there scroling chnage the value automaticaly,
   stop that function, because sometime due to scroll change the value auto
   matic and we dont know."

   A browser hands the wheel to a focused <input type="number"> and steps the
   value, with nothing on screen to say it happened. Someone types a weight,
   scrolls the page to reach the next field, and the weight has quietly
   changed under them — on a packing weight or a rate that is money out of
   the door. Every number box on every form is at risk, so it is stopped once
   for the whole console rather than box by box, and a form written tomorrow
   is covered without anyone remembering to.

   The cure is to take the focus off the box the instant the wheel turns over
   it. The page goes on scrolling exactly as before — only the silent edit
   stops. The little arrows and the up/down keys still step the value,
   because those were asked for; a wheel passing by was not. */

export function isNumberBox(el) {
  return !!el && el.tagName === "INPUT" && String(el.type).toLowerCase() === "number";
}

/* Watches the whole document, so it covers every form at once. Returns the
   undo, which is what React wants back from an effect. */
export function guardNumberWheel(doc) {
  if (!doc || typeof doc.addEventListener !== "function") return () => {};
  const onWheel = (e) => {
    const el = doc.activeElement;
    // Only the box actually under the pointer, and only while it holds the
    // focus — a wheel anywhere else is nobody's business.
    if (el && e.target === el && isNumberBox(el) && typeof el.blur === "function") el.blur();
  };
  // Listening without claiming the event: the page must still scroll.
  doc.addEventListener("wheel", onWheel, { passive: true });
  return () => doc.removeEventListener("wheel", onWheel);
}
