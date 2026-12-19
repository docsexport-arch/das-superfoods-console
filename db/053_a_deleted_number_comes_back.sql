-- db/053: a number freed by deleting its document is usable again.
--
-- db/051 blocked a number for ever once used, deleted documents included, on
-- the reasoning that the paper may already have gone out. The owner corrected
-- that the same day: "no, due to some reasons if we delete the invoice, the
-- invoice number should usable. not blocked for whole system."
--
-- Which is the right call for this desk. An invoice raised by mistake and
-- removed the same hour has sent nothing to anybody, and the series must not
-- grow a permanent hole because of a typo.
--
-- So a number is taken only while a LIVE document holds it. This is also what
-- the unique indexes from db/051 have always said — they cover live rows only
-- — so trigger and index now agree.
--
-- What does NOT change: two LIVE documents can never share a number; case and
-- stray spaces do not make a new number; and a row keeps its own number when
-- it is edited.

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
    'select exists (select 1 from public.%I where upper(btrim(coalesce(doc_no, %L))) = $1 and id <> $2 and deleted_at is null)',
    tg_table_name, '')
    into v_taken using v_key, new.id;

  if v_taken then
    raise exception '% number "%" is already in use. A document has been issued on that number — use the next free number.',
      v_kind, btrim(new.doc_no) using errcode = 'PT409';
  end if;

  return new;
end;
$fn$;

revoke all on function public.guard_doc_no() from anon, public;

do $proof$
declare src text := pg_get_functiondef('public.guard_doc_no()'::regprocedure);
begin
  if position('and deleted_at is null' in src) = 0 then
    raise exception 'db/053: the guard still blocks numbers from deleted documents';
  end if;
  if position('PT409' in src) = 0 then
    raise exception 'db/053: the guard no longer raises PT409';
  end if;
end;
$proof$;

insert into public.app_schema_migrations (id, name)
values (53, '053_a_deleted_number_comes_back')
on conflict (id) do nothing;

commit;
