-- db/034 — the download log behind the Reports section.
--
-- The desk asked for one place that answers two questions: "give me the data
-- out of the whole console", and "what has already been taken out of it".
-- This table answers the second. Every Excel download anywhere in the console
-- writes one row here — the quotation, proforma and invoice lists, the party
-- price list, the users table, the audit log, and the Reports section itself.
--
-- It records what was taken, not the data itself: no buyer, no figure, no
-- file is stored. A row is the receipt, not the parcel.
--
-- Who may read it: anyone holding the Reports grant ('analytics') sees every
-- download, because the point of the section is the desk seeing its own
-- paperwork. Everyone else sees only their own rows, so a colleague without
-- the grant can still account for what they themselves took.
--
-- Nothing in this migration changes an existing table, policy or function.

create table if not exists public.export_log (
  id         bigserial primary key,
  at         timestamptz not null default now(),
  actor_id   uuid not null default auth.uid(),
  actor      text not null default '',
  section    text not null,
  file_name  text not null default '',
  row_count  integer not null default 0,
  span       text not null default '',
  kind       text not null default '',
  columns    text not null default ''
);

create index if not exists export_log_at_idx on public.export_log (at desc, id desc);

alter table public.export_log enable row level security;

drop policy if exists export_log_insert on public.export_log;
drop policy if exists export_log_read   on public.export_log;

create policy export_log_read on public.export_log for select
  using (public.has_access('analytics') or actor_id = auth.uid());

-- No update, no delete: the log is a record. Without a policy, row-level
-- security refuses both, admin included. There is no insert policy either —
-- the browser does not write here. log_export() below does, and it stamps the
-- row with the caller's own id, so a line of the log cannot be written in
-- someone else's name however the request is shaped (the house rule that
-- every write is an RPC, Bible §4).

grant select on public.export_log to authenticated;

create or replace function public.log_export(
  p_section text, p_file_name text, p_row_count integer,
  p_span text default '', p_kind text default '', p_columns text default ''
) returns bigint
language plpgsql security definer set search_path = public
as $BODY$
declare
  v_id bigint;
  v_email text;
begin
  if auth.uid() is null then
    raise exception 'sign in first' using errcode = '28000';
  end if;
  select email into v_email from public.profiles where id = auth.uid();
  insert into public.export_log (actor_id, actor, section, file_name, row_count, span, kind, columns)
  values (auth.uid(), coalesce(v_email, ''), left(coalesce(p_section, ''), 120),
          left(coalesce(p_file_name, ''), 200), greatest(coalesce(p_row_count, 0), 0),
          left(coalesce(p_span, ''), 120), left(coalesce(p_kind, ''), 60),
          left(coalesce(p_columns, ''), 600))
  returning id into v_id;
  return v_id;
end $BODY$;

revoke all on function public.log_export(text, text, integer, text, text, text) from anon, public;
grant execute on function public.log_export(text, text, integer, text, text, text) to authenticated;

-- The Reports list updates while a colleague downloads something.
do $$
begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'export_log'
  ) then
    alter publication supabase_realtime add table public.export_log;
  end if;
end $$;

insert into public.app_schema_migrations (id, name)
values (34, 'export_log') on conflict (id) do nothing;

select 'db/034 ✓ every Excel download is logged, and Reports can read the log' as status;
