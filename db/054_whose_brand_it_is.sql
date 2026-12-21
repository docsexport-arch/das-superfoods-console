-- 054 — whose brand it is (2026-12-21)
--
-- The owner: "add one cell in live link for Brand name, And fill the name
-- from directly, from already data you have, then i will check all name is
-- okay, if not then i will change it my self."
--
-- Analytics has to answer "Pintola against private label", and nothing on
-- file could answer it. The word Pintola appears in 44 product lines, but
-- only inside the SAP item name, and those prefixes are a mix of brands
-- (Netra, Spar, Cozina, Bakeroo) and DESTINATIONS (Dubai, Nepal, Mauritius).
-- "Dubai Classic PB" says where it went, not whose brand it is — so brand
-- cannot be derived, it has to be held.
--
-- It sits on the party, not on each product line: 22 buyers against 139
-- lines, and a buyer is almost always wholly one brand. A buyer who takes
-- both can be split later by adding the same column to party_products; this
-- migration does not close that door.
--
-- The backfill below is a best guess, run once, and the owner checks it. It
-- is deliberately cautious: a party whose lines begin with a product word
-- ("Classic PB Creamy 350g") is left BLANK rather than labelled "Classic".
-- A wrong brand is worse than an empty one, because an empty one is obvious.

begin;

alter table public.parties add column if not exists brand text not null default '';

comment on column public.parties.brand is
  'Whose brand this buyer sells under — "Pintola" for our own, otherwise the buyer''s own label. Typed, not derived. Backfilled once by db/054 and corrected by hand.';

-- The guess. A line mentioning Pintola anywhere wins outright; otherwise the
-- leading one or two words of the SAP item name, with the second dropped when
-- it is a product word, and the whole thing dropped when the FIRST word is.
with prod as (
  select unnest(array['classic','all','all-natural','organic','chocolate','high','hp','sugar',
                      'natural','creamy','crunchy','pb','peanut','jumbo','rice','groundnut',
                      'honey','multigrain','salted','unsalted','rolled','oats','oil','butter',
                      'fruit','dark','nut']) as w),
guess as (
  select pp.party_id,
    case when pp.name ilike '%pintola%' or pp.secondary_name ilike '%pintola%'
              or pp.sap_item_name ilike '%pintola%' then 'Pintola'
         when lower(split_part(btrim(pp.sap_item_name), ' ', 1)) in (select w from prod) then ''
         when lower(split_part(btrim(pp.sap_item_name), ' ', 2)) in (select w from prod)
              or split_part(btrim(pp.sap_item_name), ' ', 2) = ''
           then split_part(btrim(pp.sap_item_name), ' ', 1)
         else split_part(btrim(pp.sap_item_name), ' ', 1) || ' ' || split_part(btrim(pp.sap_item_name), ' ', 2)
    end as cand
  from public.party_products pp),
tally as (
  select party_id, cand, count(*) n,
         row_number() over (partition by party_id order by count(*) desc, cand) rn
  from guess where btrim(coalesce(cand, '')) <> '' group by 1, 2)
update public.parties p set brand = t.cand
from tally t
where t.party_id = p.id and t.rn = 1 and p.deleted_at is null and p.brand = '';

-- save_party learns the new key. It follows the db/021 rule: a save that does
-- not carry 'brand' leaves the value alone, so an older screen cannot wipe it.
do $do$
declare src text := pg_get_functiondef('public.save_party(jsonb)'::regprocedure); out text;
  a1 text := E'      notify_contact = case when p ? ''notifyContact'' then btrim(coalesce(p ->> ''notifyContact'', '''')) else notify_contact end,\n      updated_at = now()';
  b1 text := E'      notify_contact = case when p ? ''notifyContact'' then btrim(coalesce(p ->> ''notifyContact'', '''')) else notify_contact end,\n      -- db/054: whose brand this buyer sells under.\n      brand = case when p ? ''brand'' then btrim(coalesce(p ->> ''brand'', '''')) else brand end,\n      updated_at = now()';
  a2 text := E'      notify_name, notify_address, notify_contact)';
  b2 text := E'      notify_name, notify_address, notify_contact, brand)';
  a3 text := E'      btrim(coalesce(p ->> ''notifyContact'', '''')))';
  b3 text := E'      btrim(coalesce(p ->> ''notifyContact'', '''')), btrim(coalesce(p ->> ''brand'', '''')))';
begin
  if position(a1 in src) = 0 then raise exception 'anchor 1 not found'; end if;
  if position(a2 in src) = 0 then raise exception 'anchor 2 not found'; end if;
  if position(a3 in src) = 0 then raise exception 'anchor 3 not found'; end if;
  out := replace(replace(replace(src, a1, b1), a2, b2), a3, b3);
  execute out;
end $do$;

-- The audit snapshot carries it too, so a change of brand shows up in history.
do $do$
declare src text := pg_get_functiondef('public._party_snapshot(uuid)'::regprocedure);
  a text := E'''partyCode'', p.party_code';
begin
  if position(a in src) = 0 then
    raise notice 'db/054: _party_snapshot has no partyCode anchor; brand is not added to the audit snapshot.';
  else
    execute replace(src, a, E'''partyCode'', p.party_code, ''brand'', p.brand');
  end if;
end $do$;

insert into public.app_schema_migrations (id, name) values (54, '054_whose_brand_it_is')
on conflict (id) do nothing;

commit;
