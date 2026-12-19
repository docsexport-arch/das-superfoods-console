-- 050 — one invoice, more than one proforma, more than one container
--
-- A buyer orders twice, we raise two proformas, and at shipment time the buyer
-- asks for a single invoice covering both. The console could not do it: a
-- shipment was tied to exactly one proforma, and carried exactly one container
-- number, one vehicle, one customs seal and one line seal.
--
-- Three things stop being single:
--   * which proformas the invoice is against  -> shipments.proformas
--   * which containers the goods travel in    -> shipments.containers
--   * which container a line is packed in     -> items[].containerNo
--
-- Nothing is dropped. proforma_id / proforma_no / proforma_date keep the FIRST
-- proforma and container_no / vehicle_no / customs_seal / line_seal keep the
-- FIRST container, so every invoice already raised reads exactly as it did,
-- every export keeps its columns, and — because one database serves both the
-- live console and the working one — a browser running the older code still
-- saves correctly: it sends piId and the four single boxes, and this function
-- reads them as a list of one.
--
-- An invoice may only gather proformas of the same buyer, the same currency
-- and the same kind. Everything the invoice copies down — the buyer, the
-- terms, the contacts, the document shape — comes from the first of them.

alter table public.shipments
  add column if not exists proformas  jsonb not null default '[]'::jsonb,
  add column if not exists containers jsonb not null default '[]'::jsonb;

-- Every shipment already raised becomes a list of one, so no screen and no
-- document has to ask "is this the old shape or the new one".
update public.shipments
   set proformas = jsonb_build_array(jsonb_build_object(
         'id', proforma_id, 'no', coalesce(proforma_no, ''), 'date', proforma_date))
 where jsonb_array_length(proformas) = 0 and proforma_id is not null;

update public.shipments
   set containers = jsonb_build_array(jsonb_build_object(
         'no', coalesce(container_no, ''), 'lineSeal', coalesce(line_seal, ''),
         'customsSeal', coalesce(customs_seal, ''), 'vehicleNo', coalesce(vehicle_no, '')))
 where jsonb_array_length(containers) = 0
   and coalesce(container_no, '') || coalesce(line_seal, '')
     || coalesce(customs_seal, '') || coalesce(vehicle_no, '') <> '';

do $outer$
declare
  src text := pg_get_functiondef('public.save_shipment(jsonb)'::regprocedure);
  a text; b text;
begin
  -- The lists, and the first of each.
  a := $a$  v_pack     jsonb;
begin$a$;
  b := $a$  v_pack     jsonb;
  -- db/050: every proforma this one invoice is against, every container it
  -- travels in, and the first of each — which the single columns keep.
  v_pis      jsonb   := '[]'::jsonb;
  v_pi_ids   uuid[];
  v_cons     jsonb   := '[]'::jsonb;
  v_first_c  jsonb;
  v_txt      text;
begin$a$;
  if position(a in src) = 0 then raise exception '050: the declares are not where expected'; end if;
  src := replace(src, a, b);

  -- Editing an invoice does not re-gather what it covers.
  a := $a$      perform public._fail(409, 'The proforma this shipment was raised against is missing, so it cannot be recalculated.');
    end if;
  else$a$;
  b := $a$      perform public._fail(409, 'The proforma this shipment was raised against is missing, so it cannot be recalculated.');
    end if;
    v_pis := case when jsonb_array_length(coalesce(v_old.proformas, '[]'::jsonb)) > 0
                  then v_old.proformas
                  else jsonb_build_array(jsonb_build_object(
                         'id', v_pi.id, 'no', v_pi.doc_no, 'date', v_pi.doc_date)) end;
  else$a$;
  if position(a in src) = 0 then raise exception '050: the edit branch is not where expected'; end if;
  src := replace(src, a, b);

  -- Raising one: a list of proformas, the containers, and the line check.
  a := $a$    -- The row lock is what stops two people invoicing the same proforma at once.
    select * into v_pi from public.proformas
    where id = public._uuid(p ->> 'piId') and deleted_at is null for update;
    if not found then perform public._fail(404, 'That proforma no longer exists.'); end if;
    if v_pi.shipment_id is not null then
      perform public._fail(409, v_pi.doc_no || ' has already been invoiced. Reload to see it.');
    end if;
  end if;

  perform public._check_lines(v_items, 'name');
  v_intl := v_pi.type = 'international';$a$;
  b := $a$    -- db/050: an invoice may be raised against more than one proforma. The
    -- list is the authority; a browser that sends only piId is read as a list
    -- of one, so the older console keeps working against this same database.
    select coalesce(array_agg(public._uuid(x)), array[]::uuid[])
      into v_pi_ids
    from jsonb_array_elements_text(
           case when jsonb_typeof(p -> 'piIds') = 'array' and jsonb_array_length(p -> 'piIds') > 0
                then p -> 'piIds'
                else jsonb_build_array(coalesce(p ->> 'piId', '')) end) x
    where public._uuid(x) is not null;

    if coalesce(array_length(v_pi_ids, 1), 0) = 0 then
      perform public._fail(400, 'Pick at least one proforma to invoice.');
    end if;
    if array_length(v_pi_ids, 1) <> (select count(distinct u) from unnest(v_pi_ids) u) then
      perform public._fail(400, 'The same proforma is listed twice.');
    end if;

    -- Locked in id order, so two desks invoicing overlapping sets queue behind
    -- one another instead of deadlocking.
    perform 1 from public.proformas
     where id = any(v_pi_ids) and deleted_at is null order by id for update;

    if (select count(*) from public.proformas where id = any(v_pi_ids) and deleted_at is null)
       <> array_length(v_pi_ids, 1) then
      perform public._fail(404, 'One of those proformas no longer exists.');
    end if;

    select string_agg(doc_no, ', ' order by doc_no) into v_txt
      from public.proformas where id = any(v_pi_ids) and shipment_id is not null;
    if v_txt is not null then
      perform public._fail(409, v_txt || ' has already been invoiced. Reload to see it.');
    end if;

    -- One invoice is one buyer, one currency, one kind of document. Gathering
    -- across them would make a total that means nothing.
    if (select count(distinct party_id) from public.proformas where id = any(v_pi_ids)) > 1 then
      perform public._fail(400, 'One invoice can only cover proformas of the same buyer.');
    end if;
    if (select count(distinct currency) from public.proformas where id = any(v_pi_ids)) > 1 then
      perform public._fail(400, 'One invoice can only cover proformas in the same currency.');
    end if;
    if (select count(distinct type) from public.proformas where id = any(v_pi_ids)) > 1 then
      perform public._fail(400, 'One invoice cannot cover an export proforma and a private-label one together.');
    end if;

    -- The first one named is the one the invoice copies the buyer, the terms
    -- and the document shape from.
    select * into v_pi from public.proformas where id = v_pi_ids[1];

    select coalesce(jsonb_agg(jsonb_build_object('id', pr.id, 'no', pr.doc_no, 'date', pr.doc_date)
             order by array_position(v_pi_ids, pr.id)), '[]'::jsonb)
      into v_pis
    from public.proformas pr where pr.id = any(v_pi_ids);
  end if;

  -- What the documents call this invoice's proformas, in the order they were
  -- picked: "SFPI2627EXP056 + SFPI2627EXP057".
  select string_agg(e ->> 'no', ' + ') into v_txt
    from jsonb_array_elements(v_pis) e where coalesce(e ->> 'no', '') <> '';
  v_txt := coalesce(v_txt, v_pi.doc_no);

  -- db/050: the containers this shipment fills. A browser that sends the four
  -- single boxes and no list is read as one container.
  select coalesce(jsonb_agg(jsonb_build_object(
           'no', btrim(coalesce(c ->> 'no', '')),
           'lineSeal', btrim(coalesce(c ->> 'lineSeal', '')),
           'customsSeal', btrim(coalesce(c ->> 'customsSeal', '')),
           'vehicleNo', btrim(coalesce(c ->> 'vehicleNo', ''))) order by ord), '[]'::jsonb)
    into v_cons
  from jsonb_array_elements(
         case when jsonb_typeof(p -> 'containers') = 'array' then p -> 'containers' else '[]'::jsonb end)
       with ordinality as t(c, ord)
  where btrim(coalesce(c ->> 'no', '')) <> '' or btrim(coalesce(c ->> 'lineSeal', '')) <> ''
     or btrim(coalesce(c ->> 'customsSeal', '')) <> '' or btrim(coalesce(c ->> 'vehicleNo', '')) <> '';

  if jsonb_array_length(v_cons) = 0
     and btrim(coalesce(p ->> 'containerNo', '') || coalesce(p ->> 'vehicleNo', '')
            || coalesce(p ->> 'customSeal', '') || coalesce(p ->> 'lineSeal', '')) <> '' then
    v_cons := jsonb_build_array(jsonb_build_object(
      'no', btrim(coalesce(p ->> 'containerNo', '')), 'lineSeal', btrim(coalesce(p ->> 'lineSeal', '')),
      'customsSeal', btrim(coalesce(p ->> 'customSeal', '')), 'vehicleNo', btrim(coalesce(p ->> 'vehicleNo', ''))));
  end if;

  if (select count(*) from jsonb_array_elements(v_cons) c where coalesce(c ->> 'no', '') <> '')
     <> (select count(distinct c ->> 'no') from jsonb_array_elements(v_cons) c
          where coalesce(c ->> 'no', '') <> '') then
    perform public._fail(400, 'Two containers on this shipment have the same number.');
  end if;

  v_first_c := coalesce(v_cons -> 0, '{}'::jsonb);

  perform public._check_lines(v_items, 'name');

  -- A line is packed in one of this shipment's containers, or in none named.
  -- A line pointing at a container that is not here would print a packing list
  -- that does not add up.
  if exists (select 1 from jsonb_array_elements(v_items) e
              where btrim(coalesce(e ->> 'containerNo', '')) <> ''
                and not exists (select 1 from jsonb_array_elements(v_cons) c
                                 where c ->> 'no' = btrim(e ->> 'containerNo'))) then
    perform public._fail(400, 'A product line is packed in a container that is not on this shipment.');
  end if;

  v_intl := v_pi.type = 'international';$a$;
  if position(a in src) = 0 then raise exception '050: the new-invoice branch is not where expected'; end if;
  src := replace(src, a, b);

  -- The list is what the documents read; the four single columns keep the
  -- first container, so nothing written before this breaks.
  a := $a$      container_no = coalesce(p ->> 'containerNo', ''), vehicle_no = coalesce(p ->> 'vehicleNo', ''),
      customs_seal = coalesce(p ->> 'customSeal', ''), line_seal = coalesce(p ->> 'lineSeal', ''),$a$;
  b := $a$      containers = v_cons,
      container_no = coalesce(v_first_c ->> 'no', ''), vehicle_no = coalesce(v_first_c ->> 'vehicleNo', ''),
      customs_seal = coalesce(v_first_c ->> 'customsSeal', ''), line_seal = coalesce(v_first_c ->> 'lineSeal', ''),$a$;
  if position(a in src) = 0 then raise exception '050: the edited container columns are not where expected'; end if;
  src := replace(src, a, b);

  -- The audit line names every proforma, on an edit and on a new invoice alike.
  a := $a$' against ' || v_pi.doc_no || ' — '$a$;
  if position(a in src) = 0 then raise exception '050: the audit wording is not where expected'; end if;
  src := replace(src, a, $a$' against ' || v_txt || ' — '$a$);

  a := $a$    proforma_date, buyer_name, buyer_address,$a$;
  if position(a in src) = 0 then raise exception '050: the insert column list is not where expected'; end if;
  src := replace(src, a, $a$    proforma_date, proformas, buyer_name, buyer_address,$a$);

  a := $a$    order_no, order_date, exchange_rate, container_no, vehicle_no,$a$;
  if position(a in src) = 0 then raise exception '050: the insert container columns are not where expected'; end if;
  src := replace(src, a, $a$    order_no, order_date, exchange_rate, containers, container_no, vehicle_no,$a$);

  a := $a$v_pi.doc_date,
    v_pi.buyer_name, v_pi.buyer_address,$a$;
  b := $a$v_pi.doc_date,
    -- db/050: every proforma this invoice is against. The three columns above
    -- keep the first of them, so an older screen still reads one.
    v_pis,
    v_pi.buyer_name, v_pi.buyer_address,$a$;
  if position(a in src) = 0 then raise exception '050: the inserted buyer values are not where expected'; end if;
  src := replace(src, a, b);

  a := $a$    coalesce(p ->> 'containerNo', ''), coalesce(p ->> 'vehicleNo', ''), coalesce(p ->> 'customSeal', ''),
    coalesce(p ->> 'lineSeal', ''), coalesce(nullif(p ->> 'portOfLoading', ''), v_pi.port_of_loading),$a$;
  b := $a$    v_cons,
    coalesce(v_first_c ->> 'no', ''), coalesce(v_first_c ->> 'vehicleNo', ''), coalesce(v_first_c ->> 'customsSeal', ''),
    coalesce(v_first_c ->> 'lineSeal', ''), coalesce(nullif(p ->> 'portOfLoading', ''), v_pi.port_of_loading),$a$;
  if position(a in src) = 0 then raise exception '050: the inserted container values are not where expected'; end if;
  src := replace(src, a, b);

  -- Every proforma this invoice covers is closed by it, not just the first.
  a := $a$update public.proformas set shipment_id = v_row.id, updated_at = now() where id = v_pi.id;$a$;
  if position(a in src) = 0 then raise exception '050: the proforma close is not where expected'; end if;
  src := replace(src, a,
    $a$update public.proformas set shipment_id = v_row.id, updated_at = now() where id = any(v_pi_ids);$a$);

  execute src;
end
$outer$;

-- Proof: both columns exist, every shipment already raised reads as a list,
-- the function closes every proforma it covers, and the single columns are
-- still written from the first container.
do $proof$
declare
  src text := pg_get_functiondef('public.save_shipment(jsonb)'::regprocedure);
  n int;
begin
  select count(*) into n from information_schema.columns
   where table_schema = 'public' and table_name = 'shipments'
     and column_name in ('proformas', 'containers');
  if n <> 2 then raise exception 'the two lists are not both there (found %)', n; end if;

  select count(*) into n from public.shipments
   where proforma_id is not null and jsonb_array_length(proformas) = 0;
  if n <> 0 then raise exception '% shipments were left without their proforma list', n; end if;

  if position('where id = any(v_pi_ids);' in src) = 0 then
    raise exception 'the function does not close every proforma it covers';
  end if;
  if position($q$container_no = coalesce(v_first_c ->> 'no', '')$q$ in src) = 0 then
    raise exception 'the single container columns are no longer written from the first container';
  end if;
  if position($q$' against ' || v_pi.doc_no$q$ in src) <> 0 then
    raise exception 'the audit line still names only the first proforma';
  end if;
end
$proof$;

insert into public.app_schema_migrations (id, name) values (50, '050_one_invoice_many_proformas')
on conflict (id) do nothing;
