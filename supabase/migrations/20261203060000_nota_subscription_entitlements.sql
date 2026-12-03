begin;

create table if not exists public.subscriptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  stripe_customer_id text,
  stripe_subscription_id text not null unique,
  plan_interval text not null check (plan_interval in ('month', 'year')),
  status text not null,
  current_period_start timestamptz,
  current_period_end timestamptz,
  cancel_at_period_end boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists subscriptions_user_period_idx
  on public.subscriptions (user_id, current_period_end desc);

alter table public.subscriptions enable row level security;
revoke all on public.subscriptions from anon, authenticated;
grant select on public.subscriptions to authenticated;
grant all on public.subscriptions to service_role;

drop policy if exists subscriptions_select_own_or_admin on public.subscriptions;
create policy subscriptions_select_own_or_admin
  on public.subscriptions for select to authenticated
  using (
    user_id = (select auth.uid())
    or ((select auth.jwt() -> 'app_metadata' ->> 'role') = 'admin')
  );

create or replace function public.current_user_has_pro_subscription()
returns boolean
language sql
stable
security definer
set search_path = ''
as $function$
  select
    coalesce((select auth.jwt() -> 'app_metadata' ->> 'tier') = 'premium', false)
    or exists (
      select 1
      from public.subscriptions as s
      where s.user_id = (select auth.uid())
        and s.status in ('active', 'trialing', 'past_due')
        and s.current_period_end > now()
    );
$function$;

revoke all on function public.current_user_has_pro_subscription() from public, anon;
grant execute on function public.current_user_has_pro_subscription() to authenticated, service_role;

create or replace function public.monthly_usage_window(p_at timestamptz default now())
returns table (starts_at timestamptz, ends_at timestamptz)
language sql
stable
set search_path = ''
as $function$
  select
    date_trunc('month', timezone('Asia/Jakarta', p_at)) at time zone 'Asia/Jakarta',
    (date_trunc('month', timezone('Asia/Jakarta', p_at)) + interval '1 month') at time zone 'Asia/Jakarta';
$function$;

revoke all on function public.monthly_usage_window(timestamptz) from public, anon, authenticated;
grant execute on function public.monthly_usage_window(timestamptz) to service_role;

create or replace function public.current_user_month_transaction_count()
returns bigint
language sql
stable
security definer
set search_path = ''
as $function$
  select count(*)
  from public.transactions as t
  cross join public.monthly_usage_window(now()) as usage_window
  where t.user_id = (select auth.uid())
    and t.created_at >= usage_window.starts_at
    and t.created_at < usage_window.ends_at;
$function$;

revoke all on function public.current_user_month_transaction_count() from public, anon;
grant execute on function public.current_user_month_transaction_count() to authenticated, service_role;

create or replace function public.current_user_month_receipt_count()
returns bigint
language sql
stable
security definer
set search_path = ''
as $function$
  select count(*)
  from public.transactions as t
  cross join public.monthly_usage_window(now()) as usage_window
  where t.user_id = (select auth.uid())
    and t.receipt_path is not null
    and t.created_at >= usage_window.starts_at
    and t.created_at < usage_window.ends_at;
$function$;

revoke all on function public.current_user_month_receipt_count() from public, anon;
grant execute on function public.current_user_month_receipt_count() to authenticated, service_role;

create or replace function public.enforce_transaction_entitlements()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
declare
  period_start timestamptz;
  period_end timestamptz;
  transaction_total bigint;
  receipt_total bigint;
begin
  new.created_at := now();

  if (select auth.uid()) is null then
    return new;
  end if;

  if new.user_id <> (select auth.uid()) then
    raise exception 'Transaction owner does not match the authenticated user.' using errcode = '42501';
  end if;

  if (select auth.jwt() -> 'app_metadata' ->> 'role') = 'admin'
     or (select public.current_user_has_pro_subscription()) then
    return new;
  end if;

  select starts_at, ends_at
    into period_start, period_end
    from public.monthly_usage_window(now());

  perform pg_advisory_xact_lock(hashtextextended(new.user_id::text || period_start::text, 0));

  select count(*)
    into transaction_total
    from public.transactions as t
    where t.user_id = new.user_id
      and t.created_at >= period_start
      and t.created_at < period_end;

  if transaction_total >= 10 then
    raise exception 'The free plan allows 10 transactions per calendar month.' using errcode = '42501';
  end if;

  if new.receipt_path is not null then
    select count(*)
      into receipt_total
      from public.transactions as t
      where t.user_id = new.user_id
        and t.receipt_path is not null
        and t.created_at >= period_start
        and t.created_at < period_end;

    if receipt_total >= 3 then
      raise exception 'The free plan allows 3 receipts per calendar month.' using errcode = '42501';
    end if;
  end if;

  return new;
end;
$function$;

revoke all on function public.enforce_transaction_entitlements() from public, anon, authenticated;

drop trigger if exists transactions_enforce_entitlements on public.transactions;
create trigger transactions_enforce_entitlements
  before insert on public.transactions
  for each row execute function public.enforce_transaction_entitlements();

drop policy if exists transactions_insert_owner_tier on public.transactions;
create policy transactions_insert_owner_tier
  on public.transactions for insert to authenticated
  with check (
    user_id = (select auth.uid())
    and (
      ((select auth.jwt() -> 'app_metadata' ->> 'role') = 'admin')
      or (select public.current_user_has_pro_subscription())
      or (select public.current_user_month_transaction_count()) < 10
    )
    and (
      receipt_path is null
      or ((select auth.jwt() -> 'app_metadata' ->> 'role') = 'admin')
      or (select public.current_user_has_pro_subscription())
      or (select public.current_user_month_receipt_count()) < 3
    )
  );

drop policy if exists receipt_insert_owner on storage.objects;
create policy receipt_insert_owner
  on storage.objects for insert to authenticated
  with check (
    bucket_id = 'transaction-receipts'
    and (storage.foldername(name))[1] = (select auth.uid())::text
    and (
      ((select auth.jwt() -> 'app_metadata' ->> 'role') = 'admin')
      or (select public.current_user_has_pro_subscription())
      or (select public.current_user_month_receipt_count()) < 3
    )
  );

commit;
