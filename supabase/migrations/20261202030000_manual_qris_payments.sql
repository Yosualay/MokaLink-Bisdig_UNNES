alter table public.orders
  add column if not exists payment_status text not null default 'not_required'
    check (payment_status in ('not_required', 'awaiting_payment', 'pending_review', 'paid', 'rejected')),
  add column if not exists payment_proof_path text,
  add column if not exists payment_submitted_at timestamptz,
  add column if not exists payment_verified_at timestamptz;

create or replace function public.set_new_order_payment_status()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.payment_status := case
    when new.payment_method = 'QRIS' then 'awaiting_payment'
    else 'not_required'
  end;
  return new;
end;
$$;

drop trigger if exists set_new_order_payment_status on public.orders;
create trigger set_new_order_payment_status
before insert on public.orders
for each row execute function public.set_new_order_payment_status();

insert into storage.buckets (
  id,
  name,
  public,
  file_size_limit,
  allowed_mime_types
)
values (
  'lokalink-payment-proofs',
  'lokalink-payment-proofs',
  false,
  5242880,
  array['image/jpeg', 'image/png', 'image/webp']
)
on conflict (id) do update
set public = excluded.public,
    file_size_limit = excluded.file_size_limit,
    allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "Customers can upload their QRIS payment proofs" on storage.objects;
create policy "Customers can upload their QRIS payment proofs"
on storage.objects for insert to authenticated
with check (
  bucket_id = 'lokalink-payment-proofs'
  and (storage.foldername(name))[1] = (select auth.uid())::text
  and exists (
    select 1
    from public.orders
    where orders.id::text = (storage.foldername(name))[2]
      and orders.user_id = (select auth.uid())
      and orders.payment_method = 'QRIS'
      and orders.payment_status in ('awaiting_payment', 'rejected')
  )
);

drop policy if exists "Customers can view their QRIS payment proofs" on storage.objects;
create policy "Customers can view their QRIS payment proofs"
on storage.objects for select to authenticated
using (
  bucket_id = 'lokalink-payment-proofs'
  and (storage.foldername(name))[1] = (select auth.uid())::text
  and exists (
    select 1
    from public.orders
    where orders.id::text = (storage.foldername(name))[2]
      and orders.user_id = (select auth.uid())
  )
);

drop policy if exists "Customers can remove their unsubmitted QRIS payment proofs" on storage.objects;
create policy "Customers can remove their unsubmitted QRIS payment proofs"
on storage.objects for delete to authenticated
using (
  bucket_id = 'lokalink-payment-proofs'
  and (storage.foldername(name))[1] = (select auth.uid())::text
  and exists (
    select 1
    from public.orders
    where orders.id::text = (storage.foldername(name))[2]
      and orders.user_id = (select auth.uid())
      and orders.payment_status in ('awaiting_payment', 'rejected')
  )
);

create or replace function public.submit_customer_qris_payment_proof(
  p_order_id uuid,
  p_proof_path text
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
    raise exception using errcode = '28000', message = 'Silakan masuk untuk mengirim bukti pembayaran.';
  end if;

  if p_proof_path is null
    or (storage.foldername(p_proof_path))[1] <> v_user_id::text
    or (storage.foldername(p_proof_path))[2] <> p_order_id::text
    or not exists (
      select 1
      from storage.objects
      where bucket_id = 'lokalink-payment-proofs'
        and name = p_proof_path
    ) then
    raise exception using errcode = '22023', message = 'Bukti pembayaran tidak ditemukan atau tidak valid.';
  end if;

  update public.orders
  set payment_proof_path = p_proof_path,
      payment_status = 'pending_review',
      payment_submitted_at = now(),
      payment_verified_at = null
  where id = p_order_id
    and user_id = v_user_id
    and payment_method = 'QRIS'
    and payment_status in ('awaiting_payment', 'rejected');

  if not found then
    raise exception using errcode = '22023', message = 'Pesanan tidak ditemukan atau tidak dapat menerima bukti pembayaran.';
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
    and (
      p_status = 'Dibatalkan'
      or payment_method <> 'QRIS'
      or payment_status = 'paid'
    )
    and exists (
      select 1
      from public.order_items
      join public.business_owners on business_owners.business_id = order_items.business_id
      where order_items.order_id = orders.id
        and business_owners.user_id = (select auth.uid())
    );

  if not found then
    raise exception using errcode = '22023', message = 'Pesanan tidak ditemukan, belum lunas, atau statusnya sudah berubah.';
  end if;
end;
$$;

revoke all on function public.set_new_order_payment_status() from public, anon, authenticated;
revoke all on function public.submit_customer_qris_payment_proof(uuid, text) from public, anon;
grant execute on function public.submit_customer_qris_payment_proof(uuid, text) to authenticated;
revoke all on function public.update_business_order_status(uuid, text) from public, anon;
grant execute on function public.update_business_order_status(uuid, text) to authenticated;
