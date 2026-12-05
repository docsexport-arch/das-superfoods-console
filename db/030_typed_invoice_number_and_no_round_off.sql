-- db/030 — the invoice number and date are typed, one number on all three
-- export documents, and no round off anywhere.
--
-- On the owner's answers to the invoice-module spec (Questions.docx,
-- 2026-12-05): "series of document number handled by me … in international
-- under invoice, all three documents have same document number going, which I
-- provide at the time of invoice creation"; and "there is no need to round off
-- the all data, but all value and number must in 2 digit".
--
--   · the number is typed when the invoice is raised, up to 16 characters of
--     letters, digits, - and / (the GST invoice-number rule). It must not be
--     one a live invoice already has;
--   · the SAME number goes on the commercial invoice, the export (tax)
--     invoice and the packing list. The -TAX / -COM suffixes are gone;
--   · the date is typed too; left empty it is today, as before;
--   · left empty, the number still comes from the automatic DS-INV series,
--     which now steps over any number typed by hand, so nothing collides;
--   · a number can be corrected on an edit — it is typed by hand, so a typo
--     must be fixable; the change is audited like any other;
--   · uniqueness is over LIVE invoices only, as it is for proformas (db/022)
--     and quotations (db/025): deleting an invoice frees its number again;
--   · round off is gone from the arithmetic: v_round is 0, so the stored
--     tax invoice carries roundOff 0 and nothing prints a round-off row.
--     The column stays — no data is ever removed.

-- Uniqueness over live rows only, case-insensitive (as db/022, db/025).
create unique index if not exists shipments_doc_no_live_ci
  on public.shipments (upper(btrim(doc_no))) where deleted_at is null;

alter table public.shipments drop constraint if exists shipments_doc_no_key;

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

  v_com_cur := coalesce(nullif(p ->> 'commercialCurrency', ''), v_pi.currency);
  if v_com_cur not in ('USD', 'INR') then perform public._fail(400, 'Commercial invoice currency must be USD or INR.'); end if;

  v_doc_total := round(v_base + v_freight + v_other, 2);
  v_inr_total := round(v_doc_total * v_exch, 2);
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
           'accountNo', c.account_no, 'swift', c.swift, 'gstNo', c.gst_no, 'iecCode', c.iec_code)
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
    other_reason, tax_invoice, commercial_invoice, packing_list, company_snapshot, items, created_by)
  values (v_no, v_no, v_no, coalesce(v_date, public.ist_today()), v_pi.id, v_pi.doc_no, v_pi.doc_date,
    v_pi.buyer_name, v_pi.buyer_address, v_pi.order_no, v_pi.order_date, v_exch,
    coalesce(p ->> 'containerNo', ''), coalesce(p ->> 'vehicleNo', ''), coalesce(p ->> 'customSeal', ''),
    coalesce(p ->> 'lineSeal', ''), coalesce(nullif(p ->> 'portOfLoading', ''), v_pi.port_of_loading),
    coalesce(nullif(p ->> 'incoterm', ''), v_pi.shipment_term), v_gst_pct, v_round, v_freight, v_other,
    coalesce(p ->> 'otherReason', ''),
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
  execute 'revoke all on function public.save_shipment(jsonb) from anon, public';
  execute 'grant execute on function public.save_shipment(jsonb) to authenticated, service_role';
end $$;

-- ------------------------------------------------------------------ gates
do $$
declare
  bad text;
  def text := pg_get_functiondef('public.save_shipment(jsonb)'::regprocedure);
begin
  -- 1. One save_shipment, signed-in only, still checking the caller itself.
  if (select count(*) from pg_proc p join pg_namespace n on n.oid = p.pronamespace
      where n.nspname = 'public' and p.proname = 'save_shipment') <> 1 then
    raise exception 'db/030: there must be exactly one save_shipment';
  end if;
  if has_function_privilege('anon', 'public.save_shipment(jsonb)', 'execute')
     or not has_function_privilege('authenticated', 'public.save_shipment(jsonb)', 'execute') then
    raise exception 'db/030: save_shipment has the wrong grants';
  end if;
  if def not like '%has_access(''shipments'')%' then raise exception 'db/030: save_shipment has no access check'; end if;

  -- 2. The number is typed, checked, and the same on all three documents.
  if def not like '%v_no_in    text    := btrim(coalesce(p ->> ''docNo'', ''''))%' then
    raise exception 'db/030: the invoice number is not read from the payload';
  end if;
  if def not like '%length(v_no_in) > 16%' or def not like '%[A-Za-z0-9][A-Za-z0-9/-]*%' then
    raise exception 'db/030: a typed invoice number is not checked against the GST rule';
  end if;
  if def not like '%upper(btrim(doc_no)) = upper(v_no_in) and id is distinct from v_id and deleted_at is null%' then
    raise exception 'db/030: a typed invoice number could repeat a live one';
  end if;
  if def not like '%values (v_no, v_no, v_no, coalesce(v_date, public.ist_today())%' then
    raise exception 'db/030: the three documents do not share one number and date';
  end if;
  if def like '%''-TAX''%' or def like '%''-COM''%' then
    raise exception 'db/030: the -TAX / -COM suffixes are still being given out';
  end if;
  if def not like '%_alloc_doc_no(''final'')%' then raise exception 'db/030: an empty number is no longer allocated'; end if;

  -- 3. An edit may correct the number and the date.
  if def not like '%doc_no    = case when v_no_in <> '''' then v_no_in else doc_no end%'
     or def not like '%doc_date  = coalesce(v_date, doc_date)%' then
    raise exception 'db/030: an edit cannot correct the number or the date';
  end if;

  -- 4. No round off anywhere.
  if def not like '%v_round    numeric := 0;%' then raise exception 'db/030: round off is still being read'; end if;
  if def like '%p ->> ''roundOff''%' then raise exception 'db/030: round off is still read from the payload'; end if;

  -- 5. Uniqueness over live invoices only.
  if not exists (select 1 from pg_indexes where schemaname = 'public' and indexname = 'shipments_doc_no_live_ci') then
    raise exception 'db/030: the unique index on live invoice numbers is missing';
  end if;
  select string_agg(i.indexname, ', ') into bad from pg_indexes i
  where i.schemaname = 'public' and i.tablename = 'shipments' and i.indexdef like '%UNIQUE%'
    and i.indexdef like '%doc_no%' and i.indexdef not like '%deleted_at IS NULL%';
  if bad is not null then raise exception 'db/030: a deleted invoice still holds its number: %', bad; end if;

  -- 6. Nothing callable without signing in; every definer function a
  --    signed-in user can call still checks the caller in its own body.
  with fns as materialized (
    select p.oid, p.prosecdef from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.prokind = 'f'
  )
  select string_agg(f.oid::regprocedure::text, ', ') into bad from fns f
  where has_function_privilege('anon', f.oid, 'execute')
     or (f.prosecdef and has_function_privilege('authenticated', f.oid, 'execute')
         and pg_get_functiondef(f.oid) !~ '(has_access\(|is_admin\(|auth\.uid\(\))');
  if bad is not null then raise exception 'db/030: function open or unguarded: %', bad; end if;
end $$;

insert into public.app_schema_migrations (id, name)
values (30, 'typed_invoice_number_and_no_round_off') on conflict (id) do nothing;

select 'db/030 ✓ the invoice number and date are typed, one number on all three documents, no round off' as status;
