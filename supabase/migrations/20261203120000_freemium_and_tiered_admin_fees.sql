alter table public.orders
  add column if not exists admin_fee_base integer not null default 0,
  add column if not exists admin_fee_rate_bps integer not null default 0,
  add column if not exists admin_fee integer not null default 0;

alter table public.orders
  drop constraint if exists orders_admin_fee_check;

alter table public.orders
  add constraint orders_admin_fee_check check (
    (
      admin_fee_base = 0
      and admin_fee_rate_bps = 0
      and admin_fee = 0
    )
    or (
      admin_fee_base > 0
      and (
        (admin_fee_base <= 50000 and admin_fee_rate_bps = 800)
        or (admin_fee_base between 50001 and 100000 and admin_fee_rate_bps = 600)
        or (admin_fee_base between 100001 and 200000 and admin_fee_rate_bps = 400)
        or (admin_fee_base > 200000 and admin_fee_rate_bps = 300)
      )
      and admin_fee = round(admin_fee_base::numeric * admin_fee_rate_bps / 10000)::integer
    )
  );

alter table public.business_subscriptions
  drop constraint if exists business_subscriptions_plan_id_check,
  drop constraint if exists business_subscriptions_price_amount_check,
  drop constraint if exists business_subscriptions_product_limit_check,
  drop constraint if exists business_subscriptions_active_dates_check;

alter table public.business_subscriptions
  add constraint business_subscriptions_plan_id_check
    check (plan_id in ('freemium', 'boost_10k', 'boost_25k')),
  add constraint business_subscriptions_price_amount_check check (
    (plan_id = 'freemium' and price_amount = 0)
    or (plan_id = 'boost_10k' and price_amount = 10000)
    or (plan_id = 'boost_25k' and price_amount = 25000)
  ),
  add constraint business_subscriptions_product_limit_check check (
    (plan_id = 'freemium' and cardinality(promoted_product_ids) = 0)
    or (plan_id = 'boost_10k' and cardinality(promoted_product_ids) = 1)
    or (plan_id = 'boost_25k' and cardinality(promoted_product_ids) between 1 and 3)
  ),
  add constraint business_subscriptions_active_dates_check check (
    (
      plan_id = 'freemium'
      and (
        (status = 'active' and starts_at is not null and expires_at is null)
        or (status <> 'active' and starts_at is null and expires_at is null)
      )
    )
    or (
      plan_id <> 'freemium'
      and (
        status <> 'active'
        or (starts_at is not null and expires_at is not null and expires_at > starts_at)
      )
    )
  );

create unique index if not exists business_subscriptions_one_active_freemium_per_business_idx
  on public.business_subscriptions (business_id)
  where plan_id = 'freemium' and status = 'active';

drop policy if exists "Public can read active business promotions" on public.business_subscriptions;
create policy "Public can read active business promotions"
on public.business_subscriptions for select to anon, authenticated
using (
  status = 'active'
  and starts_at <= now()
  and (
    (plan_id = 'freemium' and expires_at is null)
    or (plan_id <> 'freemium' and expires_at > now())
  )
);

create or replace function public.activate_freemium_subscription(p_business_id text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid := (select auth.uid());
begin
  if v_user_id is null then
    raise exception using errcode = '28000', message = 'Silakan masuk untuk mengaktifkan Freemium.';
  end if;

  if not exists (
    select 1
    from public.business_owners
    where business_id = p_business_id
      and user_id = v_user_id
  ) then
    raise exception using errcode = '42501', message = 'Anda tidak memiliki akses ke UMKM ini.';
  end if;

  insert into public.business_subscriptions (
    business_id,
    plan_id,
    price_amount,
    promoted_product_ids,
    status,
    starts_at,
    expires_at
  )
  values (
    p_business_id,
    'freemium',
    0,
    '{}',
    'active',
    now(),
    null
  )
  on conflict (business_id)
    where plan_id = 'freemium' and status = 'active'
  do nothing;
end;
$$;

revoke all on function public.activate_freemium_subscription(text) from public, anon;
grant execute on function public.activate_freemium_subscription(text) to authenticated;

create or replace function public.create_customer_order(
  p_buyer_name text,
  p_phone text,
  p_address text,
  p_fulfillment text,
  p_payment_method text,
  p_pickup_time text,
  p_note text,
  p_promo_code text,
  p_items jsonb
)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid := (select auth.uid());
  v_order_id uuid;
  v_order_number text;
  v_item jsonb;
  v_business_id text;
  v_product_id text;
  v_quantity integer;
  v_unit_price integer;
  v_product_name text;
  v_business_name text;
  v_business_category text;
  v_subtotal integer := 0;
  v_admin_fee_base integer := 0;
  v_admin_fee_rate_bps integer := 0;
  v_admin_fee integer := 0;
  v_delivery_fee integer;
  v_discount integer := 0;
  v_total integer;
begin
  if v_user_id is null then
    raise exception using errcode = '28000', message = 'Silakan masuk sebelum membuat pesanan.';
  end if;

  if nullif(trim(p_buyer_name), '') is null
    or length(trim(p_buyer_name)) > 120
    or nullif(trim(p_phone), '') is null
    or length(trim(p_phone)) > 40 then
    raise exception using errcode = '22023', message = 'Nama dan nomor telepon wajib diisi.';
  end if;

  if p_fulfillment is null or p_fulfillment not in ('Antar', 'Ambil sendiri')
    or p_payment_method is null or p_payment_method not in ('QRIS', 'Tunai', 'E-Wallet')
    or p_pickup_time is null or p_pickup_time not in ('now', 'later') then
    raise exception using errcode = '22023', message = 'Pilihan pesanan tidak valid.';
  end if;

  if p_fulfillment = 'Antar' and nullif(trim(p_address), '') is null then
    raise exception using errcode = '22023', message = 'Alamat pengantaran wajib diisi.';
  end if;

  if p_address is not null and length(p_address) > 500
    or p_note is not null and length(p_note) > 1000 then
    raise exception using errcode = '22023', message = 'Alamat atau catatan terlalu panjang.';
  end if;

  if p_items is null or jsonb_typeof(p_items) is distinct from 'array' then
    raise exception using errcode = '22023', message = 'Keranjang pesanan tidak valid.';
  end if;
  if jsonb_array_length(p_items) not between 1 and 50 then
    raise exception using errcode = '22023', message = 'Keranjang pesanan tidak valid.';
  end if;

  for v_item in select value from pg_catalog.jsonb_array_elements(p_items)
  loop
    if jsonb_typeof(v_item) is distinct from 'object' then
      raise exception using errcode = '22023', message = 'Item pesanan tidak valid.';
    end if;

    v_business_id := nullif(v_item ->> 'business_id', '');
    v_product_id := nullif(v_item ->> 'product_id', '');
    begin
      v_quantity := (v_item ->> 'quantity')::integer;
    exception when others then
      raise exception using errcode = '22023', message = 'Jumlah produk tidak valid.';
    end;

    if v_business_id is null or v_product_id is null
      or v_quantity is null or v_quantity not between 1 and 99 then
      raise exception using errcode = '22023', message = 'Item atau jumlah pesanan tidak valid.';
    end if;

    select products.price, products.name, businesses.name, businesses.category
    into v_unit_price, v_product_name, v_business_name, v_business_category
    from public.products
    join public.businesses on businesses.id = products.business_id
    where products.business_id = v_business_id
      and products.id = v_product_id;

    if not found then
      raise exception using errcode = '22023', message = 'Produk tidak ditemukan atau sudah tidak tersedia.';
    end if;

    v_subtotal := v_subtotal + (v_unit_price * v_quantity);
    if v_business_category in ('Makanan', 'Minuman') then
      v_admin_fee_base := v_admin_fee_base + (v_unit_price * v_quantity);
    end if;
  end loop;

  v_admin_fee_rate_bps := case
    when v_admin_fee_base = 0 then 0
    when v_admin_fee_base <= 50000 then 800
    when v_admin_fee_base <= 100000 then 600
    when v_admin_fee_base <= 200000 then 400
    else 300
  end;
  v_admin_fee := round(v_admin_fee_base::numeric * v_admin_fee_rate_bps / 10000)::integer;
  v_delivery_fee := case when p_fulfillment = 'Antar' then 4000 else 0 end;
  if upper(trim(coalesce(p_promo_code, ''))) = 'MAHASISWA' then
    v_discount := least(2000, v_subtotal);
  end if;
  v_total := v_subtotal + v_admin_fee + v_delivery_fee - v_discount;

  insert into public.profiles (id, full_name, phone, address)
  values (
    v_user_id,
    trim(p_buyer_name),
    trim(p_phone),
    coalesce(trim(p_address), '')
  )
  on conflict (id) do update
  set full_name = excluded.full_name,
      phone = excluded.phone,
      address = excluded.address;

  insert into public.orders (
    user_id,
    buyer_name,
    phone,
    address,
    fulfillment,
    payment_method,
    pickup_time,
    note,
    subtotal,
    admin_fee_base,
    admin_fee_rate_bps,
    admin_fee,
    delivery_fee,
    discount,
    total
  )
  values (
    v_user_id,
    trim(p_buyer_name),
    trim(p_phone),
    coalesce(trim(p_address), ''),
    p_fulfillment,
    p_payment_method,
    p_pickup_time,
    coalesce(trim(p_note), ''),
    v_subtotal,
    v_admin_fee_base,
    v_admin_fee_rate_bps,
    v_admin_fee,
    v_delivery_fee,
    v_discount,
    v_total
  )
  returning id, order_number into v_order_id, v_order_number;

  for v_item in select value from pg_catalog.jsonb_array_elements(p_items)
  loop
    v_business_id := v_item ->> 'business_id';
    v_product_id := v_item ->> 'product_id';
    v_quantity := (v_item ->> 'quantity')::integer;

    select products.price, products.name, businesses.name
    into v_unit_price, v_product_name, v_business_name
    from public.products
    join public.businesses on businesses.id = products.business_id
    where products.business_id = v_business_id
      and products.id = v_product_id;

    insert into public.order_items (
      order_id,
      business_id,
      product_id,
      business_name,
      product_name,
      unit_price,
      quantity
    )
    values (
      v_order_id,
      v_business_id,
      v_product_id,
      v_business_name,
      v_product_name,
      v_unit_price,
      v_quantity
    );
  end loop;

  return v_order_number;
end;
$$;

revoke all on function public.create_customer_order(text, text, text, text, text, text, text, text, jsonb)
  from public, anon;
grant execute on function public.create_customer_order(text, text, text, text, text, text, text, text, jsonb)
  to authenticated;
