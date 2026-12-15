-- db/045 — two helpers get their search_path pinned.
--
-- Supabase's security linter flags public._doc_fills and public._doc_format:
-- both run with whatever search_path the caller happens to have. Every other
-- function in this database sets it to public explicitly. These two were
-- written in db/042 and db/043 and the line was missed.
--
-- The risk is small — they are called from inside save_shipment, which is
-- SECURITY DEFINER with search_path pinned, so the caller cannot bend them
-- today. It is pinned anyway, because the next function to call them might
-- not be, and a helper that trusts its caller's search_path is a door left
-- unlocked on the chance nobody tries it.

alter function public._doc_fills(jsonb)  set search_path = public;
alter function public._doc_format(jsonb) set search_path = public;

do $$
declare
  n int;
begin
  select count(*) into n from pg_proc p join pg_namespace ns on ns.oid = p.pronamespace
  where ns.nspname = 'public' and p.proname in ('_doc_fills', '_doc_format')
    and p.proconfig::text like '%search_path=public%';
  if n <> 2 then raise exception 'db/045: expected both helpers pinned, found %', n; end if;
end;
$$;

insert into public.app_schema_migrations (id, name)
values (45, 'pin_helper_search_path') on conflict (id) do nothing;
