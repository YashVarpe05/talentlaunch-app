-- Talent Launch admin user management.
-- Product profile and access data stays in Supabase; Clerk remains the
-- identity/session source. Safe to run repeatedly.

alter table public.app_users add column if not exists username text;
alter table public.app_users add column if not exists phone text;
alter table public.app_users add column if not exists profile_picture_url text;
alter table public.app_users add column if not exists bio text;
alter table public.app_users add column if not exists date_of_birth date;
alter table public.app_users add column if not exists country text;
alter table public.app_users add column if not exists state text;
alter table public.app_users add column if not exists city text;
alter table public.app_users add column if not exists timezone text;
alter table public.app_users add column if not exists account_status text not null default 'active';
alter table public.app_users add column if not exists role text not null default 'user';
alter table public.app_users add column if not exists email_verified boolean;
alter table public.app_users add column if not exists last_login_at timestamptz;
alter table public.app_users add column if not exists last_active_at timestamptz;
alter table public.app_users add column if not exists "current_role" text;
alter table public.app_users add column if not exists company text;
alter table public.app_users add column if not exists college text;
alter table public.app_users add column if not exists degree text;
alter table public.app_users add column if not exists graduation_year integer;
alter table public.app_users add column if not exists skills jsonb not null default '[]'::jsonb;
alter table public.app_users add column if not exists experience_level text;
alter table public.app_users add column if not exists career_interests jsonb not null default '[]'::jsonb;
alter table public.app_users add column if not exists resume_status text not null default 'missing';
alter table public.app_users add column if not exists social_links jsonb not null default '{}'::jsonb;
alter table public.app_users add column if not exists additional_social_links jsonb not null default '[]'::jsonb;
alter table public.app_users add column if not exists feature_overrides jsonb not null default '{}'::jsonb;
alter table public.app_users add column if not exists subscription_status text not null default 'inactive';
alter table public.app_users add column if not exists plan_started_at timestamptz;
alter table public.app_users add column if not exists plan_renewal_at timestamptz;
alter table public.app_users add column if not exists subscription_metadata jsonb not null default '{}'::jsonb;
alter table public.app_users add column if not exists preferences jsonb not null default '{}'::jsonb;
alter table public.app_users add column if not exists github_scan jsonb;
alter table public.app_users add column if not exists linkedin_scan jsonb;
alter table public.app_users add column if not exists github_scanned_at timestamptz;
alter table public.app_users add column if not exists linkedin_scanned_at timestamptz;
alter table public.app_users add column if not exists updated_at timestamptz not null default now();

update public.app_users
set subscription_status = 'active'
where current_plan <> 'free' and subscription_status = 'inactive';

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'app_users_account_status_check') then
    alter table public.app_users
      add constraint app_users_account_status_check
      check (account_status in ('active', 'deactivated', 'suspended', 'banned'));
  end if;
  if not exists (select 1 from pg_constraint where conname = 'app_users_role_check') then
    alter table public.app_users
      add constraint app_users_role_check
      check (role in ('user', 'moderator', 'admin'));
  end if;
  if not exists (select 1 from pg_constraint where conname = 'app_users_experience_level_check') then
    alter table public.app_users
      add constraint app_users_experience_level_check
      check (experience_level is null or experience_level in ('student', 'entry', 'mid', 'senior', 'lead'));
  end if;
  if not exists (select 1 from pg_constraint where conname = 'app_users_resume_status_check') then
    alter table public.app_users
      add constraint app_users_resume_status_check
      check (resume_status in ('missing', 'current', 'needs_update'));
  end if;
  if not exists (select 1 from pg_constraint where conname = 'app_users_subscription_status_check') then
    alter table public.app_users
      add constraint app_users_subscription_status_check
      check (subscription_status in ('inactive', 'active', 'cancelled', 'expired'));
  end if;
  if not exists (select 1 from pg_constraint where conname = 'app_users_graduation_year_check') then
    alter table public.app_users
      add constraint app_users_graduation_year_check
      check (graduation_year is null or graduation_year between 1950 and 2200);
  end if;
end $$;

create index if not exists app_users_status_idx on public.app_users (account_status, created_at desc);
create index if not exists app_users_role_idx on public.app_users (role, created_at desc);
create index if not exists app_users_last_active_idx on public.app_users (last_active_at desc);

alter table public.app_users enable row level security;
revoke all on table public.app_users from anon, authenticated;
grant select, insert, update, delete on table public.app_users to service_role;

notify pgrst, 'reload schema';
