-- db/033 — freight folded into the rate.
--
-- The scenario (spec section 5): the proforma was sold FOB, so the freight is
-- the consignee's. At shipment the buyer asks us to book the vessel, and the
-- shipment becomes CIF or CFR. The freight is then NOT shown as a line of its
-- own — it goes inside the product rate:
--
--     freight %  = freight ÷ (the value of the products chosen to carry it)
--     new rate   = FOB rate × (1 + freight %), to 2 decimals
--
-- Every chosen rate rises by the same percentage, so two pack sizes of one
-- product keep their ratio and the bigger pack stays the dearer one. Freight
-- goes into at most three products: all of them when there are three or fewer,
-- otherwise the three biggest by value unless the desk ticks its own three.
--
-- The owner's worked examples, which the tests pin:
--   · 4,065 boxes at US$ 12.30 + freight US$ 7,113.75 → US$ 14.05 a box,
--     US$ 57,113.25 in all;
--   · 340 g 1,000 at US$ 5.10 and 510 g 1,000 at US$ 6.00 + freight US$ 2,000
--     → US$ 6.02 and US$ 7.08, US$ 13,100 in all.
--
-- Nothing is rounded off to make the total come out (spec 5.6): because each
-- new rate is rounded to 2 decimals, the total can differ from
-- (FOB total + freight) by a few cents. The form shows that difference and the
-- desk can type a final rate itself; the console never quietly corrects it.
--
-- What is stored: the toggle on the shipment, and on every line its fobRate
-- (the rate before the freight), whether it was chosen, and the freight inside
-- each box — so an invoice can be read, undone and reported on afterwards
-- (spec 5.8). The export invoice's rupee rate follows the adjusted rate,
-- because db/031's block runs after this one (spec 5.9).

-- A flag sent by the browser, read without ever raising a cast error.
create or replace function public._flag(p_value text)
returns boolean language sql immutable set search_path = public
as $$ select lower(coalesce(p_value, '')) in ('true', 't', 'yes', 'y', '1') $$;

do $$
begin
  execute 'revoke all on function public._flag(text) from anon, public, authenticated';
  execute 'grant execute on function public._flag(text) to service_role';
end $$;

alter table public.shipments
  add column if not exists freight_in_rate boolean not null default false;

comment on column public.shipments.freight_in_rate is
  'db/033: the freight was added into the product rates instead of being charged beside them. Each line then carries fobRate, freightApplied and freightPerBox.';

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
      other_reason = coalesce(p ->> 'otherReason', ''), freight_in_rate = v_fir,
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
    other_reason, freight_in_rate, shipping_bill_no, shipping_bill_date, pre_carriage, port_of_receipt, exporter_ref,
    tax_invoice, commercial_invoice, packing_list, company_snapshot, items, created_by)
  values (v_no, v_no, v_no, coalesce(v_date, public.ist_today()), v_pi.id, v_pi.doc_no, v_pi.doc_date,
    v_pi.buyer_name, v_pi.buyer_address, v_pi.order_no, v_pi.order_date, v_exch,
    coalesce(p ->> 'containerNo', ''), coalesce(p ->> 'vehicleNo', ''), coalesce(p ->> 'customSeal', ''),
    coalesce(p ->> 'lineSeal', ''), coalesce(nullif(p ->> 'portOfLoading', ''), v_pi.port_of_loading),
    coalesce(nullif(p ->> 'incoterm', ''), v_pi.shipment_term), v_gst_pct, v_round, v_freight, v_other,
    coalesce(p ->> 'otherReason', ''), v_fir,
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
  execute 'revoke all on function public.save_shipment(jsonb) from anon, public';
  execute 'grant execute on function public.save_shipment(jsonb) to authenticated, service_role';
end $$;

-- ------------------------------------------------------------------ gates
do $$
declare
  bad  text;
  ship text := pg_get_functiondef('public.save_shipment(jsonb)'::regprocedure);
begin
  -- 1. The column exists and is never null.
  if not exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'shipments'
      and column_name = 'freight_in_rate' and is_nullable = 'NO' and data_type = 'boolean')
  then raise exception 'db/033: shipments.freight_in_rate is missing'; end if;

  -- 2. The rule itself: the same percentage on every chosen rate, to 2
  --    decimals, over at most three products, with a typed rate winning.
  if ship not like '%v_pct := v_freight / v_chosen;%' then
    raise exception 'db/033: the freight percentage is not worked out';
  end if;
  if ship not like '%round(g.f * (1 + v_pct), 2)%' then
    raise exception 'db/033: a chosen rate does not rise by the freight percentage';
  end if;
  if ship not like '%at most three products%' then
    raise exception 'db/033: more than three products could carry the freight';
  end if;
  if ship not like '%rateTyped%' then
    raise exception 'db/033: a rate typed by hand is ignored';
  end if;
  -- 3. and it is never charged twice
  if ship not like '%v_doc_total := round(v_base + (case when v_fir then 0 else v_freight end) + v_other, 2);%' then
    raise exception 'db/033: the freight is charged again beside the rates it is inside';
  end if;
  if ship not like '%v_inr_total := round(v_inr_base + ((case when v_fir then 0 else v_freight end) + v_other) * v_exch, 2);%' then
    raise exception 'db/033: the export invoice charges the freight twice';
  end if;
  -- 4. the toggle is stored on invoicing and on an edit, and the toggle off
  --    puts the proforma's rates back
  if ship not like '%other_reason = coalesce(p ->> ''otherReason'', ''''), freight_in_rate = v_fir,%' then
    raise exception 'db/033: an edit does not store the toggle';
  end if;
  if ship not like '%other_reason, freight_in_rate, shipping_bill_no,%' then
    raise exception 'db/033: invoicing does not store the toggle';
  end if;
  if ship not like '%(e - ''fobRate'' - ''freightApplied'' - ''freightPerBox'' - ''rateTyped'')%' then
    raise exception 'db/033: switching the freight off would leave it inside the rates';
  end if;

  -- 5. everything db/030-032 settled still stands
  if ship not like '%''panNo'', c.pan_no, ''cin'', c.cin, ''fssai'', c.fssai, ''udyam'', c.udyam,%' then
    raise exception 'db/033: save_shipment lost db/032';
  end if;
  if ship not like '%''inrRate'', r, ''inrAmount'', round(public._num(e ->> ''boxQty'') * r, 2)%' then
    raise exception 'db/033: save_shipment lost db/031';
  end if;
  if ship not like '%An invoice number can use letters, digits%' then
    raise exception 'db/033: save_shipment lost db/030';
  end if;
  if ship not like '%has_access(''shipments'')%' then raise exception 'db/033: save_shipment lost its access check'; end if;

  -- 6. Writing is still RPC-only, and nothing is callable signed out.
  if has_table_privilege('authenticated', 'public.shipments', 'update') then
    raise exception 'db/033: shipments is writable directly';
  end if;
  with fns as materialized (
    select p.oid, p.prosecdef from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.prokind = 'f'
  )
  select string_agg(f.oid::regprocedure::text, ', ') into bad from fns f
  where has_function_privilege('anon', f.oid, 'execute')
     or (f.prosecdef and has_function_privilege('authenticated', f.oid, 'execute')
         and pg_get_functiondef(f.oid) !~ '(has_access\(|is_admin\(|auth\.uid\(\))');
  if bad is not null then raise exception 'db/033: function open or unguarded: %', bad; end if;
end $$;

insert into public.app_schema_migrations (id, name)
values (33, 'freight_into_rate') on conflict (id) do nothing;

select 'db/033 ✓ freight goes into the rate, pro rata by value, over at most three products' as status;
