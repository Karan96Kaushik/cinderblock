-- Cinderblock PWA v2 — normalised schema (isolated from public jsonb tables)
-- Apply in a dev/staging Supabase project first, or alongside production using schema isolation.
-- See docs/v2-supabase.md for apply steps and project-vs-schema guidance.

create schema if not exists cinderblock_v2;

-- ---------------------------------------------------------------------------
-- Profiles (onboarding + athlete metadata; auth.users remains source of identity)
-- ---------------------------------------------------------------------------
create table if not exists cinderblock_v2.profiles (
  user_id uuid primary key references auth.users (id) on delete cascade,
  display_name text,
  sex text check (sex is null or sex in ('M', 'F', 'other')),
  birth_year int check (birth_year is null or (birth_year >= 1900 and birth_year <= 2100)),
  height_cm numeric(5, 2),
  experience text check (
    experience is null or experience in ('beginner', 'some', 'experienced')
  ),
  equipment text[] default '{}',
  training_days_per_week int check (
    training_days_per_week is null or (training_days_per_week between 1 and 7)
  ),
  onboarding_completed_at timestamptz,
  notes text,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- BCA body scans
-- ---------------------------------------------------------------------------
create type cinderblock_v2.body_scan_source as enum (
  'upload',
  'printout_history',
  'manual'
);

create type cinderblock_v2.body_segment as enum ('RA', 'LA', 'TR', 'RL', 'LL');

create table if not exists cinderblock_v2.body_scans (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  device_brand text,
  device_model text,
  scanned_at timestamptz not null,
  source cinderblock_v2.body_scan_source not null default 'upload',
  raw_file_path text,
  file_sha256 text,
  extraction_confidence numeric(4, 3) check (
    extraction_confidence is null or (extraction_confidence >= 0 and extraction_confidence <= 1)
  ),
  needs_review boolean not null default false,
  reviewed_at timestamptz,
  -- promoted hot fields for charts / filters
  weight_kg numeric(6, 2),
  smm_kg numeric(6, 2),
  bfm_kg numeric(6, 2),
  pbf_pct numeric(5, 2),
  ffm_kg numeric(6, 2),
  tbw_l numeric(6, 2),
  bmr_kcal int,
  visceral_fat_level numeric(5, 2),
  phase_angle_deg numeric(5, 2),
  score int,
  data jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  unique (user_id, file_sha256)
);

create index if not exists body_scans_user_scanned_at_idx
  on cinderblock_v2.body_scans (user_id, scanned_at desc);

create table if not exists cinderblock_v2.body_scan_segments (
  scan_id uuid not null references cinderblock_v2.body_scans (id) on delete cascade,
  segment cinderblock_v2.body_segment not null,
  lean_kg numeric(6, 2),
  lean_pct_ideal numeric(6, 2),
  fat_kg numeric(6, 2),
  fat_pct_ideal numeric(6, 2),
  primary key (scan_id, segment)
);

-- ---------------------------------------------------------------------------
-- Nutrition
-- ---------------------------------------------------------------------------
create table if not exists cinderblock_v2.nutrition_targets (
  user_id uuid primary key references auth.users (id) on delete cascade,
  goal text check (goal is null or goal in ('fat_loss', 'recomp', 'muscle_gain', 'maintain')),
  target_weight_kg numeric(6, 2),
  tdee_kcal int,
  target_kcal int,
  protein_g int,
  carbs_g int,
  fat_g int,
  derived_from_scan_id uuid references cinderblock_v2.body_scans (id) on delete set null,
  notes text,
  updated_at timestamptz not null default now()
);

create type cinderblock_v2.food_log_source as enum ('photo', 'text', 'barcode', 'manual');

create table if not exists cinderblock_v2.food_logs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  eaten_at timestamptz not null,
  meal text,
  source cinderblock_v2.food_log_source not null default 'manual',
  items jsonb not null default '[]'::jsonb,
  totals jsonb not null default '{}'::jsonb,
  photo_path text,
  created_at timestamptz not null default now()
);

create index if not exists food_logs_user_eaten_at_idx
  on cinderblock_v2.food_logs (user_id, eaten_at desc);

-- ---------------------------------------------------------------------------
-- Plans / workouts / exercises (metadata; ProgramDocument compat in data jsonb)
-- ---------------------------------------------------------------------------
create table if not exists cinderblock_v2.programs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  program_slug text not null,
  title text not null,
  is_active boolean not null default false,
  weeks int,
  progression jsonb,
  data jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, program_slug)
);

create index if not exists programs_user_active_idx
  on cinderblock_v2.programs (user_id) where is_active;

create table if not exists cinderblock_v2.workouts (
  id uuid primary key default gen_random_uuid(),
  program_id uuid not null references cinderblock_v2.programs (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  day_index int not null check (day_index between 0 and 6),
  name text not null,
  sort_order int not null default 0,
  metadata jsonb not null default '{}'::jsonb,
  unique (program_id, day_index)
);

create table if not exists cinderblock_v2.exercises (
  id uuid primary key default gen_random_uuid(),
  workout_id uuid not null references cinderblock_v2.workouts (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  name text not null,
  sort_order int not null default 0,
  sets int,
  reps text,
  duration_seconds int,
  muscles text[] default '{}',
  ref_video text,
  notes text[] default '{}',
  metadata jsonb not null default '{}'::jsonb
);

create index if not exists exercises_workout_sort_idx
  on cinderblock_v2.exercises (workout_id, sort_order);

-- ---------------------------------------------------------------------------
-- Coach messages + structured plan changes
-- ---------------------------------------------------------------------------
create table if not exists cinderblock_v2.coach_messages (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  program_id uuid references cinderblock_v2.programs (id) on delete set null,
  role text not null check (role in ('user', 'assistant', 'system')),
  content jsonb not null,
  model text,
  created_at timestamptz not null default now()
);

create index if not exists coach_messages_user_created_idx
  on cinderblock_v2.coach_messages (user_id, created_at desc);

create table if not exists cinderblock_v2.plan_changes (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  coach_message_id uuid references cinderblock_v2.coach_messages (id) on delete set null,
  program_id uuid references cinderblock_v2.programs (id) on delete cascade,
  op text not null check (
    op in ('swap', 'set', 'add', 'remove', 'schedule')
  ),
  payload jsonb not null,
  applied_at timestamptz,
  rejected_at timestamptz,
  created_at timestamptz not null default now()
);

create index if not exists plan_changes_user_program_idx
  on cinderblock_v2.plan_changes (user_id, program_id, created_at desc);

-- ---------------------------------------------------------------------------
-- Form checks (video in Storage; summary/result jsonb)
-- ---------------------------------------------------------------------------
create table if not exists cinderblock_v2.form_checks (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  exercise_name text not null,
  logged_date date,
  set_ref text,
  video_path text not null,
  pose_summary jsonb,
  result jsonb,
  model text,
  created_at timestamptz not null default now(),
  expires_at timestamptz
);

create index if not exists form_checks_user_created_idx
  on cinderblock_v2.form_checks (user_id, created_at desc);

-- ---------------------------------------------------------------------------
-- updated_at trigger for profiles
-- ---------------------------------------------------------------------------
create or replace function cinderblock_v2.set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists profiles_set_updated_at on cinderblock_v2.profiles;
create trigger profiles_set_updated_at
  before update on cinderblock_v2.profiles
  for each row execute function cinderblock_v2.set_updated_at();

drop trigger if exists programs_set_updated_at on cinderblock_v2.programs;
create trigger programs_set_updated_at
  before update on cinderblock_v2.programs
  for each row execute function cinderblock_v2.set_updated_at();

-- ---------------------------------------------------------------------------
-- Row level security
-- ---------------------------------------------------------------------------
alter table cinderblock_v2.profiles enable row level security;
alter table cinderblock_v2.body_scans enable row level security;
alter table cinderblock_v2.body_scan_segments enable row level security;
alter table cinderblock_v2.nutrition_targets enable row level security;
alter table cinderblock_v2.food_logs enable row level security;
alter table cinderblock_v2.programs enable row level security;
alter table cinderblock_v2.workouts enable row level security;
alter table cinderblock_v2.exercises enable row level security;
alter table cinderblock_v2.coach_messages enable row level security;
alter table cinderblock_v2.plan_changes enable row level security;
alter table cinderblock_v2.form_checks enable row level security;

-- profiles
create policy "v2_profiles_select_own"
  on cinderblock_v2.profiles for select using (auth.uid() = user_id);
create policy "v2_profiles_insert_own"
  on cinderblock_v2.profiles for insert with check (auth.uid() = user_id);
create policy "v2_profiles_update_own"
  on cinderblock_v2.profiles for update
  using (auth.uid() = user_id) with check (auth.uid() = user_id);

-- body_scans
create policy "v2_body_scans_select_own"
  on cinderblock_v2.body_scans for select using (auth.uid() = user_id);
create policy "v2_body_scans_insert_own"
  on cinderblock_v2.body_scans for insert with check (auth.uid() = user_id);
create policy "v2_body_scans_update_own"
  on cinderblock_v2.body_scans for update
  using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy "v2_body_scans_delete_own"
  on cinderblock_v2.body_scans for delete using (auth.uid() = user_id);

-- body_scan_segments (via scan ownership)
create policy "v2_body_scan_segments_select"
  on cinderblock_v2.body_scan_segments for select
  using (
    exists (
      select 1 from cinderblock_v2.body_scans s
      where s.id = scan_id and s.user_id = auth.uid()
    )
  );
create policy "v2_body_scan_segments_insert"
  on cinderblock_v2.body_scan_segments for insert
  with check (
    exists (
      select 1 from cinderblock_v2.body_scans s
      where s.id = scan_id and s.user_id = auth.uid()
    )
  );
create policy "v2_body_scan_segments_update"
  on cinderblock_v2.body_scan_segments for update
  using (
    exists (
      select 1 from cinderblock_v2.body_scans s
      where s.id = scan_id and s.user_id = auth.uid()
    )
  );
create policy "v2_body_scan_segments_delete"
  on cinderblock_v2.body_scan_segments for delete
  using (
    exists (
      select 1 from cinderblock_v2.body_scans s
      where s.id = scan_id and s.user_id = auth.uid()
    )
  );

-- nutrition_targets
create policy "v2_nutrition_targets_select_own"
  on cinderblock_v2.nutrition_targets for select using (auth.uid() = user_id);
create policy "v2_nutrition_targets_insert_own"
  on cinderblock_v2.nutrition_targets for insert with check (auth.uid() = user_id);
create policy "v2_nutrition_targets_update_own"
  on cinderblock_v2.nutrition_targets for update
  using (auth.uid() = user_id) with check (auth.uid() = user_id);

-- food_logs
create policy "v2_food_logs_select_own"
  on cinderblock_v2.food_logs for select using (auth.uid() = user_id);
create policy "v2_food_logs_insert_own"
  on cinderblock_v2.food_logs for insert with check (auth.uid() = user_id);
create policy "v2_food_logs_update_own"
  on cinderblock_v2.food_logs for update
  using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy "v2_food_logs_delete_own"
  on cinderblock_v2.food_logs for delete using (auth.uid() = user_id);

-- programs / workouts / exercises
create policy "v2_programs_select_own"
  on cinderblock_v2.programs for select using (auth.uid() = user_id);
create policy "v2_programs_insert_own"
  on cinderblock_v2.programs for insert with check (auth.uid() = user_id);
create policy "v2_programs_update_own"
  on cinderblock_v2.programs for update
  using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy "v2_programs_delete_own"
  on cinderblock_v2.programs for delete using (auth.uid() = user_id);

create policy "v2_workouts_select_own"
  on cinderblock_v2.workouts for select using (auth.uid() = user_id);
create policy "v2_workouts_insert_own"
  on cinderblock_v2.workouts for insert with check (auth.uid() = user_id);
create policy "v2_workouts_update_own"
  on cinderblock_v2.workouts for update
  using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy "v2_workouts_delete_own"
  on cinderblock_v2.workouts for delete using (auth.uid() = user_id);

create policy "v2_exercises_select_own"
  on cinderblock_v2.exercises for select using (auth.uid() = user_id);
create policy "v2_exercises_insert_own"
  on cinderblock_v2.exercises for insert with check (auth.uid() = user_id);
create policy "v2_exercises_update_own"
  on cinderblock_v2.exercises for update
  using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy "v2_exercises_delete_own"
  on cinderblock_v2.exercises for delete using (auth.uid() = user_id);

-- coach_messages / plan_changes
create policy "v2_coach_messages_select_own"
  on cinderblock_v2.coach_messages for select using (auth.uid() = user_id);
create policy "v2_coach_messages_insert_own"
  on cinderblock_v2.coach_messages for insert with check (auth.uid() = user_id);

create policy "v2_plan_changes_select_own"
  on cinderblock_v2.plan_changes for select using (auth.uid() = user_id);
create policy "v2_plan_changes_insert_own"
  on cinderblock_v2.plan_changes for insert with check (auth.uid() = user_id);
create policy "v2_plan_changes_update_own"
  on cinderblock_v2.plan_changes for update
  using (auth.uid() = user_id) with check (auth.uid() = user_id);

-- form_checks
create policy "v2_form_checks_select_own"
  on cinderblock_v2.form_checks for select using (auth.uid() = user_id);
create policy "v2_form_checks_insert_own"
  on cinderblock_v2.form_checks for insert with check (auth.uid() = user_id);
create policy "v2_form_checks_delete_own"
  on cinderblock_v2.form_checks for delete using (auth.uid() = user_id);

-- Grant usage to authenticated role (Supabase default)
grant usage on schema cinderblock_v2 to authenticated, service_role;
grant all on all tables in schema cinderblock_v2 to authenticated, service_role;
grant all on all sequences in schema cinderblock_v2 to authenticated, service_role;
alter default privileges in schema cinderblock_v2
  grant all on tables to authenticated, service_role;