-- 038 — The IFSC code is back on the company profile
--
-- It was taken off the screen on 2026-10-05 (db/014, decisions/011) and the
-- column was kept, untouched, with whatever it held. The owner asked for the
-- box back on 2026-12-12, so save_company writes it again — and the value
-- that has been sitting in the column all along is what the page opens on.
--
-- It is held exactly as the desk types it, trimmed and upper-cased: an IFSC
-- is a bank's own code and the letters are always capital. No format is
-- enforced here — the form says when it does not look like one, and the bank's
-- letter is the authority, not this function.
--
-- Nothing is dropped. No other document changed: the IFSC still prints
-- nowhere (decisions/068).

create or replace function public.save_company(p jsonb)
returns void
language plpgsql security definer set search_path = public
as $$
declare
  v_before jsonb;
  v_after  jsonb;
  v_ifsc   text;
begin
  if not public.has_access('company') then perform public._fail(403, 'You do not have access to the company profile.'); end if;
  v_ifsc := upper(btrim(coalesce(p ->> 'ifsc', '')));
  if length(v_ifsc) > 20 then perform public._fail(400, 'An IFSC code is 11 characters, such as HDFC0000123.'); end if;
  select to_jsonb(c) into v_before from public.company_profile c where c.id = 1 for update;
  update public.company_profile set
    name = coalesce(p ->> 'name', ''), address = coalesce(p ->> 'address', ''),
    bank_name = coalesce(p ->> 'bankName', ''), account_no = coalesce(p ->> 'accountNo', ''),
    -- Added in db/015. A save that does not carry these keys leaves them as
    -- they are: an older copy of the console must not blank them.
    account_name = case when p ? 'accountName' then btrim(coalesce(p ->> 'accountName', '')) else account_name end,
    bank_branch  = case when p ? 'bankBranch'  then btrim(coalesce(p ->> 'bankBranch', ''))  else bank_branch end,
    -- Added in db/032, by the same rule.
    pan_no       = case when p ? 'panNo' then btrim(coalesce(p ->> 'panNo', '')) else pan_no end,
    cin          = case when p ? 'cin' then btrim(coalesce(p ->> 'cin', '')) else cin end,
    fssai        = case when p ? 'fssai' then btrim(coalesce(p ->> 'fssai', '')) else fssai end,
    udyam        = case when p ? 'udyam' then btrim(coalesce(p ->> 'udyam', '')) else udyam end,
    tel          = case when p ? 'tel' then btrim(coalesce(p ->> 'tel', '')) else tel end,
    email        = case when p ? 'email' then btrim(coalesce(p ->> 'email', '')) else email end,
    mobile       = case when p ? 'mobile' then btrim(coalesce(p ->> 'mobile', '')) else mobile end,
    -- Back from db/014 (decisions/068), by the same rule: a save that does not
    -- carry the key leaves the code where it is.
    ifsc         = case when p ? 'ifsc' then v_ifsc else ifsc end,
    swift = coalesce(p ->> 'swift', ''),
    gst_no = coalesce(p ->> 'gstNo', ''), iec_code = coalesce(p ->> 'iecCode', ''),
    updated_at = now()
  where id = 1
  returning to_jsonb(company_profile) into v_after;
  perform public._audit('Company profile edited', 'company', '1', coalesce(p ->> 'name', ''), v_before, v_after);
end;
$$;

grant execute on function public.save_company(jsonb) to authenticated;
revoke execute on function public.save_company(jsonb) from anon;

-- A gate: the function writes the code, and still only when it is sent.
do $gate$
declare src text := pg_get_functiondef('public.save_company(jsonb)'::regprocedure);
begin
  if position('ifsc         = case when p ? ''ifsc'' then v_ifsc else ifsc end' in src) = 0 then
    raise exception 'save_company does not write the IFSC';
  end if;
  if not exists (select 1 from information_schema.columns
                 where table_schema = 'public' and table_name = 'company_profile' and column_name = 'ifsc') then
    raise exception 'company_profile.ifsc is missing';
  end if;
end $gate$;

insert into public.app_schema_migrations (id, name) values (38, 'company_ifsc')
on conflict (id) do nothing;
