-- db/047 — the second customer IS the consignee, and the notify party is a
-- name the party can order under.
--
-- db/046 read the master file's "Second Customer Code" and "Second Customer
-- name" as a pair of their own. They are not: the owner keeps the second
-- customer and the consignee / ship-to as one and the same, so the name was
-- being asked for twice and the two copies could disagree. The code stays —
-- it is the consignee's own account number in SAP, and nothing else holds it —
-- and is renamed to say what it is. The duplicate name goes.
--
-- Neither column has ever been written to: db/046 landed hours ago and no
-- party carries either value, so nothing is lost here.
--
-- The second half is about who a document may be addressed to. A party buys
-- under more than one name: Crosschannel also raises orders as South East Asia
-- Retail, and the goods are notified to Richking. The console already offers
-- the buyer, any other name on the party, and the consignee for either role on
-- a quotation or a proforma (decisions/008). The notify party was the one name
-- it kept and never offered. It joins the list, so the desk can pick it as the
-- buyer or as the consignee exactly like the rest.

do $$
declare
  n int;
begin
  select count(*) into n from public.parties
  where second_party_code <> '' or second_party_name <> '';
  if n <> 0 then
    raise exception 'db/047: % parties carry a second-customer value; stopping rather than dropping it', n;
  end if;
end
$$;

alter table public.parties rename column second_party_code to consignee_code;
alter table public.parties drop column if exists second_party_name;

/* ------------------------------------------- teach save_party the new names */

do $outer$
declare
  src text := pg_get_functiondef('public.save_party(jsonb)'::regprocedure);
  a   text;
  b   text;
begin
  a := $a$      second_party_code = case when p ? 'secondPartyCode' then btrim(coalesce(p ->> 'secondPartyCode', '')) else second_party_code end,
      second_party_name = case when p ? 'secondPartyName' then btrim(coalesce(p ->> 'secondPartyName', '')) else second_party_name end,$a$;
  b := $b$      consignee_code = case when p ? 'consigneeCode' then btrim(coalesce(p ->> 'consigneeCode', '')) else consignee_code end,$b$;
  if position(a in src) = 0 then raise exception 'db/047: the party UPDATE was not found'; end if;
  src := replace(src, a, b);

  a := $a$      party_code, second_party_code, second_party_name,
      notify_name, notify_address, notify_contact)$a$;
  b := $b$      party_code, consignee_code,
      notify_name, notify_address, notify_contact)$b$;
  if position(a in src) = 0 then raise exception 'db/047: the party INSERT columns were not found'; end if;
  src := replace(src, a, b);

  a := $a$      btrim(coalesce(p ->> 'partyCode', '')), btrim(coalesce(p ->> 'secondPartyCode', '')),
      btrim(coalesce(p ->> 'secondPartyName', '')),$a$;
  b := $b$      btrim(coalesce(p ->> 'partyCode', '')), btrim(coalesce(p ->> 'consigneeCode', '')),$b$;
  if position(a in src) = 0 then raise exception 'db/047: the party INSERT values were not found'; end if;
  src := replace(src, a, b);

  execute src;
end
$outer$;

/* ---------------------------------------------------------------- the proof */

do $$
declare
  src text := pg_get_functiondef('public.save_party(jsonb)'::regprocedure);
begin
  if exists (select 1 from information_schema.columns
             where table_schema = 'public' and table_name = 'parties'
               and column_name in ('second_party_code', 'second_party_name')) then
    raise exception 'db/047: a second-customer column is still there';
  end if;
  if not exists (select 1 from information_schema.columns
                 where table_schema = 'public' and table_name = 'parties'
                   and column_name = 'consignee_code') then
    raise exception 'db/047: consignee_code is missing';
  end if;
  if (length(src) - length(replace(src, 'consignee_code', ''))) / length('consignee_code') <> 3 then
    raise exception 'db/047: consignee_code must appear three times in save_party — the guard, the column and the value';
  end if;
  if position('secondParty' in src) > 0 then
    raise exception 'db/047: save_party still reads a secondParty key';
  end if;
end
$$;

insert into public.app_schema_migrations (id, name)
values (47, '047_consignee_code_and_notify_is_a_name')
on conflict (id) do nothing;
