-- 049 — a carton has three sides, so the form asks for three
--
-- db/046 gave the line one `box_size` text box. A carton is not a word: it is
-- a length, a breadth and a height, and the desk wants to type them that way.
-- Three numbers also make the carton usable — volume per box, and from there
-- how much of a container a shipment fills, which no amount of parsing
-- "310x240x120" out of free text would do reliably.
--
-- This is the moment to do it: all 139 lines on file have `box_size` blank
-- (the owner said the workbook's box sizes come later), so nothing is parsed,
-- nothing is split, and nothing is lost.
--
-- `box_size` is kept, not dropped. It becomes the readable form of the three
-- numbers, written by this function — so anything that reads it keeps working
-- and there is still only one place the measurement is entered. A line that
-- somehow already held text and has no numbers keeps its text untouched.
--
-- The unit is centimetres. Nothing on file contradicts it, and a carton on an
-- Indian export packing list is measured in centimetres.

alter table public.party_products
  add column if not exists box_length  numeric not null default 0,
  add column if not exists box_breadth numeric not null default 0,
  add column if not exists box_height  numeric not null default 0;

-- The three numbers as a person writes them: 31 x 24 x 12, with no trailing
-- zeros, and the text left alone when there are no numbers to write.
create or replace function public._box_size(l numeric, b numeric, h numeric, fallback text)
returns text language sql immutable as $fn$
  select case
    when coalesce(l, 0) = 0 and coalesce(b, 0) = 0 and coalesce(h, 0) = 0
      then coalesce(fallback, '')
    else rtrim(rtrim(to_char(coalesce(l, 0), 'FM99999990.999'), '0'), '.') || ' x '
      || rtrim(rtrim(to_char(coalesce(b, 0), 'FM99999990.999'), '0'), '.') || ' x '
      || rtrim(rtrim(to_char(coalesce(h, 0), 'FM99999990.999'), '0'), '.')
  end;
$fn$;

do $outer$
declare
  src text := pg_get_functiondef('public.save_party(jsonb)'::regprocedure);
  a text; b text;
begin
  -- The line as it is updated: the three numbers are read, and box_size is
  -- written from them rather than typed.
  a := $a$    box_size = case when e ? 'boxSize' then btrim(coalesce(e ->> 'boxSize', '')) else pp.box_size end,$a$;
  b := $b$    box_length = case when e ? 'boxLength' then public._num(e ->> 'boxLength', 'Box length') else pp.box_length end,
    box_breadth = case when e ? 'boxBreadth' then public._num(e ->> 'boxBreadth', 'Box breadth') else pp.box_breadth end,
    box_height = case when e ? 'boxHeight' then public._num(e ->> 'boxHeight', 'Box height') else pp.box_height end,
    box_size = public._box_size(
      case when e ? 'boxLength' then public._num(e ->> 'boxLength', 'Box length') else pp.box_length end,
      case when e ? 'boxBreadth' then public._num(e ->> 'boxBreadth', 'Box breadth') else pp.box_breadth end,
      case when e ? 'boxHeight' then public._num(e ->> 'boxHeight', 'Box height') else pp.box_height end,
      case when e ? 'boxSize' then btrim(coalesce(e ->> 'boxSize', '')) else pp.box_size end),$b$;
  if position(a in src) = 0 then
    raise exception 'save_party no longer updates box_size the way 049 expects';
  end if;
  src := replace(src, a, b);

  -- The same three on a line being inserted.
  a := $a$    sap_item_code, sap_item_name, box_size, packing_type, jar_material, jar_type,$a$;
  b := $b$    sap_item_code, sap_item_name, box_size, box_length, box_breadth, box_height,
    packing_type, jar_material, jar_type,$b$;
  if position(a in src) = 0 then
    raise exception 'save_party no longer inserts the db/046 columns the way 049 expects';
  end if;
  src := replace(src, a, b);

  a := $a$    btrim(coalesce(e ->> 'boxSize', ''))$a$;
  b := $b$    public._box_size(public._num(e ->> 'boxLength', 'Box length'),
                 public._num(e ->> 'boxBreadth', 'Box breadth'),
                 public._num(e ->> 'boxHeight', 'Box height'),
                 btrim(coalesce(e ->> 'boxSize', ''))),
    public._num(e ->> 'boxLength', 'Box length'),
    public._num(e ->> 'boxBreadth', 'Box breadth'),
    public._num(e ->> 'boxHeight', 'Box height')$b$;
  if position(a in src) = 0 then
    raise exception 'save_party no longer selects boxSize the way 049 expects';
  end if;
  src := replace(src, a, b);

  execute src;
end
$outer$;

-- Proof: the columns are there, the readable form is written from the numbers
-- in both branches, and nothing on file was touched.
do $proof$
declare
  src text := pg_get_functiondef('public.save_party(jsonb)'::regprocedure);
  n int;
begin
  select count(*) into n from information_schema.columns
   where table_schema = 'public' and table_name = 'party_products'
     and column_name in ('box_length', 'box_breadth', 'box_height');
  if n <> 3 then raise exception 'the three sides are not all there (found %)', n; end if;

  if (select count(*) from regexp_matches(src, 'public\._box_size\(', 'g')) <> 2 then
    raise exception 'box_size is not written from the numbers in both branches';
  end if;

  select count(*) into n from public.party_products
   where box_length <> 0 or box_breadth <> 0 or box_height <> 0 or box_size <> '';
  if n <> 0 then raise exception 'a line already carries a carton — 049 expected none'; end if;
end
$proof$;

insert into public.app_schema_migrations (id, name) values (49, '049_box_size_in_three')
on conflict (id) do nothing;
