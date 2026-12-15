-- db/044 — a buyer and a consignee are reachable on the documents.
--
-- The party master has held a telephone, an e-mail and a tax registration
-- for each of them since db/021, and no document has ever printed one. The
-- owner, on reading an invoice:
--
--   "I would like to amend buyer and consignee details. the contact number,
--    mail id and tax id doesn't mentioned in the document. please add this
--    details also with all documents accordingly."
--
-- They belong on the paper: a customs officer with a query, a bank checking
-- a tax number, a carrier who needs the consignee on the telephone.
--
-- They are SNAPSHOTS, like the company's own details (db/032) and the
-- buyer's name before them. A party that changes its telephone next year
-- does not change the invoice that was sent this year — a document is a
-- record of what was true when it was issued, not a window onto the master.
--
-- The chain is the one the buyer's name already travels: the party master
-- fills the proforma when it is saved, and the proforma fills the shipment
-- when the invoice is raised. Nothing is typed twice, and nothing is typed
-- at all — these are the party's own details, kept in one place.
--
-- A party with none of them on file prints nothing — not a label with a
-- blank after it. Thirteen of twenty-three parties have a telephone, nine
-- an e-mail, six a tax number, so most documents carry some and none carry
-- an empty line.

alter table public.proformas add column if not exists buyer_mobile     text not null default '';
alter table public.proformas add column if not exists buyer_email      text not null default '';
alter table public.proformas add column if not exists buyer_tax_id     text not null default '';
alter table public.proformas add column if not exists consignee_mobile text not null default '';
alter table public.proformas add column if not exists consignee_email  text not null default '';
alter table public.proformas add column if not exists consignee_tax_id text not null default '';

alter table public.shipments add column if not exists buyer_mobile     text not null default '';
alter table public.shipments add column if not exists buyer_email      text not null default '';
alter table public.shipments add column if not exists buyer_tax_id     text not null default '';
alter table public.shipments add column if not exists consignee_mobile text not null default '';
alter table public.shipments add column if not exists consignee_email  text not null default '';
alter table public.shipments add column if not exists consignee_tax_id text not null default '';

comment on column public.proformas.buyer_mobile is 'db/044: the party''s telephone as it stood when this proforma was saved.';
comment on column public.shipments.buyer_mobile is 'db/044: the proforma''s telephone as it stood when this invoice was raised.';

-- save_proforma: read the party's contacts once, just before the proforma is
-- written, and freeze them on — on a new one and on an edit alike, so
-- correcting a party's telephone and re-saving the proforma brings the
-- correction onto it.
--
-- The anchor carries the comment that follows it, because "if v_id is not
-- null then" opens TWO blocks in this function and the earlier one runs
-- before v_party has been settled. Anchoring on the bare line put the lookup
-- in both places.
do $outer$
declare
  src text;
begin
  select pg_get_functiondef(p.oid) into src from pg_proc p join pg_namespace n on n.oid = p.pronamespace
  where n.nspname = 'public' and p.proname = 'save_proforma';

  if position($a$      buyer_name = v_buyer, buyer_address = coalesce(p ->> 'buyerAddress', ''),$a$ in src) = 0
  then raise exception 'db/044: save_proforma is not as expected'; end if;

  src := replace(src,
$a$declare
  v_type    text  := coalesce(p ->> 'type', '');$a$,
$b$declare
  -- db/044: the party's own contact details, read once and frozen on.
  v_c       record;
  v_type    text  := coalesce(p ->> 'type', '');$b$);

  src := replace(src,
$a$  if v_id is not null then
    -- Who raised it is not changed by an edit;$a$,
$b$  -- db/044: whatever the party master holds for this buyer and consignee
  -- right now. A party that is gone, or was never named, leaves them empty.
  select coalesce(pa.buyer_mobile, '')     as bm, coalesce(pa.buyer_email, '')     as be,
         coalesce(pa.buyer_tax_id, '')     as bt, coalesce(pa.consignee_mobile, '') as cm,
         coalesce(pa.consignee_email, '')  as ce, coalesce(pa.consignee_tax_id, '') as ct
  into v_c from public.parties pa where pa.id = v_party and pa.deleted_at is null;
  if not found then
    select '' as bm, '' as be, '' as bt, '' as cm, '' as ce, '' as ct into v_c;
  end if;

  if v_id is not null then
    -- Who raised it is not changed by an edit;$b$);

  src := replace(src,
$a$      buyer_name = v_buyer, buyer_address = coalesce(p ->> 'buyerAddress', ''),$a$,
$b$      buyer_name = v_buyer, buyer_address = coalesce(p ->> 'buyerAddress', ''),
      buyer_mobile = v_c.bm, buyer_email = v_c.be, buyer_tax_id = v_c.bt,
      consignee_mobile = v_c.cm, consignee_email = v_c.ce, consignee_tax_id = v_c.ct,$b$);

  src := replace(src,
$a$  insert into public.proformas (doc_no, doc_date, type, party_id, quotation_ref, buyer_name, buyer_address,$a$,
$b$  insert into public.proformas (doc_no, doc_date, type, party_id, quotation_ref, buyer_name, buyer_address,
    buyer_mobile, buyer_email, buyer_tax_id, consignee_mobile, consignee_email, consignee_tax_id,$b$);

  src := replace(src,
$a$    coalesce(p ->> 'buyerAddress', ''), coalesce(p ->> 'consigneeName', ''), coalesce(p ->> 'consigneeAddress', ''),$a$,
$b$    coalesce(p ->> 'buyerAddress', ''),
    v_c.bm, v_c.be, v_c.bt, v_c.cm, v_c.ce, v_c.ct,
    coalesce(p ->> 'consigneeName', ''), coalesce(p ->> 'consigneeAddress', ''),$b$);

  execute src;
end;
$outer$;

-- save_shipment: the proforma's snapshot, copied on when the invoice is
-- raised — exactly where buyer_name and buyer_address already come from.
do $outer$
declare
  src text;
begin
  select pg_get_functiondef(p.oid) into src from pg_proc p join pg_namespace n on n.oid = p.pronamespace
  where n.nspname = 'public' and p.proname = 'save_shipment';

  if position($a$    proforma_date, buyer_name, buyer_address, order_no, order_date, exchange_rate, container_no, vehicle_no,$a$ in src) = 0
  then raise exception 'db/044: save_shipment is not as expected'; end if;

  src := replace(src,
$a$    proforma_date, buyer_name, buyer_address, order_no, order_date, exchange_rate, container_no, vehicle_no,$a$,
$b$    proforma_date, buyer_name, buyer_address,
    buyer_mobile, buyer_email, buyer_tax_id, consignee_mobile, consignee_email, consignee_tax_id,
    order_no, order_date, exchange_rate, container_no, vehicle_no,$b$);

  src := replace(src,
$a$    v_pi.buyer_name, v_pi.buyer_address, v_pi.order_no, v_pi.order_date, v_exch,$a$,
$b$    v_pi.buyer_name, v_pi.buyer_address,
    -- db/044: how to reach this buyer and consignee, as the proforma froze them.
    v_pi.buyer_mobile, v_pi.buyer_email, v_pi.buyer_tax_id,
    v_pi.consignee_mobile, v_pi.consignee_email, v_pi.consignee_tax_id,
    v_pi.order_no, v_pi.order_date, v_exch,$b$);

  execute src;
end;
$outer$;

-- Twelve columns, and each function carrying the details exactly once.
do $outer$
declare
  src text;
  n   int;
begin
  select count(*) into n from information_schema.columns
  where table_schema = 'public' and table_name in ('proformas', 'shipments')
    and column_name in ('buyer_mobile', 'buyer_email', 'buyer_tax_id',
                        'consignee_mobile', 'consignee_email', 'consignee_tax_id');
  if n <> 12 then raise exception 'db/044: expected twelve contact columns, found %', n; end if;

  select prosrc into src from pg_proc p join pg_namespace ns on ns.oid = p.pronamespace
  where ns.nspname = 'public' and p.proname = 'save_proforma';
  n := (length(src) - length(replace(src, 'into v_c from public.parties', ''))) / length('into v_c from public.parties');
  if n <> 1 then raise exception 'db/044: save_proforma should read the party''s contacts once, not % times', n; end if;

  select prosrc into src from pg_proc p join pg_namespace ns on ns.oid = p.pronamespace
  where ns.nspname = 'public' and p.proname = 'save_shipment';
  if position('v_pi.buyer_mobile' in src) = 0 then
    raise exception 'db/044: save_shipment does not carry the contacts on';
  end if;
end;
$outer$;

-- Every proforma already on file takes its party's details, since it has none
-- of its own and an empty column prints nothing. Nothing is overwritten: the
-- six columns are empty on every row until this runs.
update public.proformas pf set
  buyer_mobile = coalesce(pa.buyer_mobile, ''), buyer_email = coalesce(pa.buyer_email, ''),
  buyer_tax_id = coalesce(pa.buyer_tax_id, ''), consignee_mobile = coalesce(pa.consignee_mobile, ''),
  consignee_email = coalesce(pa.consignee_email, ''), consignee_tax_id = coalesce(pa.consignee_tax_id, '')
from public.parties pa
where pa.id = pf.party_id and pf.deleted_at is null
  and pf.buyer_mobile = '' and pf.buyer_email = '' and pf.buyer_tax_id = ''
  and pf.consignee_mobile = '' and pf.consignee_email = '' and pf.consignee_tax_id = '';

insert into public.app_schema_migrations (id, name)
values (44, 'buyer_and_consignee_contacts') on conflict (id) do nothing;
