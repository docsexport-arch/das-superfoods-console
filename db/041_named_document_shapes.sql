-- db/041 — document shapes have names, and are made once.
--
-- db/040 gave a buyer a document format of its own: tick what to leave off,
-- type the lines to add. It works, but it does not scale the way the desk
-- works. Twenty Nepal buyers under letters of credit want the same thing, and
-- setting them one at a time means doing it twenty times and fixing it twenty
-- times when the bank changes its wording.
--
-- Every established book keeps the same answer to this. Xero has branding
-- themes, named and held as a default on the contact. Zoho Books and
-- QuickBooks have named templates picked on the document itself. NetSuite has
-- custom transaction forms. In all of them the shape is made ONCE, given a
-- NAME, and after that it is chosen from a list — never typed again.
--
-- So: public.document_formats. A row is a named shape — "Nepal L/C set" —
-- holding the same object db/040 validates. A party points at one; an invoice
-- points at one too AND keeps a copy of what it held at the moment it was
-- raised, the way it keeps the company's bank block (db/015, db/039).
--
-- That copy is the whole reason an invoice stores both. Editing a shape next
-- year must change the invoices raised after it and nothing else: paper
-- already sent cannot be allowed to change under the buyer's hands.
--
-- parties.doc_format (db/040) stops being read here. Nothing had been typed
-- into it, so nothing is lost; the column is left in place to be dropped on
-- the owner's word, the way every other leftover column is.

create table if not exists public.document_formats (
  id         uuid primary key default gen_random_uuid(),
  name       text not null,
  format     jsonb not null default '{}'::jsonb,
  created_by uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);

comment on table public.document_formats is 'db/041: named document shapes — what a buyer''s documents leave off and add.';

-- Two live shapes cannot share a name, however they are capitalised: the desk
-- picks them from a list by name, and two "Nepal set"s would be a trap.
create unique index if not exists document_formats_name_live
  on public.document_formats (lower(name)) where deleted_at is null;

alter table public.document_formats enable row level security;

drop policy if exists document_formats_read on public.document_formats;

-- Anyone who raises paperwork may READ the shapes, because the party form and
-- the invoice form both offer the list. Writing goes through save_doc_format
-- below, which holds the parties grant — the house rule that every write is an
-- RPC (Bible §4). Without an insert, update or delete policy, row-level
-- security refuses all three from the browser, admin included.
create policy document_formats_read on public.document_formats for select
  using (public.has_access('parties') or public.has_access('proforma') or public.has_access('shipments'));

grant select on public.document_formats to authenticated;

alter table public.parties   add column if not exists doc_format_id uuid references public.document_formats(id);
alter table public.shipments add column if not exists doc_format_id uuid references public.document_formats(id);
alter table public.shipments add column if not exists doc_format_name text not null default '';

comment on column public.parties.doc_format_id        is 'db/041: the named shape this buyer''s documents are drawn in; null is the usual documents.';
comment on column public.shipments.doc_format_id      is 'db/041: the shape named when this invoice was raised.';
comment on column public.shipments.doc_format_name    is 'db/041: that shape''s name as it stood then, so an invoice can say what it was drawn in.';

-- Make one, rename one, change one, or put one away. Putting a shape away
-- never touches a party or an invoice: a party that pointed at it falls back
-- to the usual documents, and an invoice keeps the copy it froze.
create or replace function public.save_doc_format(p jsonb)
returns uuid
language plpgsql security definer set search_path = public
as $$
declare
  v_id   uuid := public._uuid(p ->> 'id');
  v_name text := btrim(coalesce(p ->> 'name', ''));
  v_fmt  jsonb;
  v_old  public.document_formats;
begin
  if not public.has_access('parties') then
    perform public._fail(403, 'You do not have access to the party master.');
  end if;

  if v_id is not null then
    select * into v_old from public.document_formats where id = v_id and deleted_at is null for update;
    if not found then perform public._fail(404, 'That document shape no longer exists.'); end if;
  end if;

  -- Putting one away is a separate errand and asks for nothing else.
  if coalesce((p ->> 'remove')::boolean, false) then
    if v_id is null then perform public._fail(400, 'Say which shape to put away.'); end if;
    update public.document_formats set deleted_at = now(), updated_at = now() where id = v_id;
    perform public._audit('Document shape put away', 'document_format', v_id::text, v_old.name,
      to_jsonb(v_old), null);
    return v_id;
  end if;

  if v_name = '' then perform public._fail(400, 'A document shape needs a name.'); end if;
  if length(v_name) > 60 then perform public._fail(400, 'A shape''s name is 60 characters at most.'); end if;
  if exists (select 1 from public.document_formats f
             where lower(f.name) = lower(v_name) and f.deleted_at is null
               and (v_id is null or f.id <> v_id)) then
    perform public._fail(409, 'There is already a document shape called that.');
  end if;

  v_fmt := public._doc_format(p -> 'format');

  if v_id is null then
    insert into public.document_formats (name, format, created_by)
    values (v_name, v_fmt, auth.uid()) returning id into v_id;
    perform public._audit('Document shape made', 'document_format', v_id::text, v_name, null,
      jsonb_build_object('name', v_name, 'format', v_fmt));
  else
    update public.document_formats set name = v_name, format = v_fmt, updated_at = now() where id = v_id;
    perform public._audit('Document shape changed', 'document_format', v_id::text, v_name,
      to_jsonb(v_old), jsonb_build_object('name', v_name, 'format', v_fmt));
  end if;
  return v_id;
end;
$$;

revoke all on function public.save_doc_format(jsonb) from anon, public;
grant execute on function public.save_doc_format(jsonb) to authenticated;

-- save_party as db/040 left it, pointing at a shape instead of holding one.
create or replace function public.save_party(p jsonb)
returns uuid
language plpgsql security definer set search_path = public
as $$
declare
  v_id     uuid  := public._uuid(p ->> 'id');
  v_type   text  := coalesce(p ->> 'type', '');
  v_cur    text  := coalesce(nullif(p ->> 'currency', ''), 'USD');
  v_name   text  := btrim(coalesce(p ->> 'buyerName', ''));
  v_items  jsonb := coalesce(p -> 'products', '[]'::jsonb);
  v_opts   text[];
  v_alt    jsonb;
  v_before jsonb;
begin
  if not public.has_access('parties') then perform public._fail(403, 'You do not have access to the party master.'); end if;
  if v_name = '' then perform public._fail(400, 'Buyer name is required.'); end if;
  if v_type not in ('international', 'domestic') then perform public._fail(400, 'Party type must be international or domestic.'); end if;
  if v_cur not in ('USD', 'INR') then perform public._fail(400, 'Currency must be USD or INR.'); end if;
  if jsonb_typeof(v_items) is distinct from 'array' then perform public._fail(400, 'Products must be a list.'); end if;
  if exists (select 1 from jsonb_array_elements(v_items) e where btrim(coalesce(e ->> 'name', '')) = '') then
    perform public._fail(400, 'Every product line needs a name.');
  end if;
  -- The unit the weights were typed in: grams, kilograms or MT, nothing else.
  -- (The weights themselves always arrive, and are stored, in kilograms.)
  if exists (select 1 from jsonb_array_elements(v_items) e
             where e ? 'weightUnit' and coalesce(e ->> 'weightUnit', '') not in ('g', 'kg', 'mt')) then
    perform public._fail(400, 'Weight is given in grams, kilograms or MT.');
  end if;
  -- The same for the weight of one piece (which always arrives in grams).
  if exists (select 1 from jsonb_array_elements(v_items) e
             where e ? 'packWeightUnit' and coalesce(e ->> 'packWeightUnit', '') not in ('g', 'kg', 'mt')) then
    perform public._fail(400, 'The weight of a piece is given in grams, kilograms or MT.');
  end if;
  -- Shelf life is a length and a unit, as typed: months or years, nothing else.
  if exists (select 1 from jsonb_array_elements(v_items) e
             where e ? 'shelfLifeUnit' and coalesce(e ->> 'shelfLifeUnit', '') not in ('months', 'years')) then
    perform public._fail(400, 'Shelf life is given in months or years.');
  end if;
  if exists (select 1 from jsonb_array_elements(v_items) e where public._num(e ->> 'shelfLife', 'Shelf life') < 0) then
    perform public._fail(400, 'A shelf life cannot be negative.');
  end if;

  select coalesce(array_agg(distinct btrim(x)), '{}') into v_opts
  from jsonb_array_elements_text(
    case when jsonb_typeof(p -> 'consigneeOptions') = 'array' then p -> 'consigneeOptions' else '[]'::jsonb end) x
  where btrim(x) <> '';

  -- Other names the same party orders under. Blank rows are dropped; a row
  -- with an address but no name is refused rather than silently lost.
  if p ? 'altBuyers' and jsonb_typeof(p -> 'altBuyers') is distinct from 'array' then
    perform public._fail(400, 'Other buyer names must be a list.');
  end if;
  if exists (
    select 1 from jsonb_array_elements(case when p ? 'altBuyers' then p -> 'altBuyers' else '[]'::jsonb end) e
    where btrim(coalesce(e ->> 'name', '')) = '' and btrim(coalesce(e ->> 'address', '')) <> ''
  ) then
    perform public._fail(400, 'Every other buyer needs a name, not only an address.');
  end if;
  select coalesce(jsonb_agg(jsonb_build_object(
           'name', btrim(t.e ->> 'name'),
           'address', btrim(coalesce(t.e ->> 'address', ''))) order by t.ord), '[]'::jsonb)
    into v_alt
  from jsonb_array_elements(case when p ? 'altBuyers' then p -> 'altBuyers' else '[]'::jsonb end)
       with ordinality as t(e, ord)
  where btrim(coalesce(t.e ->> 'name', '')) <> '';

  if v_id is not null then
    perform 1 from public.parties where id = v_id and deleted_at is null for update;
    if not found then perform public._fail(404, 'That party no longer exists.'); end if;
    v_before := public._party_snapshot(v_id);
    update public.parties set
      type = v_type, buyer_name = v_name,
      buyer_address = coalesce(p ->> 'buyerAddress', ''),
      consignee_name = coalesce(p ->> 'consigneeName', ''),
      consignee_address = coalesce(p ->> 'consigneeAddress', ''),
      consignee_options = v_opts,
      alt_buyers = case when p ? 'altBuyers' then v_alt else alt_buyers end,
      -- db/041: which named shape this buyer's documents are drawn in. A
      -- save that does not carry the key leaves the choice alone; one that
      -- carries it empty means the usual documents.
      doc_format_id = case when p ? 'docFormatId' then public._uuid(p ->> 'docFormatId') else doc_format_id end,
      -- Added in db/021. A save that does not carry a key leaves that value alone.
      buyer_mobile = case when p ? 'buyerMobile' then btrim(coalesce(p ->> 'buyerMobile', '')) else buyer_mobile end,
      buyer_email = case when p ? 'buyerEmail' then btrim(coalesce(p ->> 'buyerEmail', '')) else buyer_email end,
      buyer_tax_id = case when p ? 'buyerTaxId' then btrim(coalesce(p ->> 'buyerTaxId', '')) else buyer_tax_id end,
      consignee_mobile = case when p ? 'consigneeMobile' then btrim(coalesce(p ->> 'consigneeMobile', '')) else consignee_mobile end,
      consignee_email = case when p ? 'consigneeEmail' then btrim(coalesce(p ->> 'consigneeEmail', '')) else consignee_email end,
      consignee_tax_id = case when p ? 'consigneeTaxId' then btrim(coalesce(p ->> 'consigneeTaxId', '')) else consignee_tax_id end,
      country = coalesce(p ->> 'country', ''), currency = v_cur,
      shipment_term = coalesce(p ->> 'shipmentTerm', ''),
      payment_term = coalesce(p ->> 'paymentTerm', ''),
      conditions = coalesce(p ->> 'conditions', ''),
      port_of_loading = coalesce(p ->> 'portOfLoading', ''),
      destination_port = coalesce(p ->> 'destinationPort', ''),
      updated_at = now()
    where id = v_id;
  else
    insert into public.parties (type, buyer_name, buyer_address, consignee_name, consignee_address,
      consignee_options, country, currency, shipment_term, payment_term, conditions,
      port_of_loading, destination_port, alt_buyers, created_by,
      buyer_mobile, buyer_email, buyer_tax_id, consignee_mobile, consignee_email, consignee_tax_id,
      doc_format_id)
    values (v_type, v_name, coalesce(p ->> 'buyerAddress', ''), coalesce(p ->> 'consigneeName', ''),
      coalesce(p ->> 'consigneeAddress', ''), v_opts, coalesce(p ->> 'country', ''), v_cur,
      coalesce(p ->> 'shipmentTerm', ''), coalesce(p ->> 'paymentTerm', ''), coalesce(p ->> 'conditions', ''),
      coalesce(p ->> 'portOfLoading', ''), coalesce(p ->> 'destinationPort', ''), v_alt, auth.uid(),
      btrim(coalesce(p ->> 'buyerMobile', '')), btrim(coalesce(p ->> 'buyerEmail', '')), btrim(coalesce(p ->> 'buyerTaxId', '')),
      btrim(coalesce(p ->> 'consigneeMobile', '')), btrim(coalesce(p ->> 'consigneeEmail', '')), btrim(coalesce(p ->> 'consigneeTaxId', '')),
      public._uuid(p ->> 'docFormatId'))
    returning id into v_id;
  end if;

  -- Product lines are diffed, not wiped and re-inserted: a line that survives
  -- an edit keeps its id, so documents that reference it stay traceable.
  delete from public.party_products pp
  where pp.party_id = v_id
    and not exists (select 1 from jsonb_array_elements(v_items) e where public._uuid(e ->> 'id') = pp.id);

  update public.party_products pp set
    name = btrim(e ->> 'name'), hsn = coalesce(e ->> 'hsn', ''),
    rate = public._num(e ->> 'rate', 'Rate'), mrp = public._num(e ->> 'mrp', 'MRP'),
    net_wt = public._num(e ->> 'netWt', 'Net weight'), gross_wt = public._num(e ->> 'grossWt', 'Gross weight'),
    packs_per_box = public._num(e ->> 'packsPerBox', 'Packs per box')::int,
    weight_per_pack_g = public._num(e ->> 'weightPerPackG', 'Weight per pack'),
    -- Added in db/018. A line sent without these keys keeps what it has.
    shelf_life = case when e ? 'shelfLife' then public._num(e ->> 'shelfLife', 'Shelf life') else pp.shelf_life end,
    shelf_life_unit = case when e ? 'shelfLifeUnit' then e ->> 'shelfLifeUnit' else pp.shelf_life_unit end,
    -- Added in db/019. Same rule: a line sent without the key keeps its unit.
    weight_unit = case when e ? 'weightUnit' then e ->> 'weightUnit' else pp.weight_unit end,
    -- Added in db/020. Same rule: a line sent without these keys keeps what it has.
    secondary_name = case when e ? 'secondaryName' then btrim(coalesce(e ->> 'secondaryName', '')) else pp.secondary_name end,
    pack_weight_unit = case when e ? 'packWeightUnit' then e ->> 'packWeightUnit' else pp.pack_weight_unit end
  from jsonb_array_elements(v_items) e
  where pp.party_id = v_id and pp.id = public._uuid(e ->> 'id');

  insert into public.party_products (party_id, name, hsn, rate, mrp, net_wt, gross_wt, packs_per_box, weight_per_pack_g,
    shelf_life, shelf_life_unit, weight_unit, secondary_name, pack_weight_unit)
  select v_id, btrim(e ->> 'name'), coalesce(e ->> 'hsn', ''),
    public._num(e ->> 'rate', 'Rate'), public._num(e ->> 'mrp', 'MRP'),
    public._num(e ->> 'netWt', 'Net weight'), public._num(e ->> 'grossWt', 'Gross weight'),
    public._num(e ->> 'packsPerBox', 'Packs per box')::int, public._num(e ->> 'weightPerPackG', 'Weight per pack'),
    public._num(e ->> 'shelfLife', 'Shelf life'), coalesce(nullif(e ->> 'shelfLifeUnit', ''), 'months'),
    coalesce(nullif(e ->> 'weightUnit', ''), 'g'),
    btrim(coalesce(e ->> 'secondaryName', '')), coalesce(nullif(e ->> 'packWeightUnit', ''), 'g')
  from jsonb_array_elements(v_items) e
  where not exists (
    select 1 from public.party_products pp where pp.party_id = v_id and pp.id = public._uuid(e ->> 'id'));

  perform public._audit(case when v_before is null then 'Party created' else 'Party edited' end,
    'party', v_id::text, v_name, v_before, public._party_snapshot(v_id));
  return v_id;
end;
$$;

-- save_shipment as db/040 left it. It now copies the named shape onto the
-- invoice — the id, what the shape held, and the name it went out under.
create or replace function public.save_shipment(p jsonb)
returns jsonb
language plpgsql security definer set search_path = public
as $$
declare
  v_pi       public.proformas;
  -- db/041: the named shape these documents are drawn in, and the copy of it
  -- that is frozen onto the invoice.
  v_shape_id uuid;
  v_shape    jsonb := '{}'::jsonb;
  v_shape_nm text  := '';
  v_items    jsonb   := coalesce(p -> 'items', '[]'::jsonb);
  v_freight  numeric := public._num(p ->> 'freight', 'Freight');
  v_other    numeric := public._num(p ->> 'otherAdj', 'Other charge');
  v_gst_pct  numeric := public._num(p ->> 'gstPercent', 'GST %');
  -- db/030: there is no round off anywhere. Every figure stands as it is,
  -- to 2 decimals. The column is kept so older invoices still read.
  v_round    numeric := 0;
  v_exch     numeric := public._num(p ->> 'exchangeRate', 'Exchange rate');
  -- The number and date are typed by the desk (db/030). The number is the
  -- owner's own series; one number goes on all three export documents.
  v_no_in    text    := btrim(coalesce(p ->> 'docNo', ''));
  v_date     date    := public._date(p ->> 'docDate', 'Invoice date');
  -- What the export documents carry of their own (db/031). All typed; none
  -- of them changes a figure.
  v_sb_no    text    := btrim(coalesce(p ->> 'shippingBillNo', ''));
  v_sb_date  date    := public._date(p ->> 'shippingBillDate', 'Shipping bill date');
  v_pre      text    := btrim(coalesce(p ->> 'preCarriage', ''));
  v_receipt  text    := btrim(coalesce(p ->> 'portOfReceipt', ''));
  v_ref      text    := btrim(coalesce(p ->> 'exporterRef', ''));
  -- Freight folded into the rate (db/033, spec 5): the toggle, the percentage
  -- every chosen rate goes up by, and the value it is spread over.
  v_fir      boolean := public._flag(p ->> 'freightInRate');
  v_pct      numeric;
  v_chosen   numeric;
  v_n        integer;
  v_marked   integer;
  v_inr_base numeric;
  v_com_cur  text;
  v_intl     boolean;
  v_boxes    numeric; v_packs numeric; v_net numeric; v_gross numeric;
  v_base     numeric; v_doc_total numeric; v_inr_total numeric; v_gst numeric; v_com_total numeric;
  v_company  jsonb;
  v_no       text;
  v_row      public.shipments;
  v_id       uuid    := public._uuid(p ->> 'id');
  v_old      public.shipments;
  v_tax_doc  jsonb;
  v_com_doc  jsonb;
  v_pack     jsonb;
begin
  if not public.has_access('shipments') then perform public._fail(403, 'You do not have access to shipments.'); end if;

  -- A typed number: the GST rule is 16 characters, letters, digits, - and /.
  -- Left empty, the automatic series still gives one (below).
  if v_no_in <> '' then
    if length(v_no_in) > 16 or v_no_in !~ '^[A-Za-z0-9][A-Za-z0-9/-]*$' then
      perform public._fail(400, 'An invoice number can use letters, digits, - and / only, up to 16 characters.');
    end if;
    if exists (select 1 from public.shipments
               where upper(btrim(doc_no)) = upper(v_no_in) and id is distinct from v_id and deleted_at is null) then
      perform public._fail(409, 'Invoice number ' || v_no_in || ' is already in use. Type a different number.');
    end if;
  end if;
  if v_date is not null and (v_date < date '2000-01-01' or v_date > date '2100-12-31') then
    perform public._fail(400, 'Check the invoice date — the year looks wrong.');
  end if;

  if v_id is not null then
    -- Editing: the shipment as it stands, from the version that was opened,
    -- and the proforma it was raised against (which no longer changes).
    select * into v_old from public.shipments where id = v_id and deleted_at is null for update;
    if not found then perform public._fail(404, 'That shipment no longer exists.'); end if;
    if nullif(p ->> 'expectedUpdatedAt', '') is not null
       and v_old.updated_at <> (p ->> 'expectedUpdatedAt')::timestamptz then
      perform public._fail(409, 'Someone else changed this shipment since you opened it. Reload to see their version.');
    end if;
    select * into v_pi from public.proformas where id = v_old.proforma_id;
    if not found then
      perform public._fail(409, 'The proforma this shipment was raised against is missing, so it cannot be recalculated.');
    end if;
  else
    -- The row lock is what stops two people invoicing the same proforma at once.
    select * into v_pi from public.proformas
    where id = public._uuid(p ->> 'piId') and deleted_at is null for update;
    if not found then perform public._fail(404, 'That proforma no longer exists.'); end if;
    if v_pi.shipment_id is not null then
      perform public._fail(409, v_pi.doc_no || ' has already been invoiced. Reload to see it.');
    end if;
  end if;

  perform public._check_lines(v_items, 'name');
  v_intl := v_pi.type = 'international';

  -- Freight folded into the rate (db/033, spec 5). A proforma sold FOB and
  -- shipped CIF/CFR: we book the vessel, and the freight is NOT a line of its
  -- own — it goes inside the rates. Every chosen line's rate goes up by the
  -- same percentage, so two pack sizes of one product keep their ratio and the
  -- bigger pack stays the dearer one. Nothing is rounded off to make the total
  -- come out: the few cents the rounding leaves are shown on the form instead.
  if v_fir then
    if not v_intl then
      perform public._fail(400, 'Freight goes into the rate on export invoices only.');
    end if;
    if v_freight <= 0 then
      perform public._fail(400, 'Enter the freight amount before adding it into the rates.');
    end if;

    -- The rate before any freight — the proforma's. It is kept on the line, so
    -- this can be worked out again, undone, or read in a report (spec 5.8).
    select jsonb_agg(e || jsonb_build_object('fobRate',
             public._num(coalesce(nullif(e ->> 'fobRate', ''), e ->> 'rate'), 'Rate')) order by ord)
      into v_items
    from jsonb_array_elements(v_items) with ordinality as t(e, ord);
    v_items := coalesce(v_items, '[]'::jsonb);

    select count(*), count(*) filter (where public._flag(e ->> 'freightApplied'))
      into v_n, v_marked
    from jsonb_array_elements(v_items) e;
    if v_marked > 3 then
      perform public._fail(400, 'Freight can go into at most three products. Untick the others.');
    end if;
    -- Nothing ticked: three products or fewer all carry it; more than three,
    -- and the three biggest by value do (spec 5.3). The desk can tick its own.
    if v_marked = 0 then
      select jsonb_agg(e || jsonb_build_object('freightApplied', v_n <= 3 or rk <= 3) order by ord)
        into v_items
      from (select e, ord, row_number() over (
              order by public._num(e ->> 'boxQty') * public._num(e ->> 'fobRate') desc, ord) as rk
            from jsonb_array_elements(v_items) with ordinality as t(e, ord)) q;
      v_items := coalesce(v_items, '[]'::jsonb);
    end if;

    select coalesce(sum(public._num(e ->> 'boxQty') * public._num(e ->> 'fobRate')), 0)
      into v_chosen
    from jsonb_array_elements(v_items) e
    where public._flag(e ->> 'freightApplied');
    if v_chosen <= 0 then
      perform public._fail(400, 'The products ticked to carry the freight are worth nothing, so there is nothing to spread it over.');
    end if;
    v_pct := v_freight / v_chosen;

    -- The new rate, to 2 decimals. A rate typed by hand on the line wins over
    -- the worked-out one (spec 5.6).
    select jsonb_agg(e || jsonb_build_object('rate', q.r, 'freightPerBox', round(q.r - g.f, 2)) order by ord)
      into v_items
    from jsonb_array_elements(v_items) with ordinality as t(e, ord),
         lateral (select public._num(e ->> 'fobRate') as f) g,
         lateral (select case
             when public._num(e ->> 'rateTyped', 'Typed rate') > 0 then round(public._num(e ->> 'rateTyped'), 2)
             when public._flag(e ->> 'freightApplied') then round(g.f * (1 + v_pct), 2)
             else g.f end as r) q;
    v_items := coalesce(v_items, '[]'::jsonb);
  else
    -- The toggle off: the rates are the proforma's again, and a line keeps
    -- nothing of a freight that was once inside it.
    select jsonb_agg((e - 'fobRate' - 'freightApplied' - 'freightPerBox' - 'rateTyped')
             || case when e ? 'fobRate' then jsonb_build_object('rate', public._num(e ->> 'fobRate')) else '{}'::jsonb end
             order by ord)
      into v_items
    from jsonb_array_elements(v_items) with ordinality as t(e, ord);
    v_items := coalesce(v_items, '[]'::jsonb);
  end if;

  select coalesce(sum(public._num(e ->> 'boxQty', 'Box quantity')), 0),
         coalesce(sum(public._num(e ->> 'boxQty') * public._num(e ->> 'packsPerBox', 'Packs per box')), 0),
         coalesce(sum(public._num(e ->> 'boxQty') * public._num(e ->> 'netWt', 'Net weight')), 0),
         coalesce(sum(public._num(e ->> 'boxQty') * public._num(e ->> 'grossWt', 'Gross weight')), 0),
         coalesce(sum(public._num(e ->> 'boxQty') *
           public._num(case when v_intl then e ->> 'rate' else e ->> 'mrp' end, 'Rate')), 0)
    into v_boxes, v_packs, v_net, v_gross, v_base
  from jsonb_array_elements(v_items) e;
  if v_boxes <= 0 then perform public._fail(400, 'Enter the stuffed box quantity on at least one line.'); end if;

  if v_other <> 0 and btrim(coalesce(p ->> 'otherReason', '')) = '' then
    perform public._fail(400, 'Give a reason for the other charge or deduction.');
  end if;

  if v_pi.currency = 'INR' then
    v_exch := 1;
  elsif v_exch <= 0 then
    perform public._fail(400, 'Enter the exchange rate — the tax invoice is in INR and this proforma is in ' || v_pi.currency || '.');
  end if;

  -- The rupee rate of a line is its own rate at the exchange rate, to 2
  -- decimals — the figure the export invoice prints — and its rupee amount is
  -- the boxes at that rate. Both are stored on the line (db/031) so a document
  -- never works them out again and the printed lines always add up.
  select jsonb_agg(e || jsonb_build_object('inrRate', r, 'inrAmount', round(public._num(e ->> 'boxQty') * r, 2)) order by ord),
         sum(round(public._num(e ->> 'boxQty') * r, 2))
    into v_items, v_inr_base
  from jsonb_array_elements(v_items) with ordinality as t(e, ord),
       lateral (select round(public._num(case when v_intl then e ->> 'rate' else e ->> 'mrp' end) * v_exch, 2) as r) q;
  v_items := coalesce(v_items, '[]'::jsonb);
  v_inr_base := coalesce(v_inr_base, 0);

  v_com_cur := coalesce(nullif(p ->> 'commercialCurrency', ''), v_pi.currency);
  if v_com_cur not in ('USD', 'INR') then perform public._fail(400, 'Commercial invoice currency must be USD or INR.'); end if;

  -- With the freight inside the rates it is already in v_base; adding it
  -- again would charge it twice (db/033).
  v_doc_total := round(v_base + (case when v_fir then 0 else v_freight end) + v_other, 2);
  -- Not the document total at the rate: the lines as printed, plus the
  -- charges beside them (db/031). The two differ by a paisa or two.
  v_inr_total := round(v_inr_base + ((case when v_fir then 0 else v_freight end) + v_other) * v_exch, 2);
  v_gst       := round(v_inr_total * v_gst_pct / 100, 2);
  v_com_total := case
    when v_com_cur = v_pi.currency then v_doc_total
    when v_com_cur = 'INR'         then v_inr_total
    else round(v_doc_total / v_exch, 2)
  end;

  -- The company block is read here, not sent by the browser, so a user without
  -- access to the company profile still produces a correct invoice.
  select jsonb_build_object('name', c.name, 'address', c.address, 'bankName', c.bank_name,
           'accountName', c.account_name, 'bankBranch', c.bank_branch,
           'accountNo', c.account_no, 'swift', c.swift, 'gstNo', c.gst_no, 'iecCode', c.iec_code,
           -- db/039: the IFSC is on the bank block of every document now.
           'ifsc', c.ifsc,
           -- db/032: the rest of what the exporter block shows.
           'panNo', c.pan_no, 'cin', c.cin, 'fssai', c.fssai, 'udyam', c.udyam,
           'tel', c.tel, 'email', c.email, 'mobile', c.mobile)
    into v_company from public.company_profile c where c.id = 1;

  -- The three document blocks are worked out once, for invoicing and editing alike.
  v_tax_doc := jsonb_build_object('consignee', coalesce(nullif(btrim(p ->> 'taxConsignee'), ''), 'TO THE ORDER'),
      'currency', 'INR', 'total', v_inr_total, 'gst', v_gst, 'roundOff', v_round,
      'grandTotal', v_inr_total + v_gst + v_round);
  v_com_doc := jsonb_build_object('consignee', coalesce(nullif(btrim(p ->> 'commercialConsignee'), ''), v_pi.consignee_name),
      'currency', v_com_cur, 'total', v_com_total);
  v_pack    := jsonb_build_object('totalBoxes', v_boxes, 'totalPacks', v_packs, 'netWeight', v_net,
      'grossWeight', v_gross, 'grandTotal', v_net + v_gross);

  -- db/041: which shape, and what it holds right now. On an edit the desk
  -- may name a different one; a save that says nothing about it leaves the
  -- invoice as it was. On a new invoice the buyer's own shape stands.
  v_shape_id := case when p ? 'docFormatId' then public._uuid(p ->> 'docFormatId')
                     else (select pa.doc_format_id from public.parties pa where pa.id = v_pi.party_id) end;
  select f.format, f.name into v_shape, v_shape_nm
  from public.document_formats f where f.id = v_shape_id and f.deleted_at is null;
  v_shape := coalesce(v_shape, '{}'::jsonb);
  v_shape_nm := coalesce(v_shape_nm, '');

  if v_id is not null then
    -- The number and the date can be corrected on an edit (db/030): they are
    -- typed by hand, so a typo must be fixable, and every change is audited.
    -- The proforma it is against, the buyer copied from it, who raised it and
    -- the company block as it stood when the set was generated do not change.
    update public.shipments set
      doc_no    = case when v_no_in <> '' then v_no_in else doc_no end,
      -- one number on all three documents; an older invoice's -TAX / -COM
      -- numbers are brought into line the first time it is edited
      tax_doc_no        = case when v_no_in <> '' then v_no_in else tax_doc_no end,
      commercial_doc_no = case when v_no_in <> '' then v_no_in else commercial_doc_no end,
      doc_date  = coalesce(v_date, doc_date),
      exchange_rate = v_exch,
      container_no = coalesce(p ->> 'containerNo', ''), vehicle_no = coalesce(p ->> 'vehicleNo', ''),
      customs_seal = coalesce(p ->> 'customSeal', ''), line_seal = coalesce(p ->> 'lineSeal', ''),
      port_of_loading = coalesce(nullif(p ->> 'portOfLoading', ''), v_pi.port_of_loading),
      incoterm = coalesce(nullif(p ->> 'incoterm', ''), v_pi.shipment_term),
      gst_percent = v_gst_pct, round_off = v_round, freight = v_freight, other_adjustment = v_other,
      other_reason = coalesce(p ->> 'otherReason', ''), freight_in_rate = v_fir,
      payment_term = coalesce(p ->> 'paymentTerm', payment_term),
      -- db/041: the shape, re-copied only when the desk names one. An edit
      -- that says nothing about it leaves what was frozen at invoicing alone.
      doc_format_id   = case when p ? 'docFormatId' then v_shape_id else doc_format_id end,
      doc_format      = case when p ? 'docFormatId' then v_shape else doc_format end,
      doc_format_name = case when p ? 'docFormatId' then v_shape_nm else doc_format_name end,
      shipping_bill_no = v_sb_no, shipping_bill_date = v_sb_date, pre_carriage = v_pre,
      port_of_receipt = v_receipt, exporter_ref = v_ref,
      tax_invoice = v_tax_doc, commercial_invoice = v_com_doc, packing_list = v_pack,
      items = v_items, updated_at = now()
    where id = v_id
    returning * into v_row;
    perform public._audit('Shipment edited', 'shipment', v_row.id::text,
      v_row.doc_no || ' against ' || v_pi.doc_no || ' — ' || v_pi.buyer_name, to_jsonb(v_old), to_jsonb(v_row));
    return jsonb_build_object('id', v_row.id, 'doc_no', v_row.doc_no);
  end if;

  -- The typed number, else the automatic series — which steps over any
  -- number already typed by hand, so the two can never collide.
  if v_no_in <> '' then
    v_no := v_no_in;
  else
    loop
      v_no := public._alloc_doc_no('final');
      exit when not exists (select 1 from public.shipments where upper(btrim(doc_no)) = upper(v_no) and deleted_at is null);
    end loop;
  end if;

  insert into public.shipments (doc_no, tax_doc_no, commercial_doc_no, doc_date, proforma_id, proforma_no,
    proforma_date, buyer_name, buyer_address, order_no, order_date, exchange_rate, container_no, vehicle_no,
    customs_seal, line_seal, port_of_loading, incoterm, gst_percent, round_off, freight, other_adjustment,
    other_reason, freight_in_rate, payment_term, doc_format_id, doc_format, doc_format_name, shipping_bill_no, shipping_bill_date, pre_carriage, port_of_receipt, exporter_ref,
    tax_invoice, commercial_invoice, packing_list, company_snapshot, items, created_by)
  values (v_no, v_no, v_no, coalesce(v_date, public.ist_today()), v_pi.id, v_pi.doc_no, v_pi.doc_date,
    v_pi.buyer_name, v_pi.buyer_address, v_pi.order_no, v_pi.order_date, v_exch,
    coalesce(p ->> 'containerNo', ''), coalesce(p ->> 'vehicleNo', ''), coalesce(p ->> 'customSeal', ''),
    coalesce(p ->> 'lineSeal', ''), coalesce(nullif(p ->> 'portOfLoading', ''), v_pi.port_of_loading),
    coalesce(nullif(p ->> 'incoterm', ''), v_pi.shipment_term), v_gst_pct, v_round, v_freight, v_other,
    coalesce(p ->> 'otherReason', ''), v_fir,
    coalesce(nullif(p ->> 'paymentTerm', ''), v_pi.payment_term, ''),
    -- db/041: the shape is COPIED onto the invoice beside the company block,
    -- not merely pointed at. Editing the shape next year changes the invoices
    -- raised after it and nothing else, so a reprint matches the paper sent.
    v_shape_id, v_shape, v_shape_nm,
    v_sb_no, v_sb_date, v_pre, v_receipt, v_ref,
    v_tax_doc, v_com_doc, v_pack,
    coalesce(v_company, '{}'::jsonb), v_items, auth.uid())
  returning * into v_row;

  update public.proformas set shipment_id = v_row.id, updated_at = now() where id = v_pi.id;

  perform public._audit('Shipment invoiced', 'shipment', v_row.id::text,
    v_no || ' against ' || v_pi.doc_no || ' — ' || v_pi.buyer_name, null, to_jsonb(v_row));
  return jsonb_build_object('id', v_row.id, 'doc_no', v_no);
end;
$$;

do $$
declare
  party_src text;
  ship_src  text;
begin
  for party_src in
    select unnest(array['parties.doc_format_id', 'shipments.doc_format_id', 'shipments.doc_format_name'])
  loop
    if not exists (
      select 1 from information_schema.columns
      where table_schema = 'public' and table_name = split_part(party_src, '.', 1)
        and column_name = split_part(party_src, '.', 2)
    ) then
      raise exception 'db/041: % is missing', party_src;
    end if;
  end loop;

  if not exists (select 1 from pg_tables where schemaname = 'public' and tablename = 'document_formats') then
    raise exception 'db/041: document_formats is missing';
  end if;
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'document_formats'
                 and policyname = 'document_formats_read') then
    raise exception 'db/041: document_formats has no read policy';
  end if;
  -- and no way to write to it from a browser
  if exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'document_formats'
             and cmd in ('INSERT', 'UPDATE', 'DELETE')) then
    raise exception 'db/041: document_formats must only be written through save_doc_format';
  end if;

  select prosrc into party_src from pg_proc p join pg_namespace n on n.oid = p.pronamespace
  where n.nspname = 'public' and p.proname = 'save_party';
  select prosrc into ship_src from pg_proc p join pg_namespace n on n.oid = p.pronamespace
  where n.nspname = 'public' and p.proname = 'save_shipment';
  if party_src !~ 'doc_format_id = case when p \? ''docFormatId''' then
    raise exception 'db/041: save_party does not read the shape';
  end if;
  if ship_src !~ 'v_shape_id, v_shape, v_shape_nm' then
    raise exception 'db/041: save_shipment does not freeze the shape';
  end if;
end;
$$;

insert into public.app_schema_migrations (id, name)
values (41, 'named_document_shapes') on conflict (id) do nothing;
