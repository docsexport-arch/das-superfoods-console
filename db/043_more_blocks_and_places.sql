-- db/043 — every block of the page can be left off, and a line of the desk's
-- own can go anywhere on it.
--
-- db/040 shipped three switches and three places, because three were what one
-- Nepal buyer needed. The owner, seeing the panel:
--
--   "there is the limited option of blocks leave off selection. not sure
--    which details need to remove from the invoice. so put the option
--    selection point to remove from the invoice as per selection. we can
--    select any of invoice block like for example : marks and number,
--    batch details, weight etc.."
--
--   "also in 'where it goes' in that have option of all like heading, in
--    shipment, In table, below table and all as per invoice section."
--
-- Right on both counts. A shape that covers only the blocks I happened to
-- think of is a shape the desk has to come back and ask about. So the lists
-- are now drawn from what the documents actually HAVE:
--
--   off:   every column of the line table that is not the goods or the count,
--          the two optional lines of the Shipment block, the consignee, the
--          weights, the amount in words, the bank block, the declaration;
--   place: under the letterhead, with the numbers, in either party block, in
--          the Shipment block, as a row under the table, with the weights,
--          in the bank block, and with the declaration.
--
-- The validator is the only thing here that knows the names. Everything else
-- -- save_party, save_shipment, document_formats -- holds the format as
-- opaque jsonb, so this migration rewrites one function and nothing else.
--
-- An id this function does not know is still dropped rather than refused, so
-- a console older than this migration simply draws the block it has never
-- been told to hide, and a line it cannot place is left off. Nothing on file
-- is touched: the three old ids and the three old places are all still here.

create or replace function public._doc_format(f jsonb)
returns jsonb
language plpgsql
as $$
declare
  v_hide  jsonb;
  v_extra jsonb;
begin
  if f is null or jsonb_typeof(f) is distinct from 'object' then return '{}'::jsonb; end if;

  select coalesce(jsonb_agg(e order by e), '[]'::jsonb) into v_hide
  from (select distinct e from jsonb_array_elements_text(
          case when jsonb_typeof(f -> 'hide') = 'array' then f -> 'hide' else '[]'::jsonb end) e
        where e in ('marks', 'batch', 'hsn', 'packing', 'perbox',
                    'receipt', 'payment', 'consignee',
                    'weights', 'words', 'bank', 'declaration')) q;

  -- A line keeps the order it was typed in. One with neither a label nor a
  -- value is nothing at all, and is dropped the way an empty charge is (db/037).
  select coalesce(jsonb_agg(jsonb_build_object(
           'label', left(btrim(coalesce(t.e ->> 'label', '')), 60),
           'value', left(btrim(coalesce(t.e ->> 'value', '')), 60),
           'place', t.e ->> 'place') order by t.ord), '[]'::jsonb) into v_extra
  from jsonb_array_elements(
         case when jsonb_typeof(f -> 'extra') = 'array' then f -> 'extra' else '[]'::jsonb end)
       with ordinality as t(e, ord)
  where coalesce(t.e ->> 'place', '') in ('head', 'details', 'buyer', 'consignee',
                                          'shipment', 'table', 'foot', 'bank', 'declaration')
    and btrim(coalesce(t.e ->> 'label', '') || coalesce(t.e ->> 'value', '')) <> '';

  if jsonb_array_length(v_extra) > 10 then
    perform public._fail(400, 'A document format carries at most ten extra lines.');
  end if;

  return jsonb_build_object('hide', v_hide, 'extra', v_extra);
end;
$$;

comment on function public._doc_format(jsonb) is 'db/043: cleans a document shape — twelve blocks that can be left off, nine places a line can go.';

do $$
declare
  src text;
begin
  select prosrc into src from pg_proc p join pg_namespace n on n.oid = p.pronamespace
  where n.nspname = 'public' and p.proname = '_doc_format';
  -- the new names are known…
  if src !~ 'declaration' or src !~ 'perbox' or src !~ '''table''' then
    raise exception 'db/043: _doc_format does not know the new blocks and places';
  end if;
  -- …and the three that shipped first still are, so nothing on file is lost.
  if src !~ '''marks''' or src !~ '''receipt''' or src !~ '''foot''' then
    raise exception 'db/043: _doc_format has dropped an id that is already in use';
  end if;
end;
$$;

insert into public.app_schema_migrations (id, name)
values (43, 'more_blocks_and_places') on conflict (id) do nothing;
