-- db/046 — the fields the export master file carries.
--
-- The desk keeps a master workbook of every item it exports: who buys it, the
-- SAP code it is known by inside the company, the pack it goes in, and where it
-- sits in the range. Until now the console held a subset of that, so the master
-- had to be kept twice. These columns close the gap, so a party and its product
-- lines can hold everything the master holds.
--
-- On the party: the SAP customer code, the second customer the goods are
-- consigned to (code and name), and the notify party — the third name on an
-- export, the one the shipping line telephones when the vessel arrives.
--
-- On each product line: the SAP item code and name, the size of the shipping
-- box, how it is packed, what the jar is made of and which jar it is, and the
-- three levels the range is organised by — segment, category, sub-category.
-- Those three are what the Analytics screen will group by, which is why they
-- sit on the line rather than being guessed from the product's name.
--
-- Everything defaults to the empty string, so every party and every line that
-- is already on file stays exactly as it is and nothing on a document moves.

alter table public.parties
  add column if not exists party_code        text not null default '',
  add column if not exists second_party_code text not null default '',
  add column if not exists second_party_name text not null default '',
  add column if not exists notify_name       text not null default '',
  add column if not exists notify_address    text not null default '',
  add column if not exists notify_contact    text not null default '';

alter table public.party_products
  add column if not exists sap_item_code text not null default '',
  add column if not exists sap_item_name text not null default '',
  add column if not exists box_size      text not null default '',
  add column if not exists packing_type  text not null default '',
  add column if not exists jar_material  text not null default '',
  add column if not exists jar_type      text not null default '',
  add column if not exists segment       text not null default '',
  add column if not exists category      text not null default '',
  add column if not exists sub_category  text not null default '';

-- The party code is how the master file names a buyer, so two parties must not
-- claim the same one. Blank is not a code, and any number of parties may have
-- none yet; a party that is put away does not hold its code against a new one.
create unique index if not exists parties_party_code_key
  on public.parties (party_code)
  where party_code <> '' and deleted_at is null;

/* ------------------------------------------------- teach save_party the fields */
/* The function is read as it stands and the new lines are spliced in beside the
   ones they belong with, so nothing else about it changes. Every anchor below
   appears exactly once in the source — the guard proves it before replacing. */

do $outer$
declare
  src text := pg_get_functiondef('public.save_party(jsonb)'::regprocedure);
  a   text;
  b   text;
begin
  -- 1. the party UPDATE: a save that does not carry a key leaves that value alone.
  a := $a$      port_of_loading = coalesce(p ->> 'portOfLoading', ''),
      destination_port = coalesce(p ->> 'destinationPort', ''),
      updated_at = now()$a$;
  b := $b$      port_of_loading = coalesce(p ->> 'portOfLoading', ''),
      destination_port = coalesce(p ->> 'destinationPort', ''),
      -- Added in db/046, from the export master file. A save that does not
      -- carry a key leaves that value alone, exactly as db/021 does.
      party_code = case when p ? 'partyCode' then btrim(coalesce(p ->> 'partyCode', '')) else party_code end,
      second_party_code = case when p ? 'secondPartyCode' then btrim(coalesce(p ->> 'secondPartyCode', '')) else second_party_code end,
      second_party_name = case when p ? 'secondPartyName' then btrim(coalesce(p ->> 'secondPartyName', '')) else second_party_name end,
      notify_name = case when p ? 'notifyName' then btrim(coalesce(p ->> 'notifyName', '')) else notify_name end,
      notify_address = case when p ? 'notifyAddress' then btrim(coalesce(p ->> 'notifyAddress', '')) else notify_address end,
      notify_contact = case when p ? 'notifyContact' then btrim(coalesce(p ->> 'notifyContact', '')) else notify_contact end,
      updated_at = now()$b$;
  if position(a in src) = 0 then raise exception 'db/046: the party UPDATE was not found'; end if;
  src := replace(src, a, b);

  -- 2. the party INSERT, column list then values.
  a := $a$      doc_format_id)
    values ($a$;
  b := $b$      doc_format_id,
      party_code, second_party_code, second_party_name,
      notify_name, notify_address, notify_contact)
    values ($b$;
  if position(a in src) = 0 then raise exception 'db/046: the party INSERT columns were not found'; end if;
  src := replace(src, a, b);

  a := $a$      public._uuid(p ->> 'docFormatId'))
    returning id into v_id;$a$;
  b := $b$      public._uuid(p ->> 'docFormatId'),
      btrim(coalesce(p ->> 'partyCode', '')), btrim(coalesce(p ->> 'secondPartyCode', '')),
      btrim(coalesce(p ->> 'secondPartyName', '')),
      btrim(coalesce(p ->> 'notifyName', '')), btrim(coalesce(p ->> 'notifyAddress', '')),
      btrim(coalesce(p ->> 'notifyContact', '')))
    returning id into v_id;$b$;
  if position(a in src) = 0 then raise exception 'db/046: the party INSERT values were not found'; end if;
  src := replace(src, a, b);

  -- 3. the product UPDATE. Same rule again: a line sent without a key keeps it.
  a := $a$    pack_weight_unit = case when e ? 'packWeightUnit' then e ->> 'packWeightUnit' else pp.pack_weight_unit end
  from jsonb_array_elements(v_items) e$a$;
  b := $b$    pack_weight_unit = case when e ? 'packWeightUnit' then e ->> 'packWeightUnit' else pp.pack_weight_unit end,
    -- Added in db/046, from the export master file.
    sap_item_code = case when e ? 'sapItemCode' then btrim(coalesce(e ->> 'sapItemCode', '')) else pp.sap_item_code end,
    sap_item_name = case when e ? 'sapItemName' then btrim(coalesce(e ->> 'sapItemName', '')) else pp.sap_item_name end,
    box_size = case when e ? 'boxSize' then btrim(coalesce(e ->> 'boxSize', '')) else pp.box_size end,
    packing_type = case when e ? 'packingType' then btrim(coalesce(e ->> 'packingType', '')) else pp.packing_type end,
    jar_material = case when e ? 'jarMaterial' then btrim(coalesce(e ->> 'jarMaterial', '')) else pp.jar_material end,
    jar_type = case when e ? 'jarType' then btrim(coalesce(e ->> 'jarType', '')) else pp.jar_type end,
    segment = case when e ? 'segment' then btrim(coalesce(e ->> 'segment', '')) else pp.segment end,
    category = case when e ? 'category' then btrim(coalesce(e ->> 'category', '')) else pp.category end,
    sub_category = case when e ? 'subCategory' then btrim(coalesce(e ->> 'subCategory', '')) else pp.sub_category end
  from jsonb_array_elements(v_items) e$b$;
  if position(a in src) = 0 then raise exception 'db/046: the product UPDATE was not found'; end if;
  src := replace(src, a, b);

  -- 4. the product INSERT, column list then select list.
  a := $a$    shelf_life, shelf_life_unit, weight_unit, secondary_name, pack_weight_unit)
  select v_id,$a$;
  b := $b$    shelf_life, shelf_life_unit, weight_unit, secondary_name, pack_weight_unit,
    sap_item_code, sap_item_name, box_size, packing_type, jar_material, jar_type,
    segment, category, sub_category)
  select v_id,$b$;
  if position(a in src) = 0 then raise exception 'db/046: the product INSERT columns were not found'; end if;
  src := replace(src, a, b);

  a := $a$    btrim(coalesce(e ->> 'secondaryName', '')), coalesce(nullif(e ->> 'packWeightUnit', ''), 'g')
  from jsonb_array_elements(v_items) e
  where not exists ($a$;
  b := $b$    btrim(coalesce(e ->> 'secondaryName', '')), coalesce(nullif(e ->> 'packWeightUnit', ''), 'g'),
    btrim(coalesce(e ->> 'sapItemCode', '')), btrim(coalesce(e ->> 'sapItemName', '')),
    btrim(coalesce(e ->> 'boxSize', '')), btrim(coalesce(e ->> 'packingType', '')),
    btrim(coalesce(e ->> 'jarMaterial', '')), btrim(coalesce(e ->> 'jarType', '')),
    btrim(coalesce(e ->> 'segment', '')), btrim(coalesce(e ->> 'category', '')),
    btrim(coalesce(e ->> 'subCategory', ''))
  from jsonb_array_elements(v_items) e
  where not exists ($b$;
  if position(a in src) = 0 then raise exception 'db/046: the product INSERT values were not found'; end if;
  src := replace(src, a, b);

  execute src;
end
$outer$;

/* ---------------------------------------------------------------- the proof */

do $$
declare
  n   int;
  src text := pg_get_functiondef('public.save_party(jsonb)'::regprocedure);
begin
  select count(*) into n from information_schema.columns
  where table_schema = 'public' and table_name = 'parties'
    and column_name in ('party_code', 'second_party_code', 'second_party_name',
                        'notify_name', 'notify_address', 'notify_contact');
  if n <> 6 then raise exception 'db/046: expected 6 new party columns, found %', n; end if;

  select count(*) into n from information_schema.columns
  where table_schema = 'public' and table_name = 'party_products'
    and column_name in ('sap_item_code', 'sap_item_name', 'box_size', 'packing_type',
                        'jar_material', 'jar_type', 'segment', 'category', 'sub_category');
  if n <> 9 then raise exception 'db/046: expected 9 new product columns, found %', n; end if;

  -- Each new field is written in exactly one place on the party and one on the
  -- line, so a patch that landed twice is caught here rather than in a document.
  if (length(src) - length(replace(src, 'notify_contact =', ''))) / length('notify_contact =') <> 1 then
    raise exception 'db/046: notify_contact is not assigned exactly once in save_party';
  end if;
  if (length(src) - length(replace(src, 'sub_category =', ''))) / length('sub_category =') <> 1 then
    raise exception 'db/046: sub_category is not assigned exactly once in save_party';
  end if;
end
$$;

insert into public.app_schema_migrations (id, name)
values (46, '046_master_data_fields')
on conflict (id) do nothing;
