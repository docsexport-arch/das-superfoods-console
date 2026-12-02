# 040 — The PI's heading row is a light tint of the console's own terracotta

**Decided:** 2026-12-02, on the owner's instruction: change the heading part's
background colour on the PI to a perfectly matching one — a light background
there.

## The colour

`--print-accent-fill: #FBEDE7` — the console's terracotta (#E2562B, Build
Bible §13) at about a tenth over white paper. The heading row's own lines take
the same colour a shade darker, `--print-accent-rule: #E8C3B2`, so the row
reads as one band rather than grey lines around a coloured fill. Both are
named once, in `src/tokens.css`, and mirrored in `src/lib/word.js`
(`ACCENT_FILL`, `ACCENT_RULE`) for the Word download.

Black text on it is far above the contrast a printed heading needs, and it
prints legibly in grey on a black-and-white printer.

It is on the proforma's column headings — Sr. no. · Description of goods ·
HSN code · Boxes · Units · Rate / box · Amount. The quotation and the shipment
documents keep the plain grey they had: only the PI was asked for.

## Backgrounds now print

A browser drops every background colour when it prints unless it is told not
to, so the grey heading the PI had was most likely coming out blank in the
PDF. `#print-portal .doc` now carries `print-color-adjust: exact`, so the
heading prints as designed — on the proforma and on the quotation and shipment
documents too, which were always drawn with a filled heading row.

## The letterhead too

**Added 2026-12-02, same sitting, on the owner's instruction** ("also in this
header part kindly add light background color", with the letterhead marked):
the whole header — company name, address and GST · IEC on the left; Proforma
invoice with PI No., PI date and the buyer's order details on the right — sits
on a band of the same `--print-accent-fill`, padded 14 × 16 px, with the dark
rule flush beneath it. The Word file shades the same two cells the same
colour (`sideBySide` takes a `fill`).

The quotation's letterhead stays plain.
