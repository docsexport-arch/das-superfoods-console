-- db/032 — room on the company profile for the rest of what a document shows.
--
-- APPLIED, THEN LEFT STANDING EMPTY. This migration was applied on 2026-12-05;
-- the owner's answer came the same day: the company details already carry what
-- a document shows, and UDYAM and FSSAI are to be printed nowhere. So the
-- console sets none of these seven, prints none of them, and reads the PAN out
-- of the GSTIN the profile already holds (lib/shipment-docs.js, decisions/050).
-- The columns stand, empty and never null, against the day one is wanted — a
-- shipment freezes them with the rest of the company block, so nothing has to
-- change here then. No data is dropped to tidy this up.
--
-- On the invoice-module spec (section 1): the exporter block is fixed, read
-- from the company profile, and reads
--
--     Tel: +91-...
--     GSTIN No.: ...
--     PAN No. ..., IE Code: ...
--
-- The profile already held the name, address, GSTIN, IE code and the bank
-- details. This adds the seven that were missing — PAN, CIN, FSSAI, UDYAM,
-- telephone, e-mail and mobile — all typed by the owner on the Company page.
-- Nothing here writes a value of theirs.
--
--   · additive only: seven text columns with defaults, never null;
--   · save_company learns the seven keys, and a save that does not carry one
--     leaves the stored value alone — a browser still running an older copy of
--     the console must not blank them (the rule of db/015);
--   · save_shipment freezes them onto the shipment with the rest of the
--     company block, so an invoice reprinted next year shows what stood when
--     it was raised.

alter table public.company_profile
  add column if not exists pan_no  text not null default '',
  add column if not exists cin     text not null default '',
  add column if not exists fssai   text not null default '',
  add column if not exists udyam   text not null default '',
  add column if not exists tel     text not null default '',
  add column if not exists email   text not null default '',
  add column if not exists mobile  text not null default '';

comment on column public.company_profile.pan_no is 'PAN. Printed in the exporter block of every document.';
comment on column public.company_profile.cin   is 'Corporate identity number. Printed in the exporter block.';
comment on column public.company_profile.fssai is 'FSSAI licence number. Printed in the exporter block.';
comment on column public.company_profile.udyam is 'UDYAM registration number. Printed in the exporter block.';
comment on column public.company_profile.tel   is 'Landline, as it should be printed.';
comment on column public.company_profile.email is 'The address a buyer should reply to.';
comment on column public.company_profile.mobile is 'Mobile number, as it should be printed.';

-- db/015's function with the seven keys added; everything else is unchanged.
create or replace function public.save_company(p jsonb)
returns void
language plpgsql security definer set search_path = public
as $$
declare
  v_before jsonb;
  v_after  jsonb;
begin
  if not public.has_access('company') then perform public._fail(403, 'You do not have access to the company profile.'); end if;
  select to_jsonb(c) into v_before from public.company_profile c where c.id = 1 for update;
  update public.company_profile set
    name = coalesce(p ->> 'name', ''), address = coalesce(p ->> 'address', ''),
    bank_name = coalesce(p ->> 'bankName', ''), account_no = coalesce(p ->> 'accountNo', ''),
    -- Added in db/015. A save that does not carry these keys leaves them as
    -- they are: an older copy of the console must not blank them.
    account_name = case when p ? 'accountName' then btrim(coalesce(p ->> 'accountName', '')) else account_name end,
    bank_branch  = case when p ? 'bankBranch'  then btrim(coalesce(p ->> 'bankBranch', ''))  else bank_branch end,
    -- Added in db/032, by the same rule.
    pan_no       = case when p ? 'panNo' then btrim(coalesce(p ->> 'panNo', '')) else pan_no end,
    cin          = case when p ? 'cin' then btrim(coalesce(p ->> 'cin', '')) else cin end,
    fssai        = case when p ? 'fssai' then btrim(coalesce(p ->> 'fssai', '')) else fssai end,
    udyam        = case when p ? 'udyam' then btrim(coalesce(p ->> 'udyam', '')) else udyam end,
    tel          = case when p ? 'tel' then btrim(coalesce(p ->> 'tel', '')) else tel end,
    email        = case when p ? 'email' then btrim(coalesce(p ->> 'email', '')) else email end,
    mobile       = case when p ? 'mobile' then btrim(coalesce(p ->> 'mobile', '')) else mobile end,
    swift = coalesce(p ->> 'swift', ''),
    gst_no = coalesce(p ->> 'gstNo', ''), iec_code = coalesce(p ->> 'iecCode', ''),
    updated_at = now()
  where id = 1
  returning to_jsonb(company_profile) into v_after;
  perform public._audit('Company profile edited', 'company', '1', coalesce(p ->> 'name', ''), v_before, v_after);
end;
$$;

create or replace function public.save_shipment(p jsonb)
returns jsonb
language plpgsql security definer set search_path = public
as $$
declare
  v_pi       public.proformas;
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

  v_doc_total := round(v_base + v_freight + v_other, 2);
  -- Not the document total at the rate: the lines as printed, plus the
  -- charges beside them (db/031). The two differ by a paisa or two.
  v_inr_total := round(v_inr_base + (v_freight + v_other) * v_exch, 2);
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
      other_reason = coalesce(p ->> 'otherReason', ''),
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
    other_reason, shipping_bill_no, shipping_bill_date, pre_carriage, port_of_receipt, exporter_ref,
    tax_invoice, commercial_invoice, packing_list, company_snapshot, items, created_by)
  values (v_no, v_no, v_no, coalesce(v_date, public.ist_today()), v_pi.id, v_pi.doc_no, v_pi.doc_date,
    v_pi.buyer_name, v_pi.buyer_address, v_pi.order_no, v_pi.order_date, v_exch,
    coalesce(p ->> 'containerNo', ''), coalesce(p ->> 'vehicleNo', ''), coalesce(p ->> 'customSeal', ''),
    coalesce(p ->> 'lineSeal', ''), coalesce(nullif(p ->> 'portOfLoading', ''), v_pi.port_of_loading),
    coalesce(nullif(p ->> 'incoterm', ''), v_pi.shipment_term), v_gst_pct, v_round, v_freight, v_other,
    coalesce(p ->> 'otherReason', ''),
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
begin
  execute 'revoke all on function public.save_company(jsonb) from anon, public';
  execute 'grant execute on function public.save_company(jsonb) to authenticated, service_role';
  execute 'revoke all on function public.save_shipment(jsonb) from anon, public';
  execute 'grant execute on function public.save_shipment(jsonb) to authenticated, service_role';
end $$;

-- ------------------------------------------------------------------ gates
do $$
declare
  bad     text;
  missing text;
  company text := pg_get_functiondef('public.save_company(jsonb)'::regprocedure);
  ship    text := pg_get_functiondef('public.save_shipment(jsonb)'::regprocedure);
begin
  -- 1. The seven columns exist and are never null.
  select string_agg(c, ', ') into missing
  from unnest(array['pan_no', 'cin', 'fssai', 'udyam', 'tel', 'email', 'mobile']) c
  where not exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'company_profile' and column_name = c
      and is_nullable = 'NO' and data_type = 'text');
  if missing is not null then raise exception 'db/032: company_profile is missing: %', missing; end if;

  -- 2. save_company reads every key, and keeps what an older client does not
  --    send. It still checks the caller and still ignores IFSC.
  if company not like '%p ? ''panNo''%' then raise exception 'db/032: save_company would blank panNo'; end if;
  if company not like '%p ? ''cin''%' then raise exception 'db/032: save_company would blank cin'; end if;
  if company not like '%p ? ''fssai''%' then raise exception 'db/032: save_company would blank fssai'; end if;
  if company not like '%p ? ''udyam''%' then raise exception 'db/032: save_company would blank udyam'; end if;
  if company not like '%p ? ''tel''%' then raise exception 'db/032: save_company would blank tel'; end if;
  if company not like '%p ? ''email''%' then raise exception 'db/032: save_company would blank email'; end if;
  if company not like '%p ? ''mobile''%' then raise exception 'db/032: save_company would blank mobile'; end if;
  if company not like '%has_access(''company'')%' then raise exception 'db/032: save_company lost its access check'; end if;
  if company ilike '%ifsc%' then raise exception 'db/032: save_company handles IFSC again'; end if;

  -- 3. A shipment freezes them with the rest of the company block.
  if ship not like '%''panNo'', c.pan_no, ''cin'', c.cin, ''fssai'', c.fssai, ''udyam'', c.udyam,%' then
    raise exception 'db/032: a shipment does not freeze the new company details';
  end if;
  if ship not like '%''tel'', c.tel, ''email'', c.email, ''mobile'', c.mobile)%' then
    raise exception 'db/032: a shipment does not freeze the telephone, e-mail or mobile';
  end if;
  -- and db/031 still stands inside it
  if ship not like '%v_inr_total := round(v_inr_base + (v_freight + v_other) * v_exch, 2);%' then
    raise exception 'db/032: save_shipment lost db/031';
  end if;
  if ship not like '%has_access(''shipments'')%' then raise exception 'db/032: save_shipment lost its access check'; end if;

  -- 4. Writing is still RPC-only, and nothing is callable signed out.
  if has_table_privilege('authenticated', 'public.company_profile', 'update') then
    raise exception 'db/032: company_profile is writable directly';
  end if;
  with fns as materialized (
    select p.oid, p.prosecdef from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.prokind = 'f'
  )
  select string_agg(f.oid::regprocedure::text, ', ') into bad from fns f
  where has_function_privilege('anon', f.oid, 'execute')
     or (f.prosecdef and has_function_privilege('authenticated', f.oid, 'execute')
         and pg_get_functiondef(f.oid) !~ '(has_access\(|is_admin\(|auth\.uid\(\))');
  if bad is not null then raise exception 'db/032: function open or unguarded: %', bad; end if;
end $$;

insert into public.app_schema_migrations (id, name)
values (32, 'company_profile_details') on conflict (id) do nothing;

select 'db/032 ✓ the company profile carries PAN, CIN, FSSAI, UDYAM, tel, e-mail and mobile' as status;
