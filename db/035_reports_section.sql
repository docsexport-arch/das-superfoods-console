-- db/035 — Reports becomes a section of its own, beside Analytics.
--
-- db/034 put the Reports page behind the existing 'analytics' grant, so that
-- no permission had to move. The owner then asked for the two to be separate
-- menu entries: Analytics (shipped weight, containers, packing material —
-- still phase 2) above Reports (take the data out, see what has been taken).
--
-- Two entries need two grants. This migration:
--   · widens the section list so 'reports' is a legal grant;
--   · gives 'reports' to everyone who already holds 'analytics', so nobody
--     loses the page they had yesterday — nothing is taken away from anyone;
--   · keeps the legacy access_documents flag granting both together;
--   · points the download log's read policy at 'reports', where the page that
--     reads it now lives.
--
-- No column, table or row is dropped.

alter table public.profiles drop constraint if exists profiles_sections_valid;
alter table public.profiles add constraint profiles_sections_valid
  check (sections <@ array['overview', 'parties', 'quotations', 'proforma', 'shipments',
                           'analytics', 'reports', 'company', 'users']::text[]);

-- The trigger filters sections against its own list, so an unknown key is
-- silently dropped: 'reports' has to be named here or it would never stick.
create or replace function public._profiles_sync_access()
returns trigger
language plpgsql set search_path = public
as $BODY$
declare
  every_section constant text[] := array['overview', 'parties', 'quotations', 'proforma', 'shipments', 'analytics', 'reports', 'company', 'users'];
  doc_sections  constant text[] := array['quotations', 'proforma', 'shipments', 'analytics', 'reports'];
begin
  if new.role = 'admin' then
    new.sections := every_section;
  elsif tg_op = 'UPDATE' and new.sections is not distinct from old.sections then
    -- Only a legacy flag moved: that is the older client. Carry it into sections.
    if new.access_documents is distinct from old.access_documents then
      new.sections := case when new.access_documents
        then new.sections || doc_sections || array['overview']
        else array(select s from unnest(new.sections) s where s <> all (doc_sections)) end;
    end if;
    if new.access_parties is distinct from old.access_parties then
      new.sections := case when new.access_parties
        then new.sections || array['parties', 'overview'] else array_remove(new.sections, 'parties') end;
    end if;
    if new.access_company is distinct from old.access_company then
      new.sections := case when new.access_company
        then new.sections || array['company', 'overview'] else array_remove(new.sections, 'company') end;
    end if;
  elsif tg_op = 'INSERT' and new.sections = '{}' then
    if new.access_documents then new.sections := new.sections || doc_sections || array['overview']; end if;
    if new.access_parties   then new.sections := new.sections || array['parties', 'overview']; end if;
    if new.access_company   then new.sections := new.sections || array['company', 'overview']; end if;
  end if;

  -- One canonical order, no duplicates; the legacy flags are derived, never typed.
  new.sections := array(
    select s from unnest(every_section) with ordinality t(s, o) where s = any (new.sections) order by o);
  new.access_documents := new.sections && array['quotations', 'proforma', 'shipments'];
  new.access_parties   := 'parties' = any (new.sections);
  new.access_company   := 'company' = any (new.sections);
  return new;
end;
$BODY$;

-- Nobody loses a page: whoever could see Reports yesterday can see it today.
update public.profiles
   set sections = sections || array['reports']
 where 'analytics' = any (sections)
   and not ('reports' = any (sections));

-- The whole desk's downloads are the Reports page's business now.
drop policy if exists export_log_read on public.export_log;
create policy export_log_read on public.export_log for select
  using (public.has_access('reports') or actor_id = auth.uid());

insert into public.app_schema_migrations (id, name)
values (35, 'reports_section') on conflict (id) do nothing;

select 'db/035 ✓ Reports is its own section, and everyone who held Analytics holds it' as status;
