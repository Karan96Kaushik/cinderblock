-- Cinderblock v2 — body composition scans + private BCA storage bucket
-- Apply on feature/v2 Supabase projects only (not production jsonb-era tables).

do $$ begin
  create type public.body_scan_source as enum ('upload', 'printout_history', 'manual');
exception
  when duplicate_object then null;
end $$;

do $$ begin
  create type public.body_segment as enum ('RA', 'LA', 'TR', 'RL', 'LL');
exception
  when duplicate_object then null;
end $$;

create table if not exists public.body_scans (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  device_brand text,
  device_model text,
  scanned_at timestamptz not null,
  source public.body_scan_source not null default 'upload',
  raw_file_path text,
  file_sha256 text,
  extraction_confidence real,
  needs_review boolean not null default false,
  reviewed_at timestamptz,
  weight_kg numeric,
  smm_kg numeric,
  bfm_kg numeric,
  pbf_pct numeric,
  ffm_kg numeric,
  tbw_l numeric,
  bmr_kcal numeric,
  visceral_fat_level numeric,
  phase_angle_deg numeric,
  score numeric,
  data jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create unique index if not exists body_scans_user_file_sha256_uidx
  on public.body_scans (user_id, file_sha256)
  where file_sha256 is not null;

create index if not exists body_scans_user_scanned_at_idx
  on public.body_scans (user_id, scanned_at desc);

create table if not exists public.body_scan_segments (
  scan_id uuid not null references public.body_scans (id) on delete cascade,
  segment public.body_segment not null,
  lean_kg numeric,
  lean_pct_ideal numeric,
  fat_kg numeric,
  fat_pct_ideal numeric,
  primary key (scan_id, segment)
);

alter table public.body_scans enable row level security;
alter table public.body_scan_segments enable row level security;

create policy "Users read own body scans"
  on public.body_scans for select
  using (auth.uid() = user_id);

create policy "Users insert own body scans"
  on public.body_scans for insert
  with check (auth.uid() = user_id);

create policy "Users update own body scans"
  on public.body_scans for update
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

create policy "Users delete own body scans"
  on public.body_scans for delete
  using (auth.uid() = user_id);

create policy "Users read own scan segments"
  on public.body_scan_segments for select
  using (
    exists (
      select 1 from public.body_scans s
      where s.id = body_scan_segments.scan_id and s.user_id = auth.uid()
    )
  );

create policy "Users insert own scan segments"
  on public.body_scan_segments for insert
  with check (
    exists (
      select 1 from public.body_scans s
      where s.id = body_scan_segments.scan_id and s.user_id = auth.uid()
    )
  );

create policy "Users update own scan segments"
  on public.body_scan_segments for update
  using (
    exists (
      select 1 from public.body_scans s
      where s.id = body_scan_segments.scan_id and s.user_id = auth.uid()
    )
  )
  with check (
    exists (
      select 1 from public.body_scans s
      where s.id = body_scan_segments.scan_id and s.user_id = auth.uid()
    )
  );

create policy "Users delete own scan segments"
  on public.body_scan_segments for delete
  using (
    exists (
      select 1 from public.body_scans s
      where s.id = body_scan_segments.scan_id and s.user_id = auth.uid()
    )
  );

-- Private bucket: user-scoped paths `{user_id}/bca/{file}`
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'bca-uploads',
  'bca-uploads',
  false,
  10485760,
  array['image/jpeg', 'image/png', 'image/webp', 'application/pdf']
)
on conflict (id) do update set
  public = excluded.public,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

create policy "Users read own BCA objects"
  on storage.objects for select
  using (
    bucket_id = 'bca-uploads'
    and (storage.foldername (name))[1] = auth.uid()::text
  );

create policy "Users insert own BCA objects"
  on storage.objects for insert
  with check (
    bucket_id = 'bca-uploads'
    and (storage.foldername (name))[1] = auth.uid()::text
  );

create policy "Users update own BCA objects"
  on storage.objects for update
  using (
    bucket_id = 'bca-uploads'
    and (storage.foldername (name))[1] = auth.uid()::text
  )
  with check (
    bucket_id = 'bca-uploads'
    and (storage.foldername (name))[1] = auth.uid()::text
  );

create policy "Users delete own BCA objects"
  on storage.objects for delete
  using (
    bucket_id = 'bca-uploads'
    and (storage.foldername (name))[1] = auth.uid()::text
  );