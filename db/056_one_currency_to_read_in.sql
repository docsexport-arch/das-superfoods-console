-- 056 — one currency to read in (2026-12-21)
--
-- The owner: "export market value in dollars, and our some client do payment
-- on INR, so give me idea for what to do, generally as in export department
-- i need value in USD, for sales part. so how you convert value from INR to
-- USD".
--
-- This is already live on the export desk, not a hypothetical. Pareli
-- Business House is an EXPORT buyer billed in rupees — ₹42,71,775 on one
-- proforma — while every other export buyer is billed in dollars. Ranked
-- side by side without converting, Pareli's 4,271,775 towers over
-- Monteagle's 209,683 and the chart says the wrong thing about who matters.
-- Converted, Pareli is roughly $51,000 and sits fourth.
--
-- The rule this migration serves: A DOCUMENT NEVER CHANGES CURRENCY. What
-- was invoiced in rupees stays a rupee invoice for ever. Converting is a way
-- of READING the sales, never a rewrite, so nothing here touches a total.
--
-- Two things are added, and both are rates a person types:
--
-- 1. proformas.exchange_rate — the same box the invoice has had since the
--    beginning (shipments.exchange_rate), meaning rupees per one unit of the
--    document's currency. An order can then be read in either currency the
--    same way an invoice can. 0 means "nobody has said", which is not the
--    same as 1.
--
-- 2. company_profile.usd_rate — ONE standing working rate the owner keeps,
--    used only where a document carries no rate of its own. It exists so the
--    dollar view works from day one instead of being blank; every figure it
--    touches is counted and reported on screen as an estimate rather than
--    passed off as the real thing.
--
-- What is deliberately NOT here: a live rate from the internet. If analytics
-- converted at today's rate, last March's figure would read differently
-- every morning, would never match the shipping bill, the bank advice or the
-- books, and no one could ever reconcile the page to the paper.

begin;

alter table public.proformas add column if not exists exchange_rate numeric(14,4) not null default 0;
alter table public.company_profile add column if not exists usd_rate numeric(14,4) not null default 0;

comment on column public.proformas.exchange_rate is
  'Rupees per one unit of this proforma''s currency, as the desk typed it — the same meaning as shipments.exchange_rate. 0 means no rate was given, which is not the same as 1. Only ever read to show the order in another currency; the proforma''s own totals are untouched.';

comment on column public.company_profile.usd_rate is
  'The standing working rate, rupees per US dollar, kept by the owner. Used only where a document carries no rate of its own, and every figure it touches is reported on screen as an estimate.';

-- A rupee document is its own rate by definition: one rupee is one rupee.
-- This is a fact, not a guess, so it is safe to fill in.
update public.proformas set exchange_rate = 1
where exchange_rate = 0 and currency = 'INR' and deleted_at is null;

-- save_proforma learns the key, on the db/021 rule: a save that does not
-- carry it leaves the value alone, so an older screen cannot wipe a rate.
do $do$
declare src text := pg_get_functiondef('public.save_proforma(jsonb)'::regprocedure); out text;
  a1 text := E'      tax_rate = v_rate, tax_amount = v_tax,';
  b1 text := E'      tax_rate = v_rate, tax_amount = v_tax,\n      exchange_rate = case when p ? ''exchangeRate'' then public._num(p ->> ''exchangeRate'', ''Exchange rate'') else exchange_rate end,';
  a2 text := E'    total_boxes, total_value, taxable_value, tax_rate, tax_amount, charges, charges_total, grand_total, items, created_by)';
  b2 text := E'    total_boxes, total_value, taxable_value, tax_rate, tax_amount, charges, charges_total, grand_total, items, exchange_rate, created_by)';
  a3 text := E'    case when v_intl then v_total else v_taxable + v_tax end + v_extra, v_items, auth.uid())';
  b3 text := E'    case when v_intl then v_total else v_taxable + v_tax end + v_extra, v_items,\n    case when p ? ''exchangeRate'' then public._num(p ->> ''exchangeRate'', ''Exchange rate'') else 0 end, auth.uid())';
begin
  if position(a1 in src) = 0 then raise exception 'anchor 1 not found'; end if;
  if position(a2 in src) = 0 then raise exception 'anchor 2 not found'; end if;
  if position(a3 in src) = 0 then raise exception 'anchor 3 not found'; end if;
  out := replace(replace(replace(src, a1, b1), a2, b2), a3, b3);
  execute out;
end $do$;

-- save_company learns the standing rate, same rule.
do $do$
declare src text := pg_get_functiondef('public.save_company(jsonb)'::regprocedure); out text;
  a1 text := E'    gst_no = coalesce(p ->> ''gstNo'', ''''), iec_code = coalesce(p ->> ''iecCode'', ''''),';
  b1 text := E'    gst_no = coalesce(p ->> ''gstNo'', ''''), iec_code = coalesce(p ->> ''iecCode'', ''''),\n    usd_rate = case when p ? ''usdRate'' then coalesce(nullif(btrim(p ->> ''usdRate''), '''')::numeric, 0) else usd_rate end,';
begin
  if position(a1 in src) = 0 then raise exception 'anchor 4 not found'; end if;
  out := replace(src, a1, b1);
  execute out;
end $do$;

insert into public.app_schema_migrations (id, name) values (56, '056_one_currency_to_read_in')
on conflict (id) do nothing;

commit;
