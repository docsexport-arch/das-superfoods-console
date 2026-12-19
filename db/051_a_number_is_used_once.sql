-- db/051: a document number is used once and never again.
--
-- The owner, 2026-12-19: "already used invoice, proforma and quotation number
-- not used again, you will notify me to not able to save this because already
-- done the documents on particular number."
--
-- Invoice numbers are typed by the desk (db/030). Nothing stopped the same
-- number being typed twice — and the database already holds one such pair
-- (SF2627EXP70047, raised on the 14th, removed, then raised again on the
-- 15th). Two documents on one number is an audit failure: the buyer, the bank
-- and the customs file all key on it.
--
-- So the rule is enforced in the database, not in the browser. A console
-- running older code, or a second tab, cannot get round a trigger.
--
-- "Used" means used, not "currently showing". A number on a deleted invoice
-- stays used: the paper may already have gone out. The trigger therefore
-- looks at every row, deleted ones included.
--
-- Case and stray spaces do not make a new number: "sf2627exp70047 " is the
-- same number as "SF2627EXP70047".
--
-- The unique indexes are the backstop. Two saves landing in the same instant
-- both pass the trigger's read and one then loses on the index, which is the
-- correct outcome — but only live rows can be indexed, because the deleted
-- pair above is real and must not be rewritten.

begin;

create or replace function public.guard_doc_no() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $fn$
declare
  v_kind  text := tg_argv[0];
  v_key   text := upper(btrim(coalesce(new.doc_no, '')));
  v_taken boolean;
begin
  -- A blank number is the caller's problem, not this trigger's.
  if v_key = '' then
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

drop trigger if exists guard_doc_no on public.shipments;
drop trigger if exists guard_doc_no on public.proformas;
drop trigger if exists guard_doc_no on public.quotations;

create trigger guard_doc_no before insert or update of doc_no on public.shipments
  for each row execute function public.guard_doc_no('Invoice');
create trigger guard_doc_no before insert or update of doc_no on public.proformas
  for each row execute function public.guard_doc_no('Proforma invoice');
create trigger guard_doc_no before insert or update of doc_no on public.quotations
  for each row execute function public.guard_doc_no('Quotation');

create unique index if not exists shipments_doc_no_once
  on public.shipments (upper(btrim(doc_no))) where deleted_at is null and btrim(doc_no) <> '';
create unique index if not exists proformas_doc_no_once
  on public.proformas (upper(btrim(doc_no))) where deleted_at is null and btrim(doc_no) <> '';
create unique index if not exists quotations_doc_no_once
  on public.quotations (upper(btrim(doc_no))) where deleted_at is null and btrim(doc_no) <> '';

do $proof$
declare n int;
begin
  select count(*) into n from pg_trigger
   where tgname = 'guard_doc_no' and not tgisinternal
     and tgrelid in ('public.shipments'::regclass, 'public.proformas'::regclass, 'public.quotations'::regclass);
  if n <> 3 then raise exception 'db/051: expected 3 guards, found %', n; end if;

  select count(*) into n from pg_class
   where relname in ('shipments_doc_no_once', 'proformas_doc_no_once', 'quotations_doc_no_once');
  if n <> 3 then raise exception 'db/051: expected 3 unique indexes, found %', n; end if;

  -- The friendly code must survive, or the desk sees "something went wrong".
  if position('PT409' in pg_get_functiondef('public.guard_doc_no()'::regprocedure)) = 0 then
    raise exception 'db/051: the guard no longer raises PT409';
  end if;
end;
$proof$;

insert into public.app_schema_migrations (id, name)
values (51, '051_a_number_is_used_once')
on conflict (id) do nothing;

commit;
