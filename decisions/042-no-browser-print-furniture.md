# 042 — The browser's own date, title and web address stay off the documents

**Decided:** 2026-12-02, on the owner's instruction, with two screenshots of a
downloaded proforma: across the top "12/2/26, 4:17 PM … Proforma
SFPI2627EXP70031", and at the foot
"https://das-superfoods-console.vercel.app/#/proforma". None of that belongs
on a document sent to a buyer — "not should be showing anywhere, any document,
while download".

## Where it came from

Nothing on our side printed it. A browser puts the date, the page's title and
its web address into the **top and bottom margins** of the paper whenever its
print dialog has "Headers and footers" ticked, which it is by default. It
appeared on every document printed through the browser — proforma, quotation
and the shipment pack alike. The Word and Excel downloads never carried it.

## What was done

The paper is given **no top or bottom margin**, so the browser has nowhere to
put them:

```
@page { size: A4; margin: 0 14mm; }
#print-portal .doc { padding: 14mm 0; }
```

Each document now carries that 14 mm white border itself, so the page looks
exactly as it did. The **side** margins stay on `@page`, where they hold on
every sheet, so a document that runs past one page keeps its left and right
border.

**The one rough edge:** a document long enough to need a second sheet starts
that sheet with no white border at its top, because padding on the document
applies once, not per sheet. Every proforma and quotation the desk raises
today is one sheet. If a long one appears and looks tight at the top, say so
and the lines can be made to break onto a fresh document block instead.

**If a browser still shows them:** untick "Headers and footers" in its print
dialog. With no margin there, Chrome and Edge leave them off by themselves.
