-- 057 — a rate for the date (2026-12-31)
--
-- The owner: "as you can see there is big fluctuation in currency now, we are
-- not able to fix it for a year or a month. we have to rate for the invoice
-- date, when invoice created... it is fixed on invoice date finalized."
--
-- And then, on the automatic lookup: "we hold this API plan, Do someting we
-- will put manualy Exchnage rate there."
--
-- WHAT THIS REPLACES. db/056 gave the console ONE standing rupees-per-dollar
-- rate on the company profile. That was right when the rupee sat still and is
-- wrong now: a single rate for a whole year reads the March orders and the
-- December ones through the same lens, and the desk can see for itself that
-- the two are not the same. The standing rate stays as a last resort for a
-- date this list does not reach; it is no longer the main answer.
--
-- WHY A LIST AND NOT A BOX ON EACH DOCUMENT. The rate is a fact about a
-- FORTNIGHT, not about a document: CBIC notifies it on the first and third
-- Thursday and it stands until the next one. Typing it on every document
-- repeats the same number by hand, and a typo on one document among forty is
-- invisible. Held once per notification, it is checked once and corrected
-- once.
--
-- WHY NOT STAMPED ONTO THE DOCUMENT. Because the rate is typed by hand, the
-- figure cannot drift on its own — only the desk can change it. Looking it up
-- by date means correcting a mistyped row fixes every figure that leaned on
-- it, instead of leaving the wrong number burned into documents that have to
-- be hunted down one at a time. The owner was told this and chose it.
--
-- WHAT IS DELIBERATELY NOT HERE. No rate from the internet, free or paid. A
-- figure that arrives from somewhere else can be revised somewhere else, and
-- last March would stop matching the shipping bill, the bank advice and the
-- books. Every rate in this table was typed by someone who can be asked where
-- it came from, and the notification number is held beside it so they can
-- point at the paper.
--
-- IMPORT OR EXPORT RATE. CBIC notifies two, and they differ — notification
-- 33/2026 reads 94.10 import and 92.40 export. This desk sells, so the EXPORT
-- rate is the one that belongs here. The column says so and the screen says
-- so, because the two numbers look alike and picking the wrong one is silent.

begin;

create table if not exists public.exchange_rates (
  id             uuid primary key default gen_random_uuid(),
  effective_from date not null,
  usd_rate       numeric(14,4) not null,
  notification   text not null default '',
  note           text not null default '',
  created_by     uuid,
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now(),
  deleted_at     timestamptz
);

comment on table public.exchange_rates is
  'db/057: the customs EXPORT rate, rupees per US dollar, as notified. A document reads the row whose effective_from is the latest date on or before the document''s own date. Typed by the desk, never fetched.';
comment on column public.exchange_rates.effective_from is
  'The date this rate takes effect — midnight of the day after the notification, as CBIC words it.';
comment on column public.exchange_rates.usd_rate is
  'Rupees per one US dollar, the EXPORT column of the notification, not the import one.';
comment on column public.exchange_rates.notification is
  'The notification this rate came from, e.g. "33/2026", so anyone can check it against the paper.';

-- Two live rows cannot share a date: a document must never have to choose.
create unique index if not exists exchange_rates_date_live
  on public.exchange_rates (effective_from) where deleted_at is null;

alter table public.exchange_rates enable row level security;

drop policy if exists exchange_rates_read on public.exchange_rates;

-- Analytics has to convert, so whoever reads analytics reads the rates;
-- whoever keeps the company profile keeps them. Writing goes through the
-- function below — the house rule that every write is an RPC. With no
-- insert, update or delete policy, row-level security refuses all three from
-- the browser, an admin included.
create policy exchange_rates_read on public.exchange_rates for select
  using (public.has_access('analytics') or public.has_access('company'));

grant select on public.exchange_rates to authenticated;

-- Add a rate, correct one, or put one away. Correcting one is meant to be
-- ordinary: it is how a mistyped figure is fixed everywhere at once.
create or replace function public.save_exchange_rate(p jsonb)
returns uuid
language plpgsql security definer set search_path = public
as $$
declare
  v_id    uuid := public._uuid(p ->> 'id');
  v_from  date;
  v_rate  numeric(14,4);
  v_note  text := btrim(coalesce(p ->> 'note', ''));
  v_notif text := btrim(coalesce(p ->> 'notification', ''));
  v_old   public.exchange_rates;
begin
  if not public.has_access('company') then
    perform public._fail(403, 'You do not have access to the company profile.');
  end if;

  if v_id is not null then
    select * into v_old from public.exchange_rates where id = v_id and deleted_at is null for update;
    if not found then perform public._fail(404, 'That rate is no longer on the list.'); end if;
  end if;

  -- Putting one away is a separate errand and asks for nothing else.
  if coalesce((p ->> 'remove')::boolean, false) then
    if v_id is null then perform public._fail(400, 'Say which rate to remove.'); end if;
    update public.exchange_rates set deleted_at = now(), updated_at = now() where id = v_id;
    perform public._audit('Exchange rate removed', 'exchange_rate', v_id::text,
      to_char(v_old.effective_from, 'DD/MM/YYYY'), to_jsonb(v_old), null);
    return v_id;
  end if;

  begin
    v_from := (p ->> 'effectiveFrom')::date;
  exception when others then
    perform public._fail(400, 'That is not a date the console can read.');
  end;
  if v_from is null then perform public._fail(400, 'A rate needs the date it takes effect from.'); end if;
  -- A rate for a date nobody has reached yet is a typo far more often than it
  -- is a plan, and a wrong one here moves every figure that leans on it.
  if v_from > (public.ist_today() + interval '60 days')::date then
    perform public._fail(400, 'That date is more than two months ahead. Check it.');
  end if;
  if v_from < date '2015-01-01' then
    perform public._fail(400, 'That date is before this console holds any sales. Check it.');
  end if;

  v_rate := public._num(p ->> 'usdRate', 'Rate');
  if v_rate <= 0 then perform public._fail(400, 'A rate has to be more than nothing.'); end if;
  -- Not a judgement about the rupee: a guard against a decimal point in the
  -- wrong place, which is the mistake this screen can actually make.
  if v_rate < 10 or v_rate > 500 then
    perform public._fail(400, 'That rate is not rupees per US dollar. Check the decimal point.');
  end if;

  if exists (select 1 from public.exchange_rates r
             where r.effective_from = v_from and r.deleted_at is null
               and (v_id is null or r.id <> v_id)) then
    perform public._fail(409, 'There is already a rate taking effect on that date. Change that one instead.');
  end if;

  if length(v_notif) > 40 then perform public._fail(400, 'A notification number is 40 characters at most.'); end if;
  if length(v_note) > 200 then perform public._fail(400, 'A note here is 200 characters at most.'); end if;

  if v_id is null then
    insert into public.exchange_rates (effective_from, usd_rate, notification, note, created_by)
    values (v_from, v_rate, v_notif, v_note, auth.uid()) returning id into v_id;
    perform public._audit('Exchange rate added', 'exchange_rate', v_id::text,
      to_char(v_from, 'DD/MM/YYYY'), null,
      jsonb_build_object('effectiveFrom', v_from, 'usdRate', v_rate, 'notification', v_notif));
  else
    update public.exchange_rates
      set effective_from = v_from, usd_rate = v_rate, notification = v_notif, note = v_note, updated_at = now()
      where id = v_id;
    perform public._audit('Exchange rate changed', 'exchange_rate', v_id::text,
      to_char(v_from, 'DD/MM/YYYY'), to_jsonb(v_old),
      jsonb_build_object('effectiveFrom', v_from, 'usdRate', v_rate, 'notification', v_notif));
  end if;
  return v_id;
end;
$$;

revoke all on function public.save_exchange_rate(jsonb) from anon, public;
grant execute on function public.save_exchange_rate(jsonb) to authenticated;

insert into public.app_schema_migrations (id, name) values (57, '057_a_rate_for_the_date')
on conflict (id) do nothing;

commit;
