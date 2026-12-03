# 043 — The sections move into a column down the left, which an arrow folds away

**Decided:** 2026-12-03, on the owner's instruction, with a screenshot of
Claude's own sidebar arrow: the sections (Overview, Parties, Quotations …)
ran in a row across the top; they should stand in a column down the left,
with an arrow that folds the column away so the page is wide, and brings it
back when pressed again.

## What it looks like now

- A **column 240 px wide down the left**: the Das Superfoods name at its head,
  then every section the account may open, one under another. The section in
  view carries a terracotta bar on its left and a filled background.
- The **top bar** keeps Search, the light/dark switch, the password button,
  who is signed in and Sign out. It now begins with the **arrow** — the same
  button in the same place whether the column is showing or not — followed by
  the name of the page.
- **Folded**, the column is not drawn at all and the page takes the full
  width. The brand name appears in the top bar instead, so the console is
  still named.

## How it behaves

- The choice is **remembered** (`das-superfoods-erp/sections-open`), so the
  console opens the way it was left.
- On a **narrow screen** (under 768 px) the column starts folded, and when
  shown it lies over the page with a dim backdrop; choosing a section, or
  tapping the backdrop, closes it again. Every way into a section — the
  column, the Overview cards and ⌘K — goes through the same step, so none of
  them leaves the column covering the page.

## One thing worth recording

The column was first slid in and out with Tailwind's `translate` utilities.
It would not slide back: with Tailwind v4 those utilities set the `translate`
property, and the open state did not clear the closed one — the column stayed
off-screen while the page behaved as though it were showing. An inline
`transform` was overridden too. So the column is simply **not rendered** when
it is folded: no transform to fight, nothing left behind for a keyboard to
reach, and no half-state to get wrong. The cost is that it appears and
disappears rather than sliding.

Checked in the browser against a stand-in account: open → folded → open, the
page width following each time, and a section chosen from the column.
