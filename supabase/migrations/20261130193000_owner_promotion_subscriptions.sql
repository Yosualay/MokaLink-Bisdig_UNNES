create table if not exists public.business_subscriptions (
  id uuid primary key default gen_random_uuid(),
  business_id text not null references public.businesses (id) on delete cascade,
  plan_id text not null check (plan_id in ('boost_10k', 'boost_25k')),
  price_amount integer not null check (
    (plan_id = 'boost_10k' and price_amount = 10000)
    or (plan_id = 'boost_25k' and price_amount = 25000)
  ),
  promoted_product_ids text[] not null default '{}',
  status text not null default 'pending'
    check (status in ('pending', 'active', 'expired', 'rejected')),
  requested_at timestamptz not null default now(),
  starts_at timestamptz,
  expires_at timestamptz,
  constraint business_subscriptions_product_limit_check check (
    (plan_id = 'boost_10k' and cardinality(promoted_product_ids) = 1)
    or (plan_id = 'boost_25k' and cardinality(promoted_product_ids) between 1 and 3)
  ),
  constraint business_subscriptions_active_dates_check check (
    status <> 'active' or (
      starts_at is not null
      and expires_at is not null
      and expires_at > starts_at
    )
  )
);

create unique index if not exists business_subscriptions_one_pending_per_business_idx
  on public.business_subscriptions (business_id)
  where status = 'pending';

create index if not exists business_subscriptions_active_business_idx
  on public.business_subscriptions (business_id, expires_at desc)
  where status = 'active';

alter table public.business_subscriptions enable row level security;

drop policy if exists "Public can read active business promotions" on public.business_subscriptions;
create policy "Public can read active business promotions"
on public.business_subscriptions for select to anon, authenticated
using (
  status = 'active'
  and starts_at <= now()
  and expires_at > now()
);

drop policy if exists "Owners can read their business subscriptions" on public.business_subscriptions;
create policy "Owners can read their business subscriptions"
on public.business_subscriptions for select to authenticated
using (
  exists (
    select 1
    from public.business_owners
    where business_owners.business_id = business_subscriptions.business_id
      and business_owners.user_id = (select auth.uid())
  )
);

drop policy if exists "Owners can request business promotions" on public.business_subscriptions;
create policy "Owners can request business promotions"
on public.business_subscriptions for insert to authenticated
with check (
  status = 'pending'
  and starts_at is null
  and expires_at is null
  and cardinality(promoted_product_ids) = (
    select count(distinct selected.product_id)
    from unnest(promoted_product_ids) as selected(product_id)
  )
  and not exists (
    select 1
    from unnest(promoted_product_ids) as selected(product_id)
    where not exists (
      select 1
      from public.products
      where products.business_id = business_subscriptions.business_id
        and products.id = selected.product_id
    )
  )
  and exists (
    select 1
    from public.business_owners
    where business_owners.business_id = business_subscriptions.business_id
      and business_owners.user_id = (select auth.uid())
  )
);

grant select on public.business_subscriptions to anon, authenticated;
grant insert on public.business_subscriptions to authenticated;
revoke update, delete on public.business_subscriptions from anon, authenticated;

do $$
begin
  if exists (
    select 1
    from pg_catalog.pg_publication
    where pubname = 'supabase_realtime'
  ) and not exists (
    select 1
    from pg_catalog.pg_publication_tables
    where pubname = 'supabase_realtime'
      and schemaname = 'public'
      and tablename = 'business_subscriptions'
  ) then
    execute 'alter publication supabase_realtime add table public.business_subscriptions';
  end if;
end;
$$;
