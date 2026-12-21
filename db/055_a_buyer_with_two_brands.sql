-- 055 — a buyer with two brands (2026-12-21)
--
-- The owner, checking the db/054 backfill: "Maple Wing General Trading -
-- Pintola / Chirps International - Pintola / Food Mill - Puregro, Bakeroo
-- (food mill has two brands)".
--
-- db/054 put the brand on the party because a buyer is almost always wholly
-- one brand, and said a buyer taking two could be split later by putting the
-- same column on the product line. Food Mill is that buyer, so here it is.
--
-- A line's brand is BLANK by default and blank means "whatever the buyer's
-- brand is". Only a line that genuinely differs carries its own. That way
-- 137 of 139 lines stay blank, the exception is visible at a glance, and
-- correcting a buyer's brand still moves every ordinary line with it.

begin;

alter table public.party_products add column if not exists brand text not null default '';

comment on column public.party_products.brand is
  'Whose brand this one line sells under, when it differs from the buyer''s. Blank — the normal case — means the buyer''s own brand (parties.brand). Set by hand; db/055 backfilled only lines that plainly disagreed with their buyer.';

-- The backfill. A line is only filled where its SAP prefix is a real name,
-- it disagrees with the buyer's brand, AND the buyer has more than one such
-- prefix on file — which is what "this buyer has two brands" looks like in
-- the data. Anything less certain is left blank for the owner to decide.
with prod as (
  select unnest(array['classic','all','all-natural','organic','chocolate','high','hp','sugar',
                      'natural','creamy','crunchy','pb','peanut','jumbo','rice','groundnut',
                      'honey','multigrain','salted','unsalted','rolled','oats','oil','butter',
                      'fruit','dark','nut']) as w),
guess as (
  select pp.id, pp.party_id, p.brand as party_brand,
    case when pp.name ilike '%pintola%' or pp.secondary_name ilike '%pintola%'
              or pp.sap_item_name ilike '%pintola%' then 'Pintola'
         when lower(split_part(btrim(pp.sap_item_name), ' ', 1)) in (select w from prod) then ''
         when lower(split_part(btrim(pp.sap_item_name), ' ', 2)) in (select w from prod)
              or split_part(btrim(pp.sap_item_name), ' ', 2) = ''
           then split_part(btrim(pp.sap_item_name), ' ', 1)
         else split_part(btrim(pp.sap_item_name), ' ', 1) || ' ' || split_part(btrim(pp.sap_item_name), ' ', 2)
    end as prefix
  from public.party_products pp
  join public.parties p on p.id = pp.party_id and p.deleted_at is null),
mixed as (
  select party_id from guess where btrim(prefix) <> '' group by party_id
  having count(distinct prefix) > 1)
update public.party_products pp set brand = g.prefix
from guess g
where g.id = pp.id and pp.brand = ''
  and btrim(g.prefix) <> ''
  and g.prefix is distinct from g.party_brand
  and g.party_id in (select party_id from mixed);

-- save_party learns the line key, on the same rule as every field added
-- since db/018: a line sent without it keeps what it has.
do $do$
declare src text := pg_get_functiondef('public.save_party(jsonb)'::regprocedure); out text;
  a1 text := E'    sub_category = case when e ? ''subCategory'' then btrim(coalesce(e ->> ''subCategory'', '''')) else pp.sub_category end';
  b1 text := E'    sub_category = case when e ? ''subCategory'' then btrim(coalesce(e ->> ''subCategory'', '''')) else pp.sub_category end,\n    brand = case when e ? ''brand'' then btrim(coalesce(e ->> ''brand'', '''')) else pp.brand end';
  a2 text := E'    segment, category, sub_category)';
  b2 text := E'    segment, category, sub_category, brand)';
  a3 text := E'    btrim(coalesce(e ->> ''subCategory'', ''''))\n  from jsonb_array_elements(v_items) e';
  b3 text := E'    btrim(coalesce(e ->> ''subCategory'', '''')), btrim(coalesce(e ->> ''brand'', ''''))\n  from jsonb_array_elements(v_items) e';
begin
  if position(a1 in src) = 0 then raise exception 'anchor 1 not found'; end if;
  if position(a2 in src) = 0 then raise exception 'anchor 2 not found'; end if;
  if position(a3 in src) = 0 then raise exception 'anchor 3 not found'; end if;
  out := replace(replace(replace(src, a1, b1), a2, b2), a3, b3);
  execute out;
end $do$;

insert into public.app_schema_migrations (id, name) values (55, '055_a_buyer_with_two_brands')
on conflict (id) do nothing;

commit;
