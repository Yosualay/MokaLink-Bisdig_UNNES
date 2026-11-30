alter table public.products
  add column if not exists image_path text;

insert into storage.buckets (
  id,
  name,
  public,
  file_size_limit,
  allowed_mime_types
)
values (
  'lokalink-menu',
  'lokalink-menu',
  true,
  5242880,
  array['image/jpeg', 'image/png', 'image/webp']
)
on conflict (id) do update
set public = excluded.public,
    file_size_limit = excluded.file_size_limit,
    allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "Public can view LokaLink menu images" on storage.objects;
create policy "Public can view LokaLink menu images"
on storage.objects for select to anon, authenticated
using (bucket_id = 'lokalink-menu');

drop policy if exists "Owners can upload their LokaLink menu images" on storage.objects;
create policy "Owners can upload their LokaLink menu images"
on storage.objects for insert to authenticated
with check (
  bucket_id = 'lokalink-menu'
  and (storage.foldername(name))[1] = (select auth.uid())::text
);

drop policy if exists "Owners can update their LokaLink menu images" on storage.objects;
create policy "Owners can update their LokaLink menu images"
on storage.objects for update to authenticated
using (
  bucket_id = 'lokalink-menu'
  and (storage.foldername(name))[1] = (select auth.uid())::text
)
with check (
  bucket_id = 'lokalink-menu'
  and (storage.foldername(name))[1] = (select auth.uid())::text
);

drop policy if exists "Owners can delete their LokaLink menu images" on storage.objects;
create policy "Owners can delete their LokaLink menu images"
on storage.objects for delete to authenticated
using (
  bucket_id = 'lokalink-menu'
  and (storage.foldername(name))[1] = (select auth.uid())::text
);

create or replace function public.register_owner_business_with_menu_image(
  p_name text,
  p_category text,
  p_description text,
  p_address text,
  p_owner_name text,
  p_contact_phone text,
  p_menu_image_path text,
  p_products jsonb
)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid := (select auth.uid());
  v_business_id text;
begin
  if v_user_id is null then
    raise exception using errcode = '28000', message = 'Silakan masuk sebelum mendaftarkan UMKM.';
  end if;

  if p_menu_image_path is null
    or length(p_menu_image_path) > 512
    or left(p_menu_image_path, length(v_user_id::text) + 1) <> v_user_id::text || '/' then
    raise exception using errcode = '22023', message = 'Foto menu tidak valid.';
  end if;

  if not exists (
    select 1
    from storage.objects
    where bucket_id = 'lokalink-menu'
      and name = p_menu_image_path
  ) then
    raise exception using errcode = '22023', message = 'Foto menu belum berhasil diunggah.';
  end if;

  v_business_id := public.register_owner_business(
    p_name,
    p_category,
    p_description,
    p_address,
    p_owner_name,
    p_contact_phone,
    p_products
  );

  update public.businesses
  set image_path = p_menu_image_path,
      is_active = true
  where id = v_business_id;

  update public.products
  set image_path = p_menu_image_path
  where business_id = v_business_id;

  return v_business_id;
end;
$$;

revoke all on function public.register_owner_business_with_menu_image(
  text, text, text, text, text, text, text, jsonb
) from public, anon, authenticated;
grant execute on function public.register_owner_business_with_menu_image(
  text, text, text, text, text, text, text, jsonb
) to authenticated;
