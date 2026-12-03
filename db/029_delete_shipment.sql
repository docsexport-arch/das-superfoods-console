-- db/029 — an invoice (shipment) can be deleted, and its proforma reopens.
--
-- On the owner's instruction: Delete on the invoice, beside Download.
--
-- Until now an invoice could only be removed from the other end — by deleting
-- the proforma it was raised against, which took the invoice with it (db/026).
-- A desk that has invoiced the wrong quantity wants the opposite: drop the
-- invoice, keep the proforma, and raise it again.
--
--   · the caller must hold Shipments. Clearing proformas.shipment_id is the
--     exact undoing of what save_shipment did with the same access (db/016);
--   · the row is retired, not removed (deleted_at / deleted_by), and the audit
--     row holds the whole record as it was — the three documents included;
--   · the proforma it was raised against is returned to OPEN, so a new
--     invoice can be raised against it. Nothing of the proforma changes but
--     that one pointer;
--   · the invoice numbers are not handed out again: every series comes from
--     doc_counters and only moves forward, so a deleted invoice leaves a gap.

create or replace function public.delete_shipment(p_id uuid)
returns void
language plpgsql security definer set search_path = public
as $$
declare
  v_row public.shipments;
  v_pi  public.proformas;
begin
  if not public.has_access('shipments') then perform public._fail(403, 'You do not have access to invoices.'); end if;
  select * into v_row from public.shipments where id = p_id and deleted_at is null for update;
  if not found then perform public._fail(404, 'That invoice no longer exists.'); end if;

  -- The proforma it was raised against goes back to open. It is found through
  -- the proforma's own pointer as well as the shipment's, because either one
  -- alone could have been left behind by an older client.
  select * into v_pi from public.proformas
  where deleted_at is null and (id = v_row.proforma_id or shipment_id = v_row.id) for update;
  if found then
    update public.proformas set shipment_id = null, updated_at = now() where id = v_pi.id;
    perform public._audit('Proforma reopened', 'proforma', v_pi.id::text,
      v_pi.doc_no || ' — ' || v_pi.buyer_name || ' (invoice ' || v_row.doc_no || ' deleted)', to_jsonb(v_pi), null);
  end if;

  update public.shipments set deleted_at = now(), deleted_by = auth.uid(), updated_at = now() where id = p_id;
  perform public._audit('Invoice deleted', 'shipment', p_id::text,
    v_row.doc_no || ' — ' || v_row.buyer_name, to_jsonb(v_row), null);
end;
$$;

do $$
begin
  execute 'revoke all on function public.delete_shipment(uuid) from anon, public';
  execute 'grant execute on function public.delete_shipment(uuid) to authenticated, service_role';
end $$;

-- ------------------------------------------------------------------ gates
do $$
declare
  bad text;
  def text := pg_get_functiondef('public.delete_shipment(uuid)'::regprocedure);
begin
  -- 1. One delete_shipment, signed-in only, checking the caller itself.
  if (select count(*) from pg_proc p join pg_namespace n on n.oid = p.pronamespace
      where n.nspname = 'public' and p.proname = 'delete_shipment') <> 1 then
    raise exception 'db/029: there must be exactly one delete_shipment';
  end if;
  if has_function_privilege('anon', 'public.delete_shipment(uuid)', 'execute')
     or not has_function_privilege('authenticated', 'public.delete_shipment(uuid)', 'execute') then
    raise exception 'db/029: delete_shipment has the wrong grants';
  end if;
  if def not like '%has_access(''shipments'')%' then raise exception 'db/029: delete_shipment has no access check'; end if;

  -- 2. Retired, never removed, and never without an audit row holding the record.
  if def ~* 'delete\s+from' then raise exception 'db/029: delete_shipment removes a row'; end if;
  if def not like '%update public.shipments set deleted_at = now()%' then raise exception 'db/029: the invoice is not retired'; end if;
  if def not like '%to_jsonb(v_row)%' or def not like '%_audit(''Invoice deleted''%' then
    raise exception 'db/029: a deleted invoice leaves no record of what it held';
  end if;

  -- 3. The proforma is returned to open, and nothing else about it is touched.
  if def not like '%update public.proformas set shipment_id = null%' then
    raise exception 'db/029: the proforma would stay invoiced against an invoice that is gone';
  end if;
  if def not like '%_audit(''Proforma reopened''%' then raise exception 'db/029: reopening the proforma leaves no audit row'; end if;

  -- 4. Nothing callable without signing in; every definer function a
  --    signed-in user can call still checks the caller in its own body.
  with fns as materialized (
    select p.oid, p.prosecdef from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.prokind = 'f'
  )
  select string_agg(f.oid::regprocedure::text, ', ') into bad from fns f
  where has_function_privilege('anon', f.oid, 'execute')
     or (f.prosecdef and has_function_privilege('authenticated', f.oid, 'execute')
         and pg_get_functiondef(f.oid) !~ '(has_access\(|is_admin\(|auth\.uid\(\))');
  if bad is not null then raise exception 'db/029: function open or unguarded: %', bad; end if;

  -- 5. Writing is still RPC-only (db/028): a signed-in user cannot delete a row directly.
  if has_table_privilege('authenticated', 'public.shipments', 'delete')
     or has_table_privilege('authenticated', 'public.shipments', 'update') then
    raise exception 'db/029: shipments is writable directly';
  end if;
end $$;

insert into public.app_schema_migrations (id, name)
values (29, 'delete_shipment') on conflict (id) do nothing;

select 'db/029 ✓ an invoice is deleted and its proforma reopens' as status;
