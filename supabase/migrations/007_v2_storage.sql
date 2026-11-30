-- Cinderblock PWA v2 — private Storage bucket for BCA scans and form-check videos
-- Paths: {user_id}/bca/{scan_id}/{filename} | {user_id}/form-checks/{check_id}/{filename}
-- Lambdas read via service_role; clients upload via signed upload URLs (see docs/v2-supabase.md).

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'cinderblock-v2-private',
  'cinderblock-v2-private',
  false,
  52428800, -- 50 MB
  array[
    'image/jpeg',
    'image/png',
    'image/webp',
    'application/pdf',
    'video/mp4',
    'video/webm',
    'video/quicktime'
  ]::text[]
)
on conflict (id) do update set
  public = excluded.public,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

-- Authenticated users may read/write only under their own folder prefix
create policy "v2_storage_select_own"
  on storage.objects for select
  to authenticated
  using (
    bucket_id = 'cinderblock-v2-private'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

create policy "v2_storage_insert_own"
  on storage.objects for insert
  to authenticated
  with check (
    bucket_id = 'cinderblock-v2-private'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

create policy "v2_storage_update_own"
  on storage.objects for update
  to authenticated
  using (
    bucket_id = 'cinderblock-v2-private'
    and (storage.foldername(name))[1] = auth.uid()::text
  )
  with check (
    bucket_id = 'cinderblock-v2-private'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

create policy "v2_storage_delete_own"
  on storage.objects for delete
  to authenticated
  using (
    bucket_id = 'cinderblock-v2-private'
    and (storage.foldername(name))[1] = auth.uid()::text
  );