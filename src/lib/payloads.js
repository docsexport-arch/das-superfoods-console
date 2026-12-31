// What the client sends to each write RPC — named once.
//
// An RPC reads its payload key by key, so a key it does not read is silently
// thrown away (Build Bible §6). These lists are the contract:
// tests/rpc-contract.test.js reads db/*.sql and fails the build if any key
// listed here is not read by the function it is sent to. Extend the SQL and
// the list in the same commit.
export const PARTY_KEYS = [
  "id", "type", "buyerName", "buyerAddress", "consigneeName", "consigneeAddress",
  "consigneeOptions", "altBuyers", "country", "currency", "shipmentTerm", "paymentTerm", "docFormatId",
  "conditions", "portOfLoading", "destinationPort", "products",
  "buyerMobile", "buyerEmail", "buyerTaxId", "consigneeMobile", "consigneeEmail", "consigneeTaxId",
  // From the export master file (db/046).
  "partyCode", "consigneeCode",
  // db/054: whose brand this buyer sells under — "Pintola" for our own,
  // otherwise the buyer's own label. Analytics splits on it.
  "brand",
  "notifyName", "notifyAddress", "notifyContact",
];
// A named document shape (db/041). "remove" puts one away and asks nothing else.
export const DOC_FORMAT_KEYS = ["id", "name", "format", "remove"];

// db/057: one row of the customs rate list.
export const EXCHANGE_RATE_KEYS = ["id", "effectiveFrom", "usdRate", "notification", "note", "remove"];
// One entry of altBuyers — another name the same party orders under.
export const ALT_BUYER_KEYS = ["name", "address", "contact"];
// db/050: one container of a shipment. A line says which one it is packed in
// by that container's number, so "containerNo" travels on the line as well.
export const CONTAINER_KEYS = ["no", "lineSeal", "customsSeal", "vehicleNo", "containerNo"];
export const PARTY_PRODUCT_KEYS = [
  "id", "name", "hsn", "rate", "mrp", "netWt", "grossWt", "packsPerBox", "weightPerPackG",
  "shelfLife", "shelfLifeUnit", "weightUnit", "secondaryName", "packWeightUnit",
  // From the export master file (db/046).
  "sapItemCode", "sapItemName", "boxSize", "boxLength", "boxBreadth", "boxHeight",
  "packingType", "jarMaterial", "jarType",
  "segment", "category", "subCategory",
  // db/055: whose brand this one line sells under, when it differs from the
  // buyer's. Blank — the normal case — means the buyer's own brand.
  "brand",
];
export const QUOTATION_KEYS = [
  "id", "partyId", "buyerName", "buyerAddress", "country", "shipmentTerm",
  "paymentTerm", "igst", "igstRate", "items", "expectedUpdatedAt", "currency", "terms",
  "docNo", "docDate",
];
export const PROFORMA_KEYS = [
  "id", "expectedUpdatedAt", "docNo", "type", "partyId", "quotationRef", "buyerName", "buyerAddress", "consigneeName",
  "consigneeAddress", "consigneeOptions", "portOfLoading", "destinationPort",
  "shipmentTerm", "paymentTerm", "conditions", "currency", "buyerOrderNo",
  "buyerOrderDate", "additionalDetails", "taxRate", "items", "docDate",
  // What the goods are not: transport, lab report, documentation (db/037).
  "charges",
  // db/056: rupees per one unit of this order's currency, so an order can
  // be read in the other currency the way an invoice already can.
  "exchangeRate",
];
export const SHIPMENT_KEYS = [
  // docNo and docDate are typed by the desk (db/030); roundOff is gone.
  // db/050: piIds is the list of proformas this one invoice covers. piId is
  // still sent — it is the first of them — so a save from an older browser,
  // and an older save read back, both still mean the same thing.
  "id", "expectedUpdatedAt", "piId", "piIds", "docNo", "docDate", "items", "freight", "otherAdj", "otherReason", "gstPercent",
  "exchangeRate", "commercialCurrency", "commercialConsignee", "taxConsignee",
  // db/050: containers is the list; the four single boxes are the first of
  // them, kept so nothing written before this breaks.
  "containers", "containerNo", "vehicleNo", "customSeal", "lineSeal", "portOfLoading", "incoterm",
  // What the export documents carry of their own (db/031). The shipping bill
  // and the exporter's ref were dropped on 2026-12-05 (decisions/052): an
  // invoice does not carry them, so the console no longer sends them and
  // save_shipment leaves those columns empty.
  "preCarriage", "portOfReceipt",
  // The term as the desk left it on this invoice (db/036).
  "paymentTerm",
  // Which named shape these documents are drawn in (db/041). Absent on an
  // edit from an older browser, which leaves the shape frozen at invoicing
  // alone; empty means the usual documents.
  "docFormatId",
  // What was typed into that shape's lines for this shipment (db/042).
  "docFills",
  // Freight folded into the rate (db/033). The amount itself is "freight",
  // above; which lines carry it, and any rate typed by hand, ride on the items.
  "freightInRate",
];
export const COMPANY_KEYS = [
  "name", "address", "accountName", "bankName", "bankBranch", "accountNo", "swift", "gstNo", "iecCode",
  // Back on the profile on the owner's instruction (db/038, decisions/068).
  "ifsc",
  // db/056: the standing working rate, rupees per US dollar.
  "usdRate",
];
export const USER_ACCESS_KEYS = ["role", "fullName", "active", "sections"];
// A saved draft. `payload` is the form's own state and is stored as it is —
// the document functions validate it when the document is raised.
export const DRAFT_KEYS = ["id", "kind", "title", "refId", "payload", "expectedUpdatedAt"];

// Which function each list is sent to — used by the contract test.
export const RPC_CONTRACT = {
  save_party: [...PARTY_KEYS, ...PARTY_PRODUCT_KEYS, ...ALT_BUYER_KEYS],
  save_doc_format: DOC_FORMAT_KEYS,
  save_exchange_rate: EXCHANGE_RATE_KEYS,
  save_quotation: QUOTATION_KEYS,
  save_proforma: PROFORMA_KEYS,
  save_shipment: [...SHIPMENT_KEYS, ...CONTAINER_KEYS],
  save_company: COMPANY_KEYS,
  set_user_access: USER_ACCESS_KEYS,
  save_draft: DRAFT_KEYS,
};

// Copies only the named keys, skipping any that are undefined.
export const pick = (obj, keys) =>
  Object.fromEntries(keys.filter((k) => obj[k] !== undefined).map((k) => [k, obj[k]]));
