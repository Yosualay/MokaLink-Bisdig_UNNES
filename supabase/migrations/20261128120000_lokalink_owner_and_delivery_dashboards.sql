alter table public.businesses
  add column if not exists whatsapp_number text not null default '';

update public.businesses
set whatsapp_number = business_owners.contact_phone
from public.business_owners
where business_owners.business_id = businesses.id
  and businesses.whatsapp_number = '';

alter table public.orders
  add column if not exists delivery_driver_id uuid,
  add column if not exists delivery_status text not null default 'Menunggu kurir';

do $$
begin
  if not exists (
    select 1
    from pg_catalog.pg_constraint
    where conname = 'orders_delivery_driver_id_fkey'
      and conrelid = 'public.orders'::regclass
  ) then
    alter table public.orders
      add constraint orders_delivery_driver_id_fkey
      foreign key (delivery_driver_id) references auth.users (id) on delete set null;
  end if;

  if not exists (
    select 1
    from pg_catalog.pg_constraint
    where conname = 'orders_delivery_status_check'
      and conrelid = 'public.orders'::regclass
  ) then
    alter table public.orders
      add constraint orders_delivery_status_check
      check (delivery_status in ('Menunggu kurir', 'Dalam perjalanan', 'Terkirim'));
  end if;
end;
$$;

create table if not exists public.delivery_drivers (
  user_id uuid primary key references auth.users (id) on delete cascade,
  full_name text not null,
  phone text not null,
  vehicle text not null,
  is_available boolean not null default true,
  created_at timestamptz not null default now()
);

alter table public.delivery_drivers enable row level security;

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
        or exists (
          select 1
          from public.delivery_drivers
          where delivery_drivers.user_id = (select auth.uid())
            and (
              orders.delivery_driver_id = delivery_drivers.user_id
              or (
                delivery_drivers.is_available
                and orders.delivery_driver_id is null
                and orders.fulfillment = 'Antar'
                and orders.status = 'Siap diambil'
              )
            )
        )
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
        or exists (
          select 1
          from public.delivery_drivers
          where delivery_drivers.user_id = (select auth.uid())
            and (
              orders.delivery_driver_id = delivery_drivers.user_id
              or (
                delivery_drivers.is_available
                and orders.delivery_driver_id is null
                and orders.fulfillment = 'Antar'
                and orders.status = 'Siap diambil'
              )
            )
        )
      )
  );
$$;

drop policy if exists "Drivers can read their registration" on public.delivery_drivers;
create policy "Drivers can read their registration"
on public.delivery_drivers for select to authenticated
using ((select auth.uid()) = user_id);

drop policy if exists "Owners can read orders for their businesses" on public.orders;
drop policy if exists "Drivers can read available or assigned deliveries" on public.orders;
drop policy if exists "Customers can read their orders" on public.orders;
create policy "Users can read orders they participate in"
on public.orders for select to authenticated
using (public.current_user_can_read_order(id));

drop policy if exists "Customers can read their order items" on public.order_items;
drop policy if exists "Owners can read their business order items" on public.order_items;
create policy "Users can read items for accessible orders"
on public.order_items for select to authenticated
using (public.current_user_can_read_order_item(order_id, business_id));

drop policy if exists "Owners can update their businesses" on public.businesses;
create policy "Owners can update their businesses"
on public.businesses for update to authenticated
using (
  exists (
    select 1
    from public.business_owners
    where business_owners.business_id = businesses.id
      and business_owners.user_id = (select auth.uid())
  )
)
with check (
  exists (
    select 1
    from public.business_owners
    where business_owners.business_id = businesses.id
      and business_owners.user_id = (select auth.uid())
  )
);

drop policy if exists "Owners can insert products for their businesses" on public.products;
create policy "Owners can insert products for their businesses"
on public.products for insert to authenticated
with check (
  exists (
    select 1
    from public.business_owners
    where business_owners.business_id = products.business_id
      and business_owners.user_id = (select auth.uid())
  )
);

drop policy if exists "Owners can update products for their businesses" on public.products;
create policy "Owners can update products for their businesses"
on public.products for update to authenticated
using (
  exists (
    select 1
    from public.business_owners
    where business_owners.business_id = products.business_id
      and business_owners.user_id = (select auth.uid())
  )
)
with check (
  exists (
    select 1
    from public.business_owners
    where business_owners.business_id = products.business_id
      and business_owners.user_id = (select auth.uid())
  )
);

drop policy if exists "Owners can delete products for their businesses" on public.products;
create policy "Owners can delete products for their businesses"
on public.products for delete to authenticated
using (
  exists (
    select 1
    from public.business_owners
    where business_owners.business_id = products.business_id
      and business_owners.user_id = (select auth.uid())
  )
);

grant select on public.delivery_drivers to authenticated;
grant insert, update, delete on public.products to authenticated;
grant update on public.businesses to authenticated;

create or replace function public.refresh_business_starting_price()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_business_id text := coalesce(new.business_id, old.business_id);
begin
  update public.businesses
  set starting_price = coalesce(
    (select min(price) from public.products where business_id = v_business_id),
    0
  )
  where id = v_business_id;
  return coalesce(new, old);
end;
$$;

drop trigger if exists products_refresh_starting_price on public.products;
create trigger products_refresh_starting_price
after insert or update or delete on public.products
for each row execute function public.refresh_business_starting_price();

create or replace function public.get_business_whatsapp(p_business_id text)
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select business_owners.contact_phone
  from public.business_owners
  join public.businesses on businesses.id = business_owners.business_id
  where businesses.id = p_business_id
    and businesses.is_active;
$$;

revoke all on function public.get_business_whatsapp(text) from public;
grant execute on function public.get_business_whatsapp(text) to anon, authenticated;

create or replace function public.register_delivery_driver(
  p_full_name text,
  p_phone text,
  p_vehicle text
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid := (select auth.uid());
begin
  if v_user_id is null then
    raise exception using errcode = '28000', message = 'Silakan masuk sebelum mendaftar sebagai kurir.';
  end if;
  if nullif(trim(p_full_name), '') is null or length(trim(p_full_name)) > 120
    or nullif(trim(p_phone), '') is null or length(trim(p_phone)) > 40
    or p_vehicle is null or p_vehicle not in ('Motor', 'Sepeda', 'Mobil') then
    raise exception using errcode = '22023', message = 'Nama, nomor telepon, atau kendaraan tidak valid.';
  end if;

  insert into public.delivery_drivers (user_id, full_name, phone, vehicle)
  values (v_user_id, trim(p_full_name), trim(p_phone), p_vehicle)
  on conflict (user_id) do update
  set full_name = excluded.full_name,
      phone = excluded.phone,
      vehicle = excluded.vehicle;

  insert into public.profiles (id, full_name, phone)
  values (v_user_id, trim(p_full_name), trim(p_phone))
  on conflict (id) do update
  set full_name = excluded.full_name,
      phone = excluded.phone;
end;
$$;

create or replace function public.set_delivery_availability(p_is_available boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.delivery_drivers
  set is_available = p_is_available
  where user_id = (select auth.uid());
  if not found then
    raise exception using errcode = '22023', message = 'Daftarkan akun kurir terlebih dahulu.';
  end if;
end;
$$;

create or replace function public.claim_delivery_order(p_order_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid := (select auth.uid());
begin
  if not exists (
    select 1 from public.delivery_drivers
    where user_id = v_user_id and is_available
  ) then
    raise exception using errcode = '22023', message = 'Aktifkan status siap mengantar terlebih dahulu.';
  end if;

  update public.orders
  set delivery_driver_id = v_user_id,
      delivery_status = 'Dalam perjalanan'
  where id = p_order_id
    and delivery_driver_id is null
    and fulfillment = 'Antar'
    and status = 'Siap diambil';

  if not found then
    raise exception using errcode = '22023', message = 'Pesanan sudah diambil atau tidak tersedia.';
  end if;
end;
$$;

create or replace function public.complete_delivery_order(p_order_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.orders
  set status = 'Selesai',
      delivery_status = 'Terkirim'
  where id = p_order_id
    and delivery_driver_id = (select auth.uid())
    and status = 'Siap diambil'
    and delivery_status = 'Dalam perjalanan';

  if not found then
    raise exception using errcode = '22023', message = 'Pesanan tidak ditemukan atau belum siap diselesaikan.';
  end if;
end;
$$;

create or replace function public.update_business_order_status(
  p_order_id uuid,
  p_status text
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if p_status is null or p_status not in ('Diproses', 'Siap diambil', 'Dibatalkan') then
    raise exception using errcode = '22023', message = 'Status pesanan tidak valid.';
  end if;

  update public.orders
  set status = p_status
  where id = p_order_id
    and status in ('Dipesan', 'Diproses')
    and exists (
      select 1
      from public.order_items
      join public.business_owners on business_owners.business_id = order_items.business_id
      where order_items.order_id = orders.id
        and business_owners.user_id = (select auth.uid())
    );

  if not found then
    raise exception using errcode = '22023', message = 'Pesanan tidak ditemukan atau statusnya sudah berubah.';
  end if;
end;
$$;

revoke all on function public.refresh_business_starting_price() from public, anon, authenticated;
revoke all on function public.current_user_can_read_order(uuid) from public, anon;
revoke all on function public.current_user_can_read_order_item(uuid, text) from public, anon;
revoke all on function public.register_delivery_driver(text, text, text) from public, anon;
revoke all on function public.set_delivery_availability(boolean) from public, anon;
revoke all on function public.claim_delivery_order(uuid) from public, anon;
revoke all on function public.complete_delivery_order(uuid) from public, anon;
revoke all on function public.update_business_order_status(uuid, text) from public, anon;

grant execute on function public.register_delivery_driver(text, text, text) to authenticated;
grant execute on function public.current_user_can_read_order(uuid) to authenticated;
grant execute on function public.current_user_can_read_order_item(uuid, text) to authenticated;
grant execute on function public.set_delivery_availability(boolean) to authenticated;
grant execute on function public.claim_delivery_order(uuid) to authenticated;
grant execute on function public.complete_delivery_order(uuid) to authenticated;
grant execute on function public.update_business_order_status(uuid, text) to authenticated;
