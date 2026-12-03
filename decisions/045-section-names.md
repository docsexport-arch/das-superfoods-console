# 045 — Proforma becomes "Proforma invoice", Shipments becomes "Invoice"

**Decided:** 2026-12-03, on the owner's instruction, with the column of
sections in a screenshot: change "Shipments" to "Invoice" and "Proforma" to
"Proforma invoice".

The two names in the column now read **Proforma invoice** and **Invoice**.

Three places echoed the old wording and were changed with them, so nothing
says "Shipments" while the menu says "Invoice": the heading of the page the
menu leads to, the count on the overview ("Invoices raised"), and the link
beside Awaiting shipment ("Go to invoices").

**Unchanged on purpose:** the section's own key, `shipments`. It is the web
address (`#/shipments`) and the permission ticked under Users, not wording —
renaming it would break every saved link and every grant. The documents a
shipment produces keep their own proper names: tax invoice, commercial
invoice, packing list.
