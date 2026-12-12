-- 037 — Other charges on a proforma
--
-- The desk types what the goods are not: transportation, lab report,
-- documentation. Each is a name and an amount, kept on the proforma itself
-- (decisions/067) and added after the goods — and, on a private-label
-- proforma, after the tax: a charge is not taxed here.
--
-- total_value and taxable_value stay what the goods come to, because the
-- invoice raised later works from the lines; only grand_total grows.
--
-- Nothing is dropped and no row is touched: a proforma raised before today
-- carries an empty list and the same grand total it has always had.

alter table public.proformas
  add column if not exists charges jsonb not null default '[]'::jsonb,
  add column if not exists charges_total numeric(14,2) not null default 0;

create or replace function public.save_proforma(p jsonb)
returns jsonb
language plpgsql security definer set search_path = public
as $$
declare
  v_type    text  := coalesce(p ->> 'type', '');
  v_items   jsonb := coalesce(p -> 'items', '[]'::jsonb);
  v_buyer   text  := btrim(coalesce(p ->> 'buyerName', ''));
  v_party   uuid  := public._uuid(p ->> 'partyId');
  v_no      text  := btrim(coalesce(p ->> 'docNo', ''));
  v_id      uuid  := public._uuid(p ->> 'id');
  v_date    date  := public._date(p ->> 'docDate', 'Proforma date');
  v_old     public.proformas;
  v_other   text;
  v_intl    boolean;
  v_boxes   numeric;
  v_total   numeric;
  v_taxable numeric;
  v_charges jsonb;
  v_extra   numeric;
  v_rate    numeric;
  v_tax     numeric;
  v_opts    text[];
  v_row     public.proformas;
begin
  if not public.has_access('proforma') then perform public._fail(403, 'You do not have access to proforma.'); end if;
  if v_type not in ('international', 'domestic') then perform public._fail(400, 'Proforma type must be international or domestic.'); end if;
  if v_buyer = '' then perform public._fail(400, 'A proforma needs a buyer.'); end if;
  -- Editing: only an open proforma, and only from the version that was opened.
  if v_id is not null then
    select * into v_old from public.proformas where id = v_id and deleted_at is null for update;
    if not found then perform public._fail(404, 'That proforma no longer exists.'); end if;
    if v_old.shipment_id is not null then
      perform public._fail(409, v_old.doc_no || ' has already been invoiced, so it can no longer be edited.');
    end if;
    if v_old.type <> v_type then
      perform public._fail(400, 'A proforma cannot change between international and private label.');
    end if;
    if nullif(p ->> 'expectedUpdatedAt', '') is not null
       and v_old.updated_at <> (p ->> 'expectedUpdatedAt')::timestamptz then
      perform public._fail(409, 'Someone else changed this proforma since you opened it. Reload to see their version.');
    end if;
    -- A shipment draft was filled in from the lines as they were.
    select saved_by into v_other from public.drafts
    where kind = 'shipment' and ref_id = v_id and deleted_at is null;
    if found then
      perform public._fail(409, 'A shipment draft exists for this proforma (saved by ' || v_other || '). Discard that draft before editing the proforma.');
    end if;
  end if;
  -- The date can be typed (db/027). Left empty: today on a new proforma, unchanged on an edit.
  if v_date is not null and (v_date < date '2000-01-01' or v_date > date '2100-12-31') then
    perform public._fail(400, 'Check the proforma date — the year looks wrong.');
  end if;
  -- The number is typed by hand, so this function is what keeps it sound.
  if v_no = '' then
    perform public._fail(400, 'Enter the proforma number. If you cannot see a box for it, reload the page.');
  end if;
  if length(v_no) > 40 or v_no !~ '^[A-Za-z0-9][A-Za-z0-9 ./_-]*$' then
    perform public._fail(400, 'A proforma number can use letters, digits, spaces and . / _ - only, up to 40 characters.');
  end if;
  -- A deleted proforma no longer holds its number (db/022).
  if exists (select 1 from public.proformas where upper(btrim(doc_no)) = upper(v_no) and id is distinct from v_id and deleted_at is null) then
    perform public._fail(409, 'Proforma number ' || v_no || ' is already in use. Type a different number.');
  end if;
  perform public._check_lines(v_items, 'name');
  if v_party is not null and not exists (select 1 from public.parties where id = v_party) then v_party := null; end if;
  v_intl := v_type = 'international';

  select coalesce(sum(public._num(e ->> 'boxQty', 'Box quantity')), 0),
         round(coalesce(sum(public._num(e ->> 'boxQty') * public._num(e ->> 'rate', 'Rate')), 0), 2),
         round(coalesce(sum(public._num(e ->> 'boxQty') * public._num(e ->> 'mrp', 'MRP')), 0), 2)
    into v_boxes, v_total, v_taxable
  from jsonb_array_elements(v_items) e;
  if v_boxes <= 0 then perform public._fail(400, 'Enter a box quantity on at least one line.'); end if;

  -- Other charges typed on the proforma (db/037): transport, lab report,
  -- documentation — a name and an amount, each on its own row. A row with
  -- neither is dropped; a row with an amount and no name is refused, so a
  -- figure can never reach a buyer without saying what it is for.
  select coalesce(jsonb_agg(jsonb_build_object(
           'label',  btrim(coalesce(e ->> 'label', '')),
           'amount', round(public._num(e ->> 'amount', 'Charge amount'), 2))), '[]'::jsonb)
    into v_charges
  from jsonb_array_elements(
    case when jsonb_typeof(p -> 'charges') = 'array' then p -> 'charges' else '[]'::jsonb end) e
  where btrim(coalesce(e ->> 'label', '')) <> '' or public._num(e ->> 'amount', 'Charge amount') <> 0;

  if jsonb_array_length(v_charges) > 12 then
    perform public._fail(400, 'A proforma can carry up to 12 other charges.');
  end if;
  if exists (select 1 from jsonb_array_elements(v_charges) e where btrim(e ->> 'label') = '') then
    perform public._fail(400, 'Name every charge you have put an amount against.');
  end if;
  if exists (select 1 from jsonb_array_elements(v_charges) e where length(e ->> 'label') > 60) then
    perform public._fail(400, 'A charge name can be up to 60 characters.');
  end if;
  select round(coalesce(sum((e ->> 'amount')::numeric), 0), 2) into v_extra
  from jsonb_array_elements(v_charges) e;

  v_rate := case when v_intl then 0 else public._num(p ->> 'taxRate', 'Tax rate') end;
  v_tax  := case when v_intl then 0 else round(v_taxable * v_rate / 100, 2) end;

  select coalesce(array_agg(distinct btrim(x)), '{}') into v_opts
  from jsonb_array_elements_text(
    case when jsonb_typeof(p -> 'consigneeOptions') = 'array' then p -> 'consigneeOptions' else '[]'::jsonb end) x
  where btrim(x) <> '';

  if v_id is not null then
    -- Who raised it is not changed by an edit; the date changes only when one is sent.
    update public.proformas set
      doc_date = coalesce(v_date, doc_date),
      doc_no = v_no, party_id = v_party, quotation_ref = coalesce(p ->> 'quotationRef', ''),
      buyer_name = v_buyer, buyer_address = coalesce(p ->> 'buyerAddress', ''),
      consignee_name = coalesce(p ->> 'consigneeName', ''), consignee_address = coalesce(p ->> 'consigneeAddress', ''),
      consignee_options = v_opts,
      port_of_loading = coalesce(p ->> 'portOfLoading', ''), destination_port = coalesce(p ->> 'destinationPort', ''),
      shipment_term = coalesce(p ->> 'shipmentTerm', ''), payment_term = coalesce(p ->> 'paymentTerm', ''),
      conditions = coalesce(p ->> 'conditions', ''),
      currency = coalesce(nullif(p ->> 'currency', ''), case when v_intl then 'USD' else 'INR' end),
      order_no = coalesce(p ->> 'buyerOrderNo', ''), order_date = public._date(p ->> 'buyerOrderDate', 'Order date'),
      additional_details = coalesce(p ->> 'additionalDetails', ''),
      total_boxes = v_boxes::int, total_value = v_total, taxable_value = v_taxable,
      tax_rate = v_rate, tax_amount = v_tax,
      charges = v_charges, charges_total = v_extra,
      grand_total = case when v_intl then v_total else v_taxable + v_tax end + v_extra,
      items = v_items, updated_at = now()
    where id = v_id
    returning * into v_row;
    perform public._audit('Proforma edited', 'proforma', v_row.id::text,
      v_row.doc_no || ' — ' || v_buyer, to_jsonb(v_old), to_jsonb(v_row));
    return jsonb_build_object('id', v_row.id, 'doc_no', v_row.doc_no);
  end if;

  insert into public.proformas (doc_no, doc_date, type, party_id, quotation_ref, buyer_name, buyer_address,
    consignee_name, consignee_address, consignee_options, port_of_loading, destination_port,
    shipment_term, payment_term, conditions, currency, order_no, order_date, additional_details,
    total_boxes, total_value, taxable_value, tax_rate, tax_amount, charges, charges_total, grand_total, items, created_by)
  values (
    v_no,
    coalesce(v_date, public.ist_today()), v_type, v_party, coalesce(p ->> 'quotationRef', ''), v_buyer,
    coalesce(p ->> 'buyerAddress', ''), coalesce(p ->> 'consigneeName', ''), coalesce(p ->> 'consigneeAddress', ''),
    v_opts, coalesce(p ->> 'portOfLoading', ''), coalesce(p ->> 'destinationPort', ''),
    coalesce(p ->> 'shipmentTerm', ''), coalesce(p ->> 'paymentTerm', ''), coalesce(p ->> 'conditions', ''),
    coalesce(nullif(p ->> 'currency', ''), case when v_intl then 'USD' else 'INR' end),
    coalesce(p ->> 'buyerOrderNo', ''), public._date(p ->> 'buyerOrderDate', 'Order date'),
    coalesce(p ->> 'additionalDetails', ''),
    v_boxes::int, v_total, v_taxable, v_rate, v_tax, v_charges, v_extra,
    case when v_intl then v_total else v_taxable + v_tax end + v_extra, v_items, auth.uid())
  returning * into v_row;

  perform public._audit('Proforma created', 'proforma', v_row.id::text,
    v_row.doc_no || ' — ' || v_buyer, null, to_jsonb(v_row));
  return jsonb_build_object('id', v_row.id, 'doc_no', v_row.doc_no);
end;
$$;
grant execute on function public.save_proforma(jsonb) to authenticated;
revoke execute on function public.save_proforma(jsonb) from anon;

-- A gate: the column is there, and the function reads the charges.
do $gate$
declare src text := pg_get_functiondef('public.save_proforma(jsonb)'::regprocedure);
begin
  if not exists (select 1 from information_schema.columns
                 where table_schema = 'public' and table_name = 'proformas' and column_name = 'charges') then
    raise exception 'proformas.charges is missing';
  end if;
  if position('p -> ''charges''' in src) = 0 then raise exception 'save_proforma does not read the charges'; end if;
  if position('+ v_extra' in src) = 0 then raise exception 'save_proforma does not add them to the grand total'; end if;
end $gate$;

insert into public.app_schema_migrations (id, name) values (37, 'proforma_other_charges')
on conflict (id) do nothing;
