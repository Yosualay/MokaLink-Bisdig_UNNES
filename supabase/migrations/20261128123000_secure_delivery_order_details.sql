create index if not exists orders_delivery_feed_idx
  on public.orders (fulfillment, status, delivery_driver_id, created_at desc);

create or replace function public.current_user_can_read_order(p_order_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.orders
    where orders.id = p_order_id
      and (
        orders.user_id = (select auth.uid())
        or exists (
          select 1
          from public.order_items
          join public.business_owners on business_owners.business_id = order_items.business_id
          where order_items.order_id = orders.id
            and business_owners.user_id = (select auth.uid())
        )
        or orders.delivery_driver_id = (select auth.uid())
      )
  );
$$;

create or replace function public.current_user_can_read_order_item(
  p_order_id uuid,
  p_business_id text
)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.orders
    where orders.id = p_order_id
      and (
        orders.user_id = (select auth.uid())
        or exists (
          select 1
          from public.business_owners
          where business_owners.business_id = p_business_id
            and business_owners.user_id = (select auth.uid())
        )
        or orders.delivery_driver_id = (select auth.uid())
      )
  );
$$;

create or replace function public.list_available_delivery_orders()
returns table (
  id uuid,
  order_number text,
  total integer,
  created_at timestamptz,
  business_names text,
  item_summary text
)
language sql
stable
security definer
set search_path = ''
as $$
  select
    orders.id,
    orders.order_number,
    orders.total,
    orders.created_at,
    string_agg(distinct order_items.business_name, ', '),
    string_agg(order_items.product_name || ' × ' || order_items.quantity::text, ', ')
  from public.orders
  join public.order_items on order_items.order_id = orders.id
  where orders.delivery_driver_id is null
    and orders.fulfillment = 'Antar'
    and orders.status = 'Siap diambil'
    and exists (
      select 1
      from public.delivery_drivers
      where delivery_drivers.user_id = (select auth.uid())
        and delivery_drivers.is_available
    )
  group by orders.id
  order by orders.created_at desc;
$$;

revoke all on function public.list_available_delivery_orders() from public, anon;
grant execute on function public.list_available_delivery_orders() to authenticated;
