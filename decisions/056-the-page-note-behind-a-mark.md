# 056 — What a page is for, folded behind a round "!"

**Decided:** 2026-12-10, on the owner's instruction, with a screenshot of the
Invoice heading and its grey sentence: "in web page kindly remove all details
like mentioned in below invoice and set this details in like ! mark in round /
Like Invoice (!) - on click or arrow hold on (!) mark shows the configuration."

## What it is

Every page used to print a sentence under its heading saying what the page is
for. The sentence is still there, but it is **folded behind a small round "!"**
that sits beside the heading. The page itself opens with the title alone and
the work right under it.

It opens three ways, and shuts four:

- **Hover** the "!" — the note appears under it, and goes when the pointer
  leaves.
- **Tab to it** — the same, for anyone working from the keyboard.
- **Click it** — the note is pinned open and stays while it is read.
- It shuts on a second click, on **Escape**, on a click anywhere else on the
  page, or when the pointer leaves (when it was not pinned).

The note is a card in the panel colour with the usual border and a shadow, 320
px wide, hung under the "!" at its left edge, above whatever it covers.

## Why one place

`PageHead` draws the heading on every page, so the change was made once and
all eight pages followed: Overview, Party creation, Quotations, Proforma,
Invoice, Analytics, Company profile, Users & access. None of the wording
changed — the same sentences are behind the mark.

## For someone who cannot see it

The "!" is a real button, not an icon. It carries `aria-expanded`, which says
whether the note is open, and `aria-controls`, which points at it; the note
itself is a `role="note"`. The button reads "What this page is for" to a
screen reader, since a bare "!" says nothing. The note is `display: none`
while shut, so it is not read out until it is asked for.

A heading with nothing to say grows no "!" at all.

Checked in the browser, dark and light, against the Invoice and Party creation
headings: hover opens it, a click pins it with the pointer away, Escape shuts
it.
