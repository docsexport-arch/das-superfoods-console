/* Moving through a list of results from the keyboard (2026-12-19).

   The owner, on the buyer look-up: "i am able to move points by keyboard.
   for select i have to click that, can you please add me system like this?"
   Then, seeing it on one box only: "Our last to last chnage not applicable
   every where, please see and amend it every where."

   So the rule lives here, once, and every search box in the console shares
   it: the arrows walk the results and wrap round at both ends, Home and End
   jump to the ends, Enter opens whatever is lit, and Escape backs out. It is
   kept out of the components so the behaviour can be tested on its own and
   cannot drift apart between one box and the next.

   Returning null means the key was not ours, and the box should get it as
   ordinary typing — otherwise a buyer with a "p" in the name is unreachable. */
export function searchKey(key, cursor, count) {
  if (key === "Escape") return { close: true };
  if (count === 0) return null;
  if (key === "ArrowDown") return { cursor: (cursor + 1) % count };
  if (key === "ArrowUp") return { cursor: (cursor - 1 + count) % count };
  if (key === "Home" || key === "PageUp") return { cursor: 0 };
  if (key === "End" || key === "PageDown") return { cursor: count - 1 };
  // The list shortens as you keep typing, so the lit row can fall off the end
  // before the key arrives. Enter then opens the last row, never nothing.
  if (key === "Enter" || key === "Tab") return { pick: Math.min(Math.max(cursor, 0), count - 1) };
  return null;
}
