-- db/042 — the lines a shape adds are filled in per shipment.
--
-- db/041 let a shape add lines of the desk's own. It assumed each line says
-- the same thing every time. The owner, on using it:
--
--   "date, credit documentery number, vehicle number chnage with every
--    shipment. and didnot showing this option to fill manual entry while
--    making invoice."
--
-- Quite right, and it is the ordinary case: a documentary credit number
-- belongs to one shipment, not to a buyer. The shape should say WHAT IS
-- ASKED; the invoice should say WHAT IT IS.
--
-- So a line in a shape is now one of two things:
--
--   * it has a heading and nothing else -> a box appears on every invoice
--     drawn in that shape, and what is typed there prints on that invoice;
--     left blank, the document prints a rule to fill in by hand, as before;
--   * it has words typed into it -> those words print, the same every time
--     (a bank's name, a standing declaration). No box, nothing to do.
--
-- shipments.doc_fills holds the answers, keyed by the heading they were
-- asked under, so changing a shape's wording later cannot put an answer
-- against the wrong question — it simply stops being used.
--
-- Nothing already on file changes: the column defaults to '{}', which reads
-- as "nothing typed", and a line with nothing typed prints exactly the rule
-- db/040 printed.

alter table public.shipments add column if not exists doc_fills jsonb not null default '{}'::jsonb;

comment on column public.shipments.doc_fills is 'db/042: what was typed into the shape''s lines for this shipment, by heading.';

-- A flat object of heading -> answer. Anything else is dropped rather than
-- refused, the way a shape itself is (db/040).
create or replace function public._doc_fills(f jsonb)
returns jsonb
language plpgsql
as $$
declare
  v_out jsonb;
begin
  if f is null or jsonb_typeof(f) is distinct from 'object' then return '{}'::jsonb; end if;

  select coalesce(jsonb_object_agg(left(btrim(e.key), 60), left(btrim(e.value), 60)), '{}'::jsonb)
  into v_out
  from jsonb_each_text(f) e
  where btrim(e.key) <> '' and btrim(e.value) <> '';

  if (select count(*) from jsonb_object_keys(v_out)) > 10 then
    perform public._fail(400, 'A document shape carries at most ten lines.');
  end if;
  return v_out;
end;
$$;

comment on function public._doc_fills(jsonb) is 'db/042: cleans the answers typed into a shape''s lines on one invoice.';

-- save_shipment as db/041 left it, keeping this shipment's own answers.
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
      -- db/042: what was typed into the shape's lines for THIS shipment. A
      -- save that does not carry the key leaves what is there alone.
      doc_fills = case when p ? 'docFills' then public._doc_fills(p -> 'docFills') else doc_fills end,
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
    other_reason, freight_in_rate, payment_term, doc_format_id, doc_format, doc_format_name, doc_fills, shipping_bill_no, shipping_bill_date, pre_carriage, port_of_receipt, exporter_ref,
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
    -- db/042: the credit number, the date, the truck — this shipment's own.
    public._doc_fills(p -> 'docFills'),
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
  ship_src text;
begin
  if not exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'shipments'
      and column_name = 'doc_fills' and is_nullable = 'NO'
  ) then
    raise exception 'db/042: shipments.doc_fills is missing or nullable';
  end if;

  select prosrc into ship_src from pg_proc p join pg_namespace n on n.oid = p.pronamespace
  where n.nspname = 'public' and p.proname = 'save_shipment';
  if ship_src !~ 'doc_fills = case when p \? ''docFills''' then
    raise exception 'db/042: save_shipment does not keep the answers';
  end if;
end;
$$;

insert into public.app_schema_migrations (id, name)
values (42, 'document_line_fills') on conflict (id) do nothing;
