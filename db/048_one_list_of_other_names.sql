-- 048 — one list of other names, each of them reachable
--
-- The party form asked for the same thing twice. "Other buyer or consignee"
-- held a name and an address; "Notify party" held a name, an address and a
-- contact. They are not two things: the notify party IS another name this
-- party orders or receives under, which is why Monteagle ended up holding
-- CONNECT LOGISTICS in one and Connect Logistics in the other.
--
-- So there is one list now, and every name on it carries what the other list
-- carried: a contact detail of its own. `alt_buyers` gains a third key.
--
-- Nothing is dropped and no column changes. A row already on file keeps its
-- name and address; its contact reads as blank until somebody types one.
-- A console older than this migration sends no 'contact' key and the name
-- simply keeps a blank one, so an older tab cannot wipe what a newer one saved
-- — it can only leave it empty on a name it rewrites.

do $outer$
declare
  src text := pg_get_functiondef('public.save_party(jsonb)'::regprocedure);
  a text; b text;
begin
  -- Each other name keeps a contact detail beside its address.
  a := $a$           'address', btrim(coalesce(t.e ->> 'address', ''))) order by t.ord), '[]'::jsonb)$a$;
  b := $b$           'address', btrim(coalesce(t.e ->> 'address', '')),
           'contact', btrim(coalesce(t.e ->> 'contact', ''))) order by t.ord), '[]'::jsonb)$b$;
  if position(a in src) = 0 then
    raise exception 'save_party no longer builds alt_buyers the way 048 expects';
  end if;
  src := replace(src, a, b);

  -- The list is called what the desk calls it.
  a := $a$'Every other buyer needs a name, not only an address.'$a$;
  b := $b$'Every other name needs a name, not only an address.'$b$;
  if position(a in src) = 0 then
    raise exception 'save_party no longer carries the other-buyer message 048 expects';
  end if;
  src := replace(src, a, b);

  execute src;
end
$outer$;

-- Proof: the key is built once, the old message is gone, and the function
-- still compiles (it would not have been installed otherwise).
do $proof$
declare src text := pg_get_functiondef('public.save_party(jsonb)'::regprocedure);
begin
  if (select count(*) from regexp_matches(src, '''contact'', btrim\(coalesce\(t\.e ->> ''contact''', 'g')) <> 1 then
    raise exception 'the contact key is not built exactly once';
  end if;
  if position('Every other buyer needs a name' in src) <> 0 then
    raise exception 'the old other-buyer message is still there';
  end if;
end
$proof$;

insert into public.app_schema_migrations (id, name) values (48, '048_one_list_of_other_names')
on conflict (id) do nothing;
