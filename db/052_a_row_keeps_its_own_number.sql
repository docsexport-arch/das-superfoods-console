-- db/052: a row already owns its own number.
--
-- Found by the proof run of db/051, before anyone met it: editing an invoice
-- without changing its number was refused, because the guard asked "does any
-- other row carry this number?" and the answer was yes — a DELETED row.
--
-- SF2627EXP70047 is exactly that case. It was raised on the 14th, removed,
-- and raised again on the 15th under the same number. The live one is the
-- real invoice. Under db/051 as first written, the desk could never open it
-- again to correct a weight or a seal number.
--
-- So the guard now asks the narrower question: is the number CHANGING? If the
-- row keeps the number it already had, there is nothing to check. A new
-- document, or an existing one being renumbered, is checked as before.

begin;

create or replace function public.guard_doc_no() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $fn$
declare
  v_kind  text := tg_argv[0];
  v_key   text := upper(btrim(coalesce(new.doc_no, '')));
  v_taken boolean;
begin
  if v_key = '' then
    return new;
  end if;

  if tg_op = 'UPDATE' and upper(btrim(coalesce(old.doc_no, ''))) = v_key then
    return new;
  end if;

  execute format(
    'select exists (select 1 from public.%I where upper(btrim(coalesce(doc_no, %L))) = $1 and id <> $2)',
    tg_table_name, '')
    into v_taken using v_key, new.id;

  if v_taken then
    raise exception '% number "%" has already been used. Documents were issued on that number, so it cannot be used again — use the next free number.',
      v_kind, btrim(new.doc_no) using errcode = 'PT409';
  end if;

  return new;
end;
$fn$;

revoke all on function public.guard_doc_no() from anon, public;

do $proof$
declare src text := pg_get_functiondef('public.guard_doc_no()'::regprocedure);
begin
  if position('tg_op = ''UPDATE''' in src) = 0 then
    raise exception 'db/052: the guard still objects to a row keeping its own number';
  end if;
  if position('PT409' in src) = 0 then
    raise exception 'db/052: the guard no longer raises PT409';
  end if;
end;
$proof$;

insert into public.app_schema_migrations (id, name)
values (52, '052_a_row_keeps_its_own_number')
on conflict (id) do nothing;

commit;
