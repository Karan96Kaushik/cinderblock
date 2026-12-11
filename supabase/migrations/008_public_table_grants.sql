-- Table privileges for signed-in users on the public tables.
--
-- These tables already have row level security and per-user policies, but no
-- GRANT, so the API answers "permission denied for table ..." (SQLSTATE 42501)
-- before the policies are even checked. RLS still limits every request to the
-- caller's own rows. Safe to run more than once, and it skips any table that
-- this project has not created yet.

grant usage on schema public to authenticated;

do $$
declare
  t text;
begin
  foreach t in array array[
    'user_settings',
    'user_active_plan',
    'user_backups',
    'user_training_logs',
    'user_program_versions',
    'body_scans',
    'body_scan_segments'
  ] loop
    if to_regclass('public.' || t) is not null then
      execute format('grant select, insert, update, delete on table public.%I to authenticated', t);
    end if;
  end loop;

  -- Coach issue reports: users file them, policies decide what is visible.
  if to_regclass('public.ai_chat_reports') is not null then
    grant select, insert on table public.ai_chat_reports to authenticated;
  end if;
end $$;
