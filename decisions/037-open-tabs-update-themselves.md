# 037 — An open console moves onto a newer version by itself

**Decided:** 2026-12-02, on the owner's instruction: when a change is put live,
a browser that already has the console open keeps running the old version
until the link is opened again. "I want changes to run automatically and
directly where my link is running."

## How it works

Every build is labelled with the git commit it was built from. The label is
baked into the code and also published beside it as `/version.json` (never
cached). An open console reads `/version.json` once a minute and whenever its
tab is looked at again. A different label means a newer version is live.

It then loads the new version **at the first moment nothing typed can be
lost**:

- the next time you move to another page (a toolbar section, Back, View or
  Edit…) — the new version opens on the page you were going to;
- straight away if you are on **Overview**, which has no form;
- straight away after **signing in** (on the sign-in page itself it waits, so
  a half-typed email or password is not wiped).

While it waits, a line at the top says "A newer version of the console is
live. It opens by itself when you move to another page — anything you are
typing here is kept until then", with **Load it now**.

It never reloads twice for the same version: if a reload does not bring the
new version (a cache still serving the old page), the tab stops trying and the
line offers it instead — no reload loop.

## Checked

A built console was served and opened, then a newer build was published while
the page stayed open: the page's own checks read the new label within moments
of the tab being looked at again, and on the sign-in page it held back, as
intended. The decision of when to reload is covered by tests.

## Not changed

Saving still works as before; nothing a user has typed is ever reloaded away
by this. Running locally (`npm run dev`) never checks.
