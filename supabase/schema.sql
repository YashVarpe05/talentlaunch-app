-- ─────────────────────────────────────────────────────────────────────
-- Talent Launch (product app) — schema
-- Run once in Supabase → SQL Editor.
--
-- Identity lives in Clerk; Supabase stores app data keyed by the Clerk
-- user id (text). All access is server-side via the SERVICE ROLE key
-- (Next.js API routes / server components), so RLS is enabled with NO
-- public policies — the service role bypasses RLS, the anon key sees nothing.
-- ─────────────────────────────────────────────────────────────────────

create table if not exists public.app_users (
  id              text primary key,                  -- Clerk user id
  email           text,
  name            text,
  linkedin_url    text,
  github_url      text,
  github_username text,
  base_resume_version integer not null default 0,
  current_plan    text not null default 'free',      -- free | resume_ats | resume_linkedin | full_package
  is_admin        boolean not null default false,
  plan_expires_at timestamptz,
  username        text,
  phone           text,
  profile_picture_url text,
  bio             text,
  date_of_birth   date,
  country         text,
  state           text,
  city            text,
  timezone        text,
  account_status  text not null default 'active',
  role            text not null default 'user',
  email_verified  boolean,
  last_login_at   timestamptz,
  last_active_at  timestamptz,
  "current_role"  text,
  company         text,
  college         text,
  degree          text,
  graduation_year integer,
  skills          jsonb not null default '[]'::jsonb,
  experience_level text,
  career_interests jsonb not null default '[]'::jsonb,
  resume_status   text not null default 'missing',
  social_links    jsonb not null default '{}'::jsonb,
  additional_social_links jsonb not null default '[]'::jsonb,
  feature_overrides jsonb not null default '{}'::jsonb,
  subscription_status text not null default 'inactive',
  plan_started_at timestamptz,
  plan_renewal_at timestamptz,
  subscription_metadata jsonb not null default '{}'::jsonb,
  preferences     jsonb not null default '{}'::jsonb,
  github_scan     jsonb,
  linkedin_scan   jsonb,
  github_scanned_at timestamptz,
  linkedin_scanned_at timestamptz,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);
alter table public.app_users add column if not exists is_admin boolean not null default false;
alter table public.app_users add column if not exists linkedin_url text;
alter table public.app_users add column if not exists github_url text;
alter table public.app_users add column if not exists github_username text;
alter table public.app_users add column if not exists base_resume_version integer not null default 0;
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
update public.app_users set subscription_status = 'active' where current_plan <> 'free' and subscription_status = 'inactive';
do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'app_users_account_status_check') then
    alter table public.app_users add constraint app_users_account_status_check check (account_status in ('active', 'deactivated', 'suspended', 'banned'));
  end if;
  if not exists (select 1 from pg_constraint where conname = 'app_users_role_check') then
    alter table public.app_users add constraint app_users_role_check check (role in ('user', 'moderator', 'admin'));
  end if;
  if not exists (select 1 from pg_constraint where conname = 'app_users_experience_level_check') then
    alter table public.app_users add constraint app_users_experience_level_check check (experience_level is null or experience_level in ('student', 'entry', 'mid', 'senior', 'lead'));
  end if;
  if not exists (select 1 from pg_constraint where conname = 'app_users_resume_status_check') then
    alter table public.app_users add constraint app_users_resume_status_check check (resume_status in ('missing', 'current', 'needs_update'));
  end if;
  if not exists (select 1 from pg_constraint where conname = 'app_users_subscription_status_check') then
    alter table public.app_users add constraint app_users_subscription_status_check check (subscription_status in ('inactive', 'active', 'trial', 'cancelled', 'expired'));
  end if;
  if not exists (select 1 from pg_constraint where conname = 'app_users_graduation_year_check') then
    alter table public.app_users add constraint app_users_graduation_year_check check (graduation_year is null or graduation_year between 1950 and 2200);
  end if;
end $$;
create index if not exists app_users_status_idx on public.app_users (account_status, created_at desc);
create index if not exists app_users_role_idx on public.app_users (role, created_at desc);
create index if not exists app_users_last_active_idx on public.app_users (last_active_at desc);

create table if not exists public.job_descriptions (
  id          uuid primary key default gen_random_uuid(),
  user_id     text not null references public.app_users(id) on delete cascade,
  company     text,
  title       text,
  category    text,                                   -- dsa | web_dev | ai_ml
  raw_text    text,
  parsed_data jsonb,
  created_at  timestamptz not null default now()
);

create table if not exists public.resumes (
  id              uuid primary key default gen_random_uuid(),
  user_id         text not null references public.app_users(id) on delete cascade,
  jd_id           uuid references public.job_descriptions(id) on delete set null,
  original_name   text,
  storage_path    text,                               -- Supabase Storage path of the upload
  parsed_data     jsonb,
  ats_score       numeric,
  match_breakdown jsonb,
  optimized_path  text,                               -- Storage path of the generated DOCX/PDF
  created_at      timestamptz not null default now()
);

create table if not exists public.resume_checker_reports (
  id               uuid primary key default gen_random_uuid(),
  user_id          text not null references public.app_users(id) on delete cascade,
  original_name    text,
  resume_text      text not null,
  builder_markdown text not null,
  report           jsonb not null,
  overall_score    numeric,
  report_pdf_path  text,
  metadata         jsonb not null default '{}'::jsonb,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now()
);
create index if not exists resume_checker_reports_user_idx
  on public.resume_checker_reports (user_id, updated_at desc);

create table if not exists public.base_resumes (
  id             uuid primary key default gen_random_uuid(),
  user_id        text not null references public.app_users(id) on delete cascade,
  version        integer not null,
  original_name  text,
  file_path      text,
  file_mime      text,
  file_size      integer,
  resume_text    text not null,
  parsed_data    jsonb not null default '{}'::jsonb,
  report         jsonb not null default '{}'::jsonb,
  overall_score  numeric,
  target_role    text,
  links          jsonb not null default '{}'::jsonb,
  github_scan    jsonb,
  linkedin_scan  jsonb,
  is_current     boolean not null default true,
  uploaded_at    timestamptz not null default now(),
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now(),
  unique (user_id, version)
);
create unique index if not exists base_resumes_current_unique
  on public.base_resumes (user_id)
  where is_current;
create index if not exists base_resumes_user_version_idx
  on public.base_resumes (user_id, version desc);

create table if not exists public.resume_interview_sessions (
  id                uuid primary key default gen_random_uuid(),
  user_id           text not null references public.app_users(id) on delete cascade,
  checker_report_id uuid references public.resume_checker_reports(id) on delete set null,
  target_role       text not null,
  resume_snapshot   text not null,
  report_snapshot   jsonb not null,
  questions         jsonb not null default '[]'::jsonb,
  answers           jsonb not null default '[]'::jsonb,
  final_report      jsonb,
  status            text not null default 'in_progress' check (status in ('in_progress', 'completed')),
  metadata          jsonb not null default '{}'::jsonb,
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now(),
  completed_at      timestamptz
);
create index if not exists resume_interview_sessions_user_idx
  on public.resume_interview_sessions (user_id, updated_at desc);
create index if not exists resume_interview_sessions_report_idx
  on public.resume_interview_sessions (checker_report_id, created_at desc);

create table if not exists public.linkedin_audits (
  id           uuid primary key default gen_random_uuid(),
  user_id      text not null references public.app_users(id) on delete cascade,
  jd_id        uuid references public.job_descriptions(id) on delete set null,
  storage_path text,
  score        numeric,
  checklist    jsonb,
  profile_source text check (profile_source is null or profile_source in ('manual', 'data_export', 'pdf', 'official_api')),
  profile_url text,
  profile_snapshot jsonb,
  intelligence jsonb,
  base_resume_version_id uuid,
  branding_score integer check (branding_score is null or branding_score between 0 and 100),
  seo_score integer check (seo_score is null or seo_score between 0 and 100),
  consistency_score integer check (consistency_score is null or consistency_score between 0 and 100),
  completeness_score integer check (completeness_score is null or completeness_score between 0 and 100),
  recruiter_visibility_score integer check (recruiter_visibility_score is null or recruiter_visibility_score between 0 and 100),
  created_at   timestamptz not null default now()
);
alter table public.linkedin_audits add column if not exists profile_source text;
alter table public.linkedin_audits add column if not exists profile_url text;
alter table public.linkedin_audits add column if not exists profile_snapshot jsonb;
alter table public.linkedin_audits add column if not exists intelligence jsonb;
alter table public.linkedin_audits add column if not exists base_resume_version_id uuid;
alter table public.linkedin_audits add column if not exists branding_score integer;
alter table public.linkedin_audits add column if not exists seo_score integer;
alter table public.linkedin_audits add column if not exists consistency_score integer;
alter table public.linkedin_audits add column if not exists completeness_score integer;
alter table public.linkedin_audits add column if not exists recruiter_visibility_score integer;
create index if not exists linkedin_audits_base_resume_version_idx
  on public.linkedin_audits (base_resume_version_id, created_at desc)
  where base_resume_version_id is not null;

create table if not exists public.github_integrations (
  id                    uuid primary key default gen_random_uuid(),
  user_id               text not null references public.app_users(id) on delete cascade,
  github_username       text,
  access_token_encrypted text,                        -- encrypt before storing
  profile_score         integer,
  repo_count            integer,
  audit_gaps            jsonb,                        -- cached audit gap list
  audited_at            timestamptz,                  -- when the audit was last run
  created_at            timestamptz not null default now(),
  unique (user_id)
);
-- If upgrading an existing database, run:
--   alter table public.github_integrations add column if not exists audit_gaps jsonb;
--   alter table public.github_integrations add column if not exists audited_at timestamptz;

create table if not exists public.generated_projects (
  id           uuid primary key default gen_random_uuid(),
  user_id      text not null references public.app_users(id) on delete cascade,
  template_ref text,
  admin_template_id uuid,
  repo_name    text,
  repo_url     text,
  category     text,
  skills       jsonb,
  readme       text,
  pushed_files jsonb,
  commit_sha   text,
  mock         boolean not null default false,
  created_at   timestamptz not null default now()
);

-- Admin-created GitHub project templates. Admins own the project templates
-- they create, then assign them to users so they appear in GitHub auto-setup.
create table if not exists public.admin_project_templates (
  id            uuid primary key default gen_random_uuid(),
  owner_user_id text not null references public.app_users(id) on delete cascade,
  name          text not null,
  title         text not null,
  description   text not null,
  category      text not null check (category in ('dsa', 'web_dev', 'ai_ml')),
  skills        jsonb not null default '[]'::jsonb,
  tags          jsonb not null default '[]'::jsonb,
  files         jsonb not null default '[]'::jsonb,
  visibility    text not null default 'public',
  requires_unlock boolean not null default true,
  price_amount  integer,
  price_currency text,
  is_active     boolean not null default true,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);
alter table public.admin_project_templates add column if not exists tags jsonb not null default '[]'::jsonb;
alter table public.admin_project_templates add column if not exists visibility text not null default 'public';
alter table public.admin_project_templates add column if not exists requires_unlock boolean not null default true;
alter table public.admin_project_templates add column if not exists price_amount integer;
alter table public.admin_project_templates add column if not exists price_currency text;
do $$
begin
  if not exists (
    select 1
    from pg_constraint
    where conname = 'admin_project_templates_visibility_check'
  ) then
    alter table public.admin_project_templates
      add constraint admin_project_templates_visibility_check
      check (visibility in ('public', 'assigned'));
  end if;
end $$;
create index if not exists admin_project_templates_owner_idx
  on public.admin_project_templates (owner_user_id, created_at desc);
create index if not exists admin_project_templates_visibility_idx
  on public.admin_project_templates (visibility, category, created_at desc);

create table if not exists public.user_project_assignments (
  id          uuid primary key default gen_random_uuid(),
  template_id uuid not null references public.admin_project_templates(id) on delete cascade,
  user_id     text not null references public.app_users(id) on delete cascade,
  assigned_by text references public.app_users(id) on delete set null,
  note        text,
  created_at  timestamptz not null default now(),
  unique (template_id, user_id)
);
create index if not exists user_project_assignments_user_idx
  on public.user_project_assignments (user_id, created_at desc);

alter table public.generated_projects add column if not exists template_ref text;
alter table public.generated_projects add column if not exists admin_template_id uuid;
alter table public.generated_projects add column if not exists commit_sha text;
alter table public.generated_projects add column if not exists mock boolean not null default false;
do $$
begin
  if not exists (
    select 1
    from pg_constraint
    where conname = 'generated_projects_admin_template_id_fkey'
  ) then
    alter table public.generated_projects
      add constraint generated_projects_admin_template_id_fkey
      foreign key (admin_template_id)
      references public.admin_project_templates(id)
      on delete set null;
  end if;
end $$;
create index if not exists generated_projects_admin_template_idx
  on public.generated_projects (admin_template_id, created_at desc);

create table if not exists public.payments (
  id                 uuid primary key default gen_random_uuid(),
  user_id            text not null references public.app_users(id) on delete cascade,
  plan_id            text,
  item_type          text not null default 'plan',
  item_id            text,
  template_ref       text,
  admin_template_id  uuid references public.admin_project_templates(id) on delete set null,
  provider           text not null default 'razorpay',
  razorpay_order_id  text unique,                      -- markPaymentPaid relies on uniqueness (.single())
  razorpay_payment_id text,
  amount             integer,                          -- paise
  currency           text not null default 'INR',
  status             text not null default 'created',  -- created | paid | failed | refunded
  metadata           jsonb not null default '{}'::jsonb,
  refund_id          text,
  refunded_at        timestamptz,
  created_at         timestamptz not null default now()
);
alter table public.payments add column if not exists item_type text not null default 'plan';
alter table public.payments add column if not exists item_id text;
alter table public.payments add column if not exists template_ref text;
alter table public.payments add column if not exists admin_template_id uuid;
alter table public.payments add column if not exists provider text not null default 'razorpay';
alter table public.payments add column if not exists currency text not null default 'INR';
alter table public.payments add column if not exists metadata jsonb not null default '{}'::jsonb;
alter table public.payments add column if not exists refund_id text;
alter table public.payments add column if not exists refunded_at timestamptz;
do $$
begin
  if not exists (
    select 1 from pg_constraint where conname = 'payments_admin_template_id_fkey'
  ) then
    alter table public.payments
      add constraint payments_admin_template_id_fkey
      foreign key (admin_template_id)
      references public.admin_project_templates(id)
      on delete set null;
  end if;
  if not exists (
    select 1 from pg_constraint
    where conrelid = 'public.payments'::regclass
      and conname in ('payments_razorpay_order_id_key', 'payments_order_id_unique')
  ) then
    alter table public.payments
      add constraint payments_order_id_unique
      unique (razorpay_order_id);
  end if;
end $$;
create index if not exists payments_item_idx on public.payments (item_type, item_id, created_at desc);
create index if not exists payments_user_idx on public.payments (user_id, created_at desc);

create table if not exists public.admin_integration_configs (
  id                 uuid primary key default gen_random_uuid(),
  service            text not null unique,
  public_values      jsonb not null default '{}'::jsonb,
  secret_values      jsonb not null default '{}'::jsonb,
  secret_hashes      jsonb not null default '{}'::jsonb,
  masked_values      jsonb not null default '{}'::jsonb,
  last_test_status   text,
  last_test_message  text,
  last_tested_at     timestamptz,
  updated_by         text references public.app_users(id) on delete set null,
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now()
);

create table if not exists public.admin_pricing_configs (
  key        text primary key,
  label      text not null,
  amount     integer not null default 0,
  currency   text not null default 'INR',
  is_active  boolean not null default true,
  metadata   jsonb not null default '{}'::jsonb,
  updated_by text references public.app_users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

insert into public.admin_pricing_configs (key, label, amount, currency, is_active)
values ('project_unlock', 'Project unlock', 0, 'INR', true)
on conflict (key) do nothing;

create table if not exists public.subscription_plans (
  id text primary key check (id ~ '^[a-z][a-z0-9_]{1,49}$'),
  name text not null,
  description text not null default '',
  badge text,
  status text not null default 'draft' check (status in ('active', 'draft', 'hidden', 'archived')),
  display_order integer not null default 0,
  currency text not null default 'INR' check (currency ~ '^[A-Z]{3}$'),
  monthly_price integer check (monthly_price is null or monthly_price >= 0),
  quarterly_price integer check (quarterly_price is null or quarterly_price >= 0),
  yearly_price integer check (yearly_price is null or yearly_price >= 0),
  lifetime_price integer check (lifetime_price is null or lifetime_price >= 0),
  trial_price integer check (trial_price is null or trial_price >= 0),
  trial_days integer not null default 0 check (trial_days between 0 and 365),
  tax_percent numeric(5,2) not null default 0 check (tax_percent between 0 and 100),
  benefits jsonb not null default '[]'::jsonb,
  features jsonb not null default '{}'::jsonb,
  usage_limits jsonb not null default '{}'::jsonb,
  ai_limits jsonb not null default '{}'::jsonb,
  storage_limits jsonb not null default '{}'::jsonb,
  support_level text not null default 'standard',
  metadata jsonb not null default '{}'::jsonb,
  created_by text references public.app_users(id) on delete set null,
  updated_by text references public.app_users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists subscription_plans_status_order_idx on public.subscription_plans (status, display_order, created_at);

create table if not exists public.pricing_coupons (
  id uuid primary key default gen_random_uuid(),
  code text not null unique check (code = upper(code) and code ~ '^[A-Z0-9_-]{2,40}$'),
  description text not null default '',
  discount_type text not null check (discount_type in ('percent', 'fixed')),
  discount_value integer not null check (discount_value > 0 and (discount_type <> 'percent' or discount_value <= 100)),
  currency text not null default 'INR' check (currency ~ '^[A-Z]{3}$'),
  eligible_plan_ids jsonb not null default '[]'::jsonb,
  eligible_user_ids jsonb not null default '[]'::jsonb,
  max_redemptions integer check (max_redemptions is null or max_redemptions > 0),
  max_per_user integer not null default 1 check (max_per_user > 0),
  starts_at timestamptz,
  expires_at timestamptz,
  is_active boolean not null default true,
  metadata jsonb not null default '{}'::jsonb,
  created_by text references public.app_users(id) on delete set null,
  updated_by text references public.app_users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint pricing_coupons_window_check check (starts_at is null or expires_at is null or starts_at < expires_at)
);

create table if not exists public.coupon_redemptions (
  id uuid primary key default gen_random_uuid(),
  coupon_id uuid not null references public.pricing_coupons(id) on delete restrict,
  user_id text not null references public.app_users(id) on delete cascade,
  payment_id uuid references public.payments(id) on delete set null,
  plan_id text not null,
  discount_amount integer not null default 0 check (discount_amount >= 0),
  currency text not null default 'INR' check (currency ~ '^[A-Z]{3}$'),
  created_at timestamptz not null default now(),
  unique (coupon_id, payment_id)
);

create table if not exists public.subscription_events (
  id uuid primary key default gen_random_uuid(),
  user_id text not null references public.app_users(id) on delete cascade,
  from_plan_id text,
  to_plan_id text,
  event_type text not null check (event_type in ('upgrade', 'downgrade', 'cancel', 'reactivate', 'trial_started', 'trial_converted', 'expired', 'admin_change')),
  source text not null default 'system',
  payment_id uuid references public.payments(id) on delete set null,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
create index if not exists pricing_coupons_active_idx on public.pricing_coupons (is_active, expires_at, created_at desc);
create index if not exists coupon_redemptions_coupon_idx on public.coupon_redemptions (coupon_id, created_at desc);
create index if not exists coupon_redemptions_user_idx on public.coupon_redemptions (user_id, created_at desc);
create index if not exists subscription_events_user_idx on public.subscription_events (user_id, created_at desc);
create index if not exists subscription_events_type_idx on public.subscription_events (event_type, created_at desc);
create unique index if not exists subscription_events_payment_unique_idx on public.subscription_events (payment_id) where payment_id is not null;

insert into public.subscription_plans (
  id, name, description, badge, status, display_order, currency, lifetime_price,
  benefits, features, usage_limits, ai_limits, storage_limits, support_level
)
values
  ('free', 'Free', 'Explore resume analysis and core career tools.', null, 'active', 0, 'INR', 0,
   '["Resume checks", "Basic exports", "GitHub README tools"]'::jsonb,
   '{"resume_optimize":{"included":false},"resume_export":{"included":false},"linkedin":{"included":false},"application_kit":{"included":false},"interview_prep":{"included":false},"github_readme":{"included":true},"cover_letter":{"included":false}}'::jsonb,
   '{"resume_match":5,"resume_export":5,"resume_check":5,"github_readme":3,"cover_letter":3}'::jsonb,
   '{"daily_requests":5,"monthly_requests":100,"max_output_tokens":2000}'::jsonb,
   '{"resume_upload_mb":5,"storage_mb":25,"project_upload_mb":20}'::jsonb, 'community'),
  ('resume_ats', 'Resume ATS', 'Get one resume to 90%+ and ATS-ready for a specific job.', null, 'active', 10, 'INR', 50000,
   '["ATS resume rewrite", "JD-matched keywords", "DOCX and PDF download"]'::jsonb,
   '{"resume_optimize":{"included":true},"resume_export":{"included":true},"linkedin":{"included":false},"application_kit":{"included":true},"interview_prep":{"included":true},"github_readme":{"included":true},"cover_letter":{"included":true}}'::jsonb,
   '{"resume_match":20,"resume_optimize":15,"resume_export":30,"resume_check":20,"application_kit":10,"interview_prep":10,"github_readme":10,"cover_letter":15}'::jsonb,
   '{"daily_requests":20,"monthly_requests":500,"max_output_tokens":4000}'::jsonb,
   '{"resume_upload_mb":10,"storage_mb":250,"project_upload_mb":20}'::jsonb, 'email'),
  ('resume_linkedin', 'Resume + LinkedIn', 'Resume optimization plus a role-matched LinkedIn improvement workflow.', 'Popular', 'active', 20, 'INR', 120000,
   '["Everything in Resume ATS", "LinkedIn optimization checklist", "Headline and About rewrite"]'::jsonb,
   '{"resume_optimize":{"included":true},"resume_export":{"included":true},"linkedin":{"included":true},"application_kit":{"included":true},"interview_prep":{"included":true},"github_readme":{"included":true},"cover_letter":{"included":true}}'::jsonb,
   '{"resume_match":20,"resume_optimize":15,"resume_export":30,"resume_check":20,"linkedin_analyze":10,"application_kit":10,"interview_prep":10,"github_readme":10,"cover_letter":15}'::jsonb,
   '{"daily_requests":30,"monthly_requests":750,"max_output_tokens":6000}'::jsonb,
   '{"resume_upload_mb":15,"storage_mb":500,"project_upload_mb":20}'::jsonb, 'priority_email'),
  ('full_package', 'Full Package', 'Resume, LinkedIn, application kit, project support, and interview preparation.', 'Best value', 'active', 30, 'INR', 250000,
   '["Everything in Resume + LinkedIn", "Application kit support", "Portfolio guidance and interview practice"]'::jsonb,
   '{"resume_optimize":{"included":true},"resume_export":{"included":true},"linkedin":{"included":true},"application_kit":{"included":true},"interview_prep":{"included":true},"github_readme":{"included":true},"cover_letter":{"included":true}}'::jsonb,
   '{"resume_match":30,"resume_optimize":20,"resume_export":40,"resume_check":30,"linkedin_analyze":15,"application_kit":15,"interview_prep":15,"github_readme":15,"cover_letter":20}'::jsonb,
   '{"daily_requests":50,"monthly_requests":1500,"max_output_tokens":8000}'::jsonb,
   '{"resume_upload_mb":20,"storage_mb":1024,"project_upload_mb":50}'::jsonb, 'priority')
on conflict (id) do nothing;

create table if not exists public.project_unlocks (
  id                uuid primary key default gen_random_uuid(),
  user_id           text not null references public.app_users(id) on delete cascade,
  template_ref      text not null,
  admin_template_id uuid references public.admin_project_templates(id) on delete set null,
  payment_id        uuid references public.payments(id) on delete set null,
  amount            integer not null default 0,
  currency          text not null default 'INR',
  source            text not null default 'payment',
  created_at        timestamptz not null default now(),
  unique (user_id, template_ref)
);
create index if not exists project_unlocks_user_idx on public.project_unlocks (user_id, created_at desc);
create index if not exists project_unlocks_template_idx on public.project_unlocks (admin_template_id, created_at desc);
create index if not exists project_unlocks_payment_idx on public.project_unlocks (payment_id);

create table if not exists public.admin_audit_logs (
  id            uuid primary key default gen_random_uuid(),
  admin_user_id text references public.app_users(id) on delete set null,
  action        text not null,
  target_type   text not null,
  target_id     text,
  metadata      jsonb not null default '{}'::jsonb,
  created_at    timestamptz not null default now()
);
create index if not exists admin_audit_logs_created_idx on public.admin_audit_logs (created_at desc);
create index if not exists admin_audit_logs_admin_idx on public.admin_audit_logs (admin_user_id, created_at desc);

-- Lock everything down: server-side (service role) access only.
alter table public.app_users           enable row level security;
alter table public.job_descriptions    enable row level security;
alter table public.resumes             enable row level security;
alter table public.resume_checker_reports enable row level security;
alter table public.base_resumes        enable row level security;
alter table public.resume_interview_sessions enable row level security;
alter table public.linkedin_audits     enable row level security;
alter table public.github_integrations enable row level security;
alter table public.generated_projects  enable row level security;
alter table public.admin_project_templates enable row level security;
alter table public.user_project_assignments enable row level security;
alter table public.payments            enable row level security;
alter table public.admin_integration_configs enable row level security;
alter table public.admin_pricing_configs enable row level security;
alter table public.subscription_plans enable row level security;
alter table public.pricing_coupons enable row level security;
alter table public.coupon_redemptions enable row level security;
alter table public.subscription_events enable row level security;
alter table public.project_unlocks enable row level security;
alter table public.admin_audit_logs enable row level security;

-- These tables are accessed only from Next.js server code with the service role.
-- Do not expose admin library data to browser-side anon/authenticated clients.
revoke all on table public.app_users from anon, authenticated;
revoke all on table public.job_descriptions from anon, authenticated;
revoke all on table public.resumes from anon, authenticated;
revoke all on table public.resume_checker_reports from anon, authenticated;
revoke all on table public.base_resumes from anon, authenticated;
revoke all on table public.resume_interview_sessions from anon, authenticated;
revoke all on table public.linkedin_audits from anon, authenticated;
revoke all on table public.github_integrations from anon, authenticated;
revoke all on table public.admin_project_templates from anon, authenticated;
revoke all on table public.user_project_assignments from anon, authenticated;
revoke all on table public.generated_projects from anon, authenticated;
revoke all on table public.payments from anon, authenticated;
revoke all on table public.admin_integration_configs from anon, authenticated;
revoke all on table public.admin_pricing_configs from anon, authenticated;
revoke all on table public.subscription_plans from anon, authenticated;
revoke all on table public.pricing_coupons from anon, authenticated;
revoke all on table public.coupon_redemptions from anon, authenticated;
revoke all on table public.subscription_events from anon, authenticated;
revoke all on table public.project_unlocks from anon, authenticated;
revoke all on table public.admin_audit_logs from anon, authenticated;
grant select, insert, update, delete on table public.app_users to service_role;
grant select, insert, update, delete on table public.job_descriptions to service_role;
grant select, insert, update, delete on table public.resumes to service_role;
grant select, insert, update, delete on table public.resume_checker_reports to service_role;
grant select, insert, update, delete on table public.base_resumes to service_role;
grant select, insert, update, delete on table public.resume_interview_sessions to service_role;

-- Atomically replace the current Base Resume and allocate its next version.
-- Server-only function: the application calls it with the service-role client.

create or replace function public.replace_base_resume(
  p_user_id text,
  p_original_name text,
  p_file_path text,
  p_file_mime text,
  p_file_size integer,
  p_resume_text text,
  p_parsed_data jsonb,
  p_report jsonb,
  p_overall_score numeric,
  p_target_role text,
  p_links jsonb,
  p_github_scan jsonb,
  p_linkedin_scan jsonb
)
returns table (
  id uuid,
  version integer,
  uploaded_at timestamptz,
  file_path text
)
language plpgsql
security invoker
set search_path = ''
as $function$
declare
  next_version integer;
  inserted_id uuid;
  inserted_at timestamptz;
begin
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_user_id, 0));

  select coalesce(max(base.version), 0) + 1
    into next_version
    from public.base_resumes as base
   where base.user_id = p_user_id;

  update public.base_resumes
     set is_current = false,
         updated_at = now()
   where user_id = p_user_id
     and is_current = true;

  insert into public.base_resumes (
    user_id,
    version,
    original_name,
    file_path,
    file_mime,
    file_size,
    resume_text,
    parsed_data,
    report,
    overall_score,
    target_role,
    links,
    github_scan,
    linkedin_scan,
    is_current
  )
  values (
    p_user_id,
    next_version,
    p_original_name,
    p_file_path,
    p_file_mime,
    p_file_size,
    p_resume_text,
    p_parsed_data,
    p_report,
    p_overall_score,
    p_target_role,
    p_links,
    p_github_scan,
    p_linkedin_scan,
    true
  )
  returning base_resumes.id, base_resumes.uploaded_at
       into inserted_id, inserted_at;

  update public.app_users
     set linkedin_url = nullif(p_links #>> '{linkedin,url}', ''),
         github_url = nullif(p_links #>> '{github,url}', ''),
         github_username = nullif(p_links #>> '{github,username}', ''),
         base_resume_version = next_version,
         updated_at = now()
   where app_users.id = p_user_id;

  return query select inserted_id, next_version, inserted_at, p_file_path;
end;
$function$;

revoke all on function public.replace_base_resume(
  text, text, text, text, integer, text, jsonb, jsonb, numeric, text, jsonb, jsonb, jsonb
) from public, anon, authenticated;
grant execute on function public.replace_base_resume(
  text, text, text, text, integer, text, jsonb, jsonb, numeric, text, jsonb, jsonb, jsonb
) to service_role;

notify pgrst, 'reload schema';

-- Career Launch 1:1 service delivery state. Purchases remain in payments.
create table if not exists public.career_guidance_bookings (
  id uuid primary key default gen_random_uuid(),
  user_id text not null references public.app_users(id) on delete cascade,
  payment_id uuid references public.payments(id) on delete set null,
  report_id uuid references public.resume_checker_reports(id) on delete set null,
  mentor_user_id text references public.app_users(id) on delete set null,
  status text not null default 'payment_pending' check (status in ('payment_pending', 'ready_to_schedule', 'scheduled', 'completed', 'cancelled', 'refunded')),
  intake jsonb not null default '{}'::jsonb,
  mentor_brief jsonb not null default '{}'::jsonb,
  action_plan jsonb not null default '{}'::jsonb,
  provider text not null default 'calcom',
  provider_booking_id text,
  provider_booking_url text,
  scheduled_at timestamptz,
  completed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists career_guidance_bookings_user_created_idx on public.career_guidance_bookings (user_id, created_at desc);
create index if not exists career_guidance_bookings_status_scheduled_idx on public.career_guidance_bookings (status, scheduled_at) where status in ('ready_to_schedule', 'scheduled');
create unique index if not exists career_guidance_bookings_payment_uidx on public.career_guidance_bookings (payment_id) where payment_id is not null;
create unique index if not exists career_guidance_bookings_provider_uidx on public.career_guidance_bookings (provider, provider_booking_id) where provider_booking_id is not null;
alter table public.career_guidance_bookings enable row level security;
revoke all on table public.career_guidance_bookings from public, anon, authenticated;
grant select, insert, update, delete on table public.career_guidance_bookings to service_role;
insert into public.admin_pricing_configs (key, label, amount, currency, is_active)
values ('career_launch_call', 'Career Launch 1:1', 50000, 'INR', true)
on conflict (key) do nothing;

create table if not exists public.linkedin_integrations (
  user_id text primary key references public.app_users(id) on delete cascade,
  member_id text not null,
  access_token_encrypted text not null,
  expires_at timestamptz,
  connected_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create table if not exists public.linkedin_content_posts (
  id uuid primary key default gen_random_uuid(),
  user_id text not null references public.app_users(id) on delete cascade,
  linkedin_audit_id uuid references public.linkedin_audits(id) on delete set null,
  content text not null check (length(content) between 20 and 3000),
  evidence jsonb not null default '[]'::jsonb,
  status text not null default 'draft' check (status in ('draft', 'scheduled', 'publishing', 'published', 'failed', 'cancelled')),
  scheduled_at timestamptz,
  approved_at timestamptz,
  published_at timestamptz,
  provider_post_urn text,
  error_message text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (status <> 'scheduled' or (scheduled_at is not null and approved_at is not null))
);
create index if not exists linkedin_content_posts_user_created_idx on public.linkedin_content_posts (user_id, created_at desc);
create index if not exists linkedin_content_posts_due_idx on public.linkedin_content_posts (scheduled_at) where status = 'scheduled';
create unique index if not exists linkedin_content_posts_provider_uidx on public.linkedin_content_posts (provider_post_urn) where provider_post_urn is not null;
alter table public.linkedin_integrations enable row level security;
alter table public.linkedin_content_posts enable row level security;
revoke all on table public.linkedin_integrations from public, anon, authenticated;
revoke all on table public.linkedin_content_posts from public, anon, authenticated;
grant select, insert, update, delete on table public.linkedin_integrations to service_role;
grant select, insert, update, delete on table public.linkedin_content_posts to service_role;
grant select, insert, update, delete on table public.linkedin_audits to service_role;
grant select, insert, update, delete on table public.github_integrations to service_role;
grant select, insert, update, delete on table public.admin_project_templates to service_role;
grant select, insert, update, delete on table public.user_project_assignments to service_role;
grant select, insert, update, delete on table public.generated_projects to service_role;
grant select, insert, update, delete on table public.payments to service_role;
grant select, insert, update, delete on table public.admin_integration_configs to service_role;
grant select, insert, update, delete on table public.admin_pricing_configs to service_role;
grant select, insert, update, delete on table public.subscription_plans to service_role;
grant select, insert, update, delete on table public.pricing_coupons to service_role;
grant select, insert, update, delete on table public.coupon_redemptions to service_role;
grant select, insert, update, delete on table public.subscription_events to service_role;
grant select, insert, update, delete on table public.project_unlocks to service_role;
grant select, insert, update, delete on table public.admin_audit_logs to service_role;

-- Phase 7: assisted apply — per-JD application tracker + generated kit.
create table if not exists public.applications (
  id          uuid primary key default gen_random_uuid(),
  user_id     text not null references public.app_users(id) on delete cascade,
  company     text not null,
  role_title  text not null,
  jd_text     text not null,
  status      text not null default 'saved',  -- saved | applied | interviewing | offer | rejected
  notes       text,
  kit         jsonb,                           -- ApplicationKit (cover letter, form answers, resume)
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);
create index if not exists applications_user_idx on public.applications (user_id, created_at desc);

alter table public.applications enable row level security;

-- Phase 8: interview prep — generated per-application (questions, answer
-- guides, questions to ask, tips). Idempotent for existing installs.
alter table public.applications add column if not exists interview_prep jsonb;

-- Phase 9: per-user, per-feature usage counters (rate limiting). One row per
-- call; daily caps are enforced by counting rows created since UTC midnight
-- (see src/lib/usage.ts). Cheap to store, easy to reason about, and doubles
-- as a usage-analytics log later.
create table if not exists public.usage_events (
  id         uuid primary key default gen_random_uuid(),
  user_id    text not null references public.app_users(id) on delete cascade,
  feature    text not null,
  created_at timestamptz not null default now()
);
create index if not exists usage_events_user_feature_idx
  on public.usage_events (user_id, feature, created_at desc);
alter table public.usage_events enable row level security;
revoke all on table public.applications from anon, authenticated;
revoke all on table public.usage_events from anon, authenticated;
grant select, insert, update, delete on table public.applications to service_role;
grant select, insert, update, delete on table public.usage_events to service_role;

-- Payment operations, subscription reminders, and compliance-grade audit context.
alter table public.app_users drop constraint if exists app_users_subscription_status_check;
alter table public.app_users add constraint app_users_subscription_status_check
  check (subscription_status in ('inactive', 'active', 'trial', 'past_due', 'suspended', 'cancelled', 'expired'));

alter table public.subscription_events drop constraint if exists subscription_events_event_type_check;
alter table public.subscription_events add constraint subscription_events_event_type_check
  check (event_type in ('created', 'payment_completed', 'plan_activated', 'renewed', 'upgrade', 'downgrade', 'suspended', 'cancel', 'reactivate', 'trial_started', 'trial_converted', 'expired', 'admin_change'));

alter table public.payments add column if not exists invoice_number text;
alter table public.payments add column if not exists payment_method text;
alter table public.payments add column if not exists billing_cycle text;
alter table public.payments add column if not exists auto_renew boolean not null default false;
alter table public.payments add column if not exists tax_amount integer not null default 0;
alter table public.payments add column if not exists discount_amount integer not null default 0;
alter table public.payments add column if not exists coupon_code text;
alter table public.payments add column if not exists final_amount integer;
alter table public.payments add column if not exists proof_path text;
alter table public.payments add column if not exists receipt_url text;
alter table public.payments add column if not exists verification_status text not null default 'not_required';
alter table public.payments add column if not exists verification_notes text;
alter table public.payments add column if not exists internal_notes text;
alter table public.payments add column if not exists gateway_response jsonb not null default '{}'::jsonb;
alter table public.payments add column if not exists verified_by text references public.app_users(id) on delete set null;
alter table public.payments add column if not exists verified_at timestamptz;
alter table public.payments add column if not exists updated_at timestamptz not null default now();

update public.payments
set final_amount = coalesce(final_amount, amount, 0),
    invoice_number = coalesce(invoice_number, 'TL-' || upper(substr(replace(id::text, '-', ''), 1, 12)))
where final_amount is null or invoice_number is null;

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'payments_verification_status_check') then
    alter table public.payments add constraint payments_verification_status_check
      check (verification_status in ('not_required', 'pending', 'verified', 'rejected'));
  end if;
  if not exists (select 1 from pg_constraint where conname = 'payments_money_breakdown_check') then
    alter table public.payments add constraint payments_money_breakdown_check
      check (tax_amount >= 0 and discount_amount >= 0 and final_amount >= 0);
  end if;
end $$;

create unique index if not exists payments_invoice_number_unique_idx
  on public.payments (invoice_number) where invoice_number is not null;
create index if not exists payments_verification_idx
  on public.payments (verification_status, created_at desc);

alter table public.admin_audit_logs add column if not exists affected_user_id text references public.app_users(id) on delete set null;
alter table public.admin_audit_logs add column if not exists module text;
alter table public.admin_audit_logs add column if not exists reason text;
alter table public.admin_audit_logs add column if not exists previous_value jsonb;
alter table public.admin_audit_logs add column if not exists new_value jsonb;
alter table public.admin_audit_logs add column if not exists ip_address text;
alter table public.admin_audit_logs add column if not exists user_agent text;
alter table public.admin_audit_logs add column if not exists browser text;
alter table public.admin_audit_logs add column if not exists device text;
alter table public.admin_audit_logs add column if not exists session_id text;
alter table public.admin_audit_logs add column if not exists request_id text;
alter table public.admin_audit_logs add column if not exists success boolean not null default true;
alter table public.admin_audit_logs add column if not exists severity text not null default 'info';
alter table public.admin_audit_logs add column if not exists method text not null default 'manual';
alter table public.admin_audit_logs add column if not exists feature text;

update public.admin_audit_logs
set module = coalesce(module, target_type),
    reason = coalesce(reason, metadata->>'reason'),
    previous_value = coalesce(previous_value, metadata->'previous'),
    new_value = coalesce(new_value, metadata->'next'),
    method = case when admin_user_id is null then 'system' else coalesce(method, 'manual') end
where module is null or reason is null or previous_value is null or new_value is null;

update public.admin_audit_logs log
set affected_user_id = log.target_id
where log.affected_user_id is null
  and log.target_type = 'user'
  and exists (select 1 from public.app_users user_row where user_row.id = log.target_id);

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'admin_audit_logs_severity_check') then
    alter table public.admin_audit_logs add constraint admin_audit_logs_severity_check
      check (severity in ('info', 'warning', 'critical'));
  end if;
  if not exists (select 1 from pg_constraint where conname = 'admin_audit_logs_method_check') then
    alter table public.admin_audit_logs add constraint admin_audit_logs_method_check
      check (method in ('manual', 'api', 'automation', 'scheduled_job', 'webhook', 'system'));
  end if;
end $$;

create index if not exists admin_audit_logs_module_idx on public.admin_audit_logs (module, created_at desc);
create index if not exists admin_audit_logs_action_idx on public.admin_audit_logs (action, created_at desc);
create index if not exists admin_audit_logs_affected_user_idx on public.admin_audit_logs (affected_user_id, created_at desc);
create index if not exists admin_audit_logs_success_idx on public.admin_audit_logs (success, severity, created_at desc);
create index if not exists admin_audit_logs_request_idx on public.admin_audit_logs (request_id) where request_id is not null;

create table if not exists public.notification_templates (
  key text primary key,
  name text not null,
  event_type text not null,
  subject text not null,
  body text not null,
  channels jsonb not null default '["in_app"]'::jsonb,
  placeholders jsonb not null default '[]'::jsonb,
  is_active boolean not null default true,
  updated_by text references public.app_users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint notification_templates_key_check check (key ~ '^[a-z][a-z0-9_]{1,59}$')
);

create table if not exists public.subscription_reminder_rules (
  id uuid primary key default gen_random_uuid(),
  name text not null unique,
  offset_days integer not null check (offset_days between -365 and 365),
  template_key text not null references public.notification_templates(key) on delete restrict,
  channels jsonb not null default '["in_app"]'::jsonb,
  delivery_time_utc time not null default '09:00',
  is_active boolean not null default true,
  updated_by text references public.app_users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.notification_deliveries (
  id uuid primary key default gen_random_uuid(),
  user_id text not null references public.app_users(id) on delete cascade,
  rule_id uuid references public.subscription_reminder_rules(id) on delete set null,
  template_key text references public.notification_templates(key) on delete set null,
  channel text not null check (channel in ('email', 'in_app', 'push', 'sms', 'whatsapp')),
  recipient text,
  scheduled_for timestamptz not null,
  status text not null default 'queued' check (status in ('queued', 'processing', 'delivered', 'failed', 'skipped')),
  delivery_result text,
  retry_count integer not null default 0 check (retry_count between 0 and 20),
  provider_message_id text,
  payload jsonb not null default '{}'::jsonb,
  sent_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (rule_id, user_id, channel, scheduled_for)
);

create table if not exists public.user_notifications (
  id uuid primary key default gen_random_uuid(),
  user_id text not null references public.app_users(id) on delete cascade,
  title text not null,
  body text not null,
  type text not null default 'subscription',
  metadata jsonb not null default '{}'::jsonb,
  read_at timestamptz,
  created_at timestamptz not null default now()
);

create table if not exists public.admin_audit_settings (
  id text primary key default 'default' check (id = 'default'),
  retention_days integer not null default 365 check (retention_days between 30 and 3650),
  archive_enabled boolean not null default true,
  updated_by text references public.app_users(id) on delete set null,
  updated_at timestamptz not null default now()
);

create table if not exists public.admin_audit_archives (
  id uuid primary key default gen_random_uuid(),
  original_log_id uuid not null unique,
  payload jsonb not null,
  original_created_at timestamptz not null,
  archived_by text references public.app_users(id) on delete set null,
  archived_at timestamptz not null default now()
);

create index if not exists reminder_rules_active_idx on public.subscription_reminder_rules (is_active, offset_days);
create index if not exists notification_deliveries_status_idx on public.notification_deliveries (status, scheduled_for);
create index if not exists notification_deliveries_user_idx on public.notification_deliveries (user_id, created_at desc);
create index if not exists user_notifications_user_idx on public.user_notifications (user_id, read_at, created_at desc);
create index if not exists admin_audit_archives_created_idx on public.admin_audit_archives (original_created_at desc);

insert into public.notification_templates (key, name, event_type, subject, body, channels, placeholders)
values
  ('welcome', 'Welcome', 'welcome', 'Welcome to Talent Launch, {{user_name}}', 'Your {{plan_name}} access is ready.', '["email","in_app"]', '["user_name","plan_name"]'),
  ('trial_ending', 'Trial ending', 'trial_ending', 'Your trial ends on {{expiry_date}}', 'Your {{plan_name}} trial is ending. Review your options before {{expiry_date}}.', '["email","in_app"]', '["user_name","plan_name","expiry_date"]'),
  ('subscription_expiring', 'Subscription expiring', 'subscription_expiring', 'Your subscription expires on {{expiry_date}}', 'Your {{plan_name}} access expires on {{expiry_date}}. Renew to keep your features.', '["email","in_app"]', '["user_name","plan_name","expiry_date","amount"]'),
  ('payment_success', 'Payment success', 'payment_success', 'Payment received: {{invoice_number}}', 'We received {{amount}} for {{plan_name}}. Invoice: {{invoice_number}}.', '["email","in_app"]', '["user_name","plan_name","amount","invoice_number"]'),
  ('payment_failed', 'Payment failed', 'payment_failed', 'Payment could not be completed', 'Your payment for {{plan_name}} was not completed. Please retry.', '["email","in_app"]', '["user_name","plan_name","amount"]'),
  ('renewal_reminder', 'Renewal reminder', 'renewal_reminder', 'Renewal due on {{expiry_date}}', 'Your {{plan_name}} renewal is due on {{expiry_date}} for {{amount}}.', '["email","in_app"]', '["user_name","plan_name","expiry_date","amount"]'),
  ('invoice_generated', 'Invoice generated', 'invoice_generated', 'Invoice {{invoice_number}} is ready', 'Your invoice {{invoice_number}} for {{amount}} is ready.', '["email","in_app"]', '["user_name","amount","invoice_number"]'),
  ('plan_upgraded', 'Plan upgraded', 'plan_upgraded', 'Your plan was upgraded', 'Your subscription is now {{plan_name}}.', '["email","in_app"]', '["user_name","plan_name"]'),
  ('plan_downgraded', 'Plan downgraded', 'plan_downgraded', 'Your plan was changed', 'Your subscription is now {{plan_name}}.', '["email","in_app"]', '["user_name","plan_name"]'),
  ('subscription_cancelled', 'Subscription cancelled', 'subscription_cancelled', 'Subscription cancelled', 'Your {{plan_name}} subscription was cancelled.', '["email","in_app"]', '["user_name","plan_name"]')
on conflict (key) do nothing;

insert into public.subscription_reminder_rules (name, offset_days, template_key, channels)
values
  ('30 days before expiry', 30, 'subscription_expiring', '["email","in_app"]'),
  ('15 days before expiry', 15, 'subscription_expiring', '["email","in_app"]'),
  ('7 days before expiry', 7, 'subscription_expiring', '["email","in_app"]'),
  ('3 days before expiry', 3, 'subscription_expiring', '["email","in_app"]'),
  ('1 day before expiry', 1, 'subscription_expiring', '["email","in_app"]'),
  ('On expiry', 0, 'subscription_expiring', '["email","in_app"]'),
  ('1 day after expiry', -1, 'subscription_expiring', '["email","in_app"]'),
  ('3 days after expiry', -3, 'subscription_expiring', '["email","in_app"]'),
  ('7 days after expiry', -7, 'subscription_expiring', '["email","in_app"]'),
  ('15 days after expiry', -15, 'subscription_expiring', '["email","in_app"]'),
  ('30 days after expiry', -30, 'subscription_expiring', '["email","in_app"]')
on conflict do nothing;

insert into public.admin_audit_settings (id) values ('default') on conflict (id) do nothing;
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('payment-proofs', 'payment-proofs', false, 5242880, array['image/png','image/jpeg','image/webp','application/pdf'])
on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

alter table public.notification_templates enable row level security;
alter table public.subscription_reminder_rules enable row level security;
alter table public.notification_deliveries enable row level security;
alter table public.user_notifications enable row level security;
alter table public.admin_audit_settings enable row level security;
alter table public.admin_audit_archives enable row level security;

revoke all on table public.notification_templates from anon, authenticated;
revoke all on table public.subscription_reminder_rules from anon, authenticated;
revoke all on table public.notification_deliveries from anon, authenticated;
revoke all on table public.user_notifications from anon, authenticated;
revoke all on table public.admin_audit_settings from anon, authenticated;
revoke all on table public.admin_audit_archives from anon, authenticated;
grant all on table public.notification_templates to service_role;
grant all on table public.subscription_reminder_rules to service_role;
grant all on table public.notification_deliveries to service_role;
grant all on table public.user_notifications to service_role;
grant all on table public.admin_audit_settings to service_role;
grant all on table public.admin_audit_archives to service_role;

create or replace function public.sync_current_base_resume_profile()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $function$
declare
  target_user_id text;
  current_row public.base_resumes%rowtype;
begin
  if tg_op = 'DELETE' then target_user_id := old.user_id;
  else target_user_id := new.user_id;
  end if;

  select * into current_row
  from public.base_resumes
  where user_id = target_user_id and is_current = true
  order by version desc
  limit 1;

  update public.app_users
  set linkedin_url = nullif(current_row.links #>> '{linkedin,url}', ''),
      github_url = nullif(current_row.links #>> '{github,url}', ''),
      github_username = nullif(current_row.links #>> '{github,username}', ''),
      base_resume_version = coalesce(current_row.version, 0),
      resume_status = case when current_row.id is null then 'missing' else 'current' end,
      github_scan = current_row.github_scan,
      linkedin_scan = current_row.linkedin_scan,
      github_scanned_at = case when current_row.github_scan is null then null else now() end,
      linkedin_scanned_at = case when current_row.linkedin_scan is null then null else now() end,
      updated_at = now()
  where id = target_user_id;

  if tg_op = 'DELETE' then return old; end if;
  return new;
end
$function$;

drop trigger if exists base_resumes_profile_sync_insert_delete on public.base_resumes;
create trigger base_resumes_profile_sync_insert_delete
after insert or delete on public.base_resumes
for each row execute function public.sync_current_base_resume_profile();

drop trigger if exists base_resumes_profile_sync_update on public.base_resumes;
create trigger base_resumes_profile_sync_update
after update of is_current, links, github_scan, linkedin_scan on public.base_resumes
for each row execute function public.sync_current_base_resume_profile();

revoke all on function public.sync_current_base_resume_profile() from public, anon, authenticated;
grant execute on function public.sync_current_base_resume_profile() to service_role;

create or replace function public.resume_architecture_ready()
returns boolean
language sql
stable
security invoker
set search_path = ''
as $function$
  select
    (
      select pg_catalog.bool_and(pg_catalog.to_regclass(required.name) is not null)
      from pg_catalog.unnest(array[
        'public.app_users',
        'public.resume_checker_reports',
        'public.base_resumes',
        'public.resume_interview_sessions',
        'public.resume_versions',
        'public.resume_files',
        'public.resume_upload_sessions',
        'public.career_timeline_events',
        'public.domain_event_outbox',
        'public.resume_audit_log',
        'public.resume_parse_results',
        'public.resume_intelligence_analyses'
      ]::text[]) as required(name)
    )
    and (
      select pg_catalog.count(*) = 10
      from pg_catalog.pg_attribute
      where attrelid = pg_catalog.to_regclass('public.app_users')
        and attname = any(array[
          'linkedin_url', 'github_url', 'github_username', 'base_resume_version',
          'resume_status', 'github_scan', 'linkedin_scan', 'github_scanned_at',
          'linkedin_scanned_at', 'updated_at'
        ]::text[])
        and not attisdropped
    )
    and (
      select pg_catalog.count(*) = 6
      from pg_catalog.pg_attribute
      where attrelid = pg_catalog.to_regclass('public.base_resumes')
        and attname = any(array[
          'resume_id', 'resume_version_id', 'source_file_id',
          'links', 'github_scan', 'linkedin_scan'
        ]::text[])
        and not attisdropped
    )
    and (
      select pg_catalog.count(*) = 2
      from pg_catalog.pg_trigger
      where tgrelid = pg_catalog.to_regclass('public.base_resumes')
        and tgname = any(array[
          'base_resumes_profile_sync_insert_delete',
          'base_resumes_profile_sync_update'
        ]::text[])
        and not tgisinternal
    )
    and exists (select 1 from storage.buckets where id = 'resumes' and public = false);
$function$;

revoke all on function public.resume_architecture_ready() from public, anon, authenticated;
grant execute on function public.resume_architecture_ready() to service_role;

notify pgrst, 'reload schema';
-- Application security hardening (webhook replay ledger + atomic usage caps).
create table if not exists public.payment_webhook_events (
  event_id text primary key check (length(event_id) between 8 and 200),
  event_type text not null,
  payload_sha256 text not null check (payload_sha256 ~ '^[0-9a-f]{64}$'),
  status text not null default 'processing' check (status in ('processing', 'processed')),
  created_at timestamptz not null default now(),
  processed_at timestamptz
);
create index if not exists payment_webhook_events_created_idx on public.payment_webhook_events (created_at desc);
alter table public.payment_webhook_events enable row level security;
revoke all on table public.payment_webhook_events from public, anon, authenticated;
grant select, insert, update, delete on table public.payment_webhook_events to service_role;

create or replace function public.consume_usage_event(p_user_id text, p_feature text, p_limit integer, p_window_start timestamptz)
returns boolean
language plpgsql
security invoker
set search_path = ''
as $function$
begin
  if p_user_id is null or length(p_user_id) < 3 or p_feature is null or p_feature !~ '^[a-z0-9_:-]{2,80}$'
    or p_limit < 1 or p_limit > 100000 or p_window_start is null then
    raise exception 'INVALID_USAGE_LIMIT_INPUT';
  end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_user_id || ':' || p_feature || ':' || p_window_start::text, 0));
  if (select count(*) from public.usage_events where user_id = p_user_id and feature = p_feature and created_at >= p_window_start) >= p_limit then
    return false;
  end if;
  insert into public.usage_events (user_id, feature) values (p_user_id, p_feature);
  return true;
end;
$function$;
revoke all on function public.consume_usage_event(text, text, integer, timestamptz) from public, anon, authenticated;
grant execute on function public.consume_usage_event(text, text, integer, timestamptz) to service_role;

do $block$
begin
  if pg_catalog.to_regprocedure('public.record_ai_attempt_result(uuid,uuid,boolean,text)') is not null then
    execute $sql$alter function public.record_ai_attempt_result(uuid, uuid, boolean, text) set search_path = ''$sql$;
  end if;
  if pg_catalog.to_regprocedure('public.get_ai_admin_metrics(timestamp with time zone)') is not null then
    execute $sql$alter function public.get_ai_admin_metrics(timestamptz) set search_path = ''$sql$;
  end if;
end
$block$;

-- Durable domain-event worker.
alter table public.domain_event_outbox
  add column if not exists locked_at timestamptz,
  add column if not exists locked_by text;
alter table public.domain_event_outbox drop constraint if exists domain_event_status_check;
alter table public.domain_event_outbox add constraint domain_event_status_check
  check (delivery_status in ('pending', 'delivering', 'delivered', 'failed', 'dead_letter'));
create index if not exists domain_event_outbox_stale_lease_idx
  on public.domain_event_outbox (locked_at)
  where delivery_status = 'delivering';

create or replace function public.claim_domain_events(p_worker_id text, p_limit integer default 25)
returns setof public.domain_event_outbox
language plpgsql
security definer
set search_path = public, pg_temp
as $function$
begin
  if nullif(btrim(p_worker_id), '') is null then
    raise exception 'worker id is required';
  end if;
  if p_limit = 0 then
    return;
  end if;
  return query
  with candidates as (
    select event.id
    from public.domain_event_outbox as event
    where (event.delivery_status in ('pending', 'failed') and event.available_at <= now())
       or (event.delivery_status = 'delivering' and (event.locked_at is null or event.locked_at < now() - interval '15 minutes'))
    order by event.available_at, event.created_at
    for update skip locked
    limit least(greatest(p_limit, 1), 100)
  )
  update public.domain_event_outbox as event
     set delivery_status = 'delivering', attempt_count = event.attempt_count + 1,
         locked_at = now(), locked_by = left(p_worker_id, 120), last_error_code = null
    from candidates
   where event.id = candidates.id
  returning event.*;
end;
$function$;
revoke all on function public.claim_domain_events(text, integer) from public, anon, authenticated;
grant execute on function public.claim_domain_events(text, integer) to service_role;
revoke all on table public.domain_event_outbox from anon, authenticated;
grant select, insert, update, delete on table public.domain_event_outbox to service_role;

-- Canonical Resume JSON backfill and compatibility synchronization.
create extension if not exists pgcrypto;
create or replace function public._migration_stable_resume_json(value jsonb)
returns text
language sql
immutable
strict
parallel safe
security invoker
set search_path = ''
as $function$
  select case pg_catalog.jsonb_typeof(value)
    when 'object' then coalesce((
      select '{' || pg_catalog.string_agg(
        pg_catalog.to_jsonb(entry.key)::text || ':' || public._migration_stable_resume_json(entry.value),
        ',' order by entry.key collate "C"
      ) || '}'
      from pg_catalog.jsonb_each(value) as entry(key, value)
    ), '{}')
    when 'array' then coalesce((
      select '[' || pg_catalog.string_agg(
        public._migration_stable_resume_json(item.value),
        ',' order by item.ordinality
      ) || ']'
      from pg_catalog.jsonb_array_elements(value) with ordinality as item(value, ordinality)
    ), '[]')
    else value::text
  end;
$function$;
revoke all on function public._migration_stable_resume_json(jsonb) from public, anon, authenticated;

do $migration$
declare
  immutable_trigger_exists boolean;
begin
  select exists (
    select 1 from pg_catalog.pg_trigger
    where tgrelid = pg_catalog.to_regclass('public.resume_versions')
      and tgname = 'resume_versions_immutable_ready'
      and not tgisinternal
  ) into immutable_trigger_exists;
  if immutable_trigger_exists then
    execute 'alter table public.resume_versions disable trigger resume_versions_immutable_ready';
  end if;
  begin
    with candidates as (
      select id,
        (document_json #- array['extensions', 'talentlaunch:structured'])
          #- array['extensions', 'talentlaunch:legacyParsedData'] as canonical_document
      from public.resume_versions
      where document_json #> array['extensions', 'talentlaunch:structured'] is not null
         or document_json #> array['extensions', 'talentlaunch:legacyParsedData'] is not null
    )
    update public.resume_versions as version
    set document_json = candidate.canonical_document,
        document_hash = pg_catalog.encode(
          digest(pg_catalog.convert_to(public._migration_stable_resume_json(candidate.canonical_document), 'UTF8'), 'sha256'),
          'hex'
        )
    from candidates as candidate
    where version.id = candidate.id;
  exception when others then
    if immutable_trigger_exists then
      execute 'alter table public.resume_versions enable trigger resume_versions_immutable_ready';
    end if;
    raise;
  end;
  if immutable_trigger_exists then
    execute 'alter table public.resume_versions enable trigger resume_versions_immutable_ready';
  end if;
end
$migration$;
drop function if exists public._migration_stable_resume_json(jsonb);

update public.base_resumes as base
set parsed_data = version.document_json
from public.resume_versions as version
where base.resume_version_id = version.id
  and version.document_json ? 'documentId'
  and version.document_json ? 'metadata'
  and base.parsed_data is distinct from version.document_json;

update public.resume_checker_reports as report
set metadata = jsonb_set(coalesce(report.metadata, '{}'::jsonb), '{resumeDocument}', version.document_json, true)
from public.resume_versions as version
where report.resume_version_id = version.id
  and version.document_json ? 'documentId'
  and version.document_json ? 'metadata'
  and report.metadata #> '{resumeDocument}' is distinct from version.document_json;

create or replace function public.sync_base_resume_canonical_document()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $function$
declare
  canonical_document jsonb;
begin
  if new.resume_version_id is null then return new; end if;
  select version.document_json into canonical_document
  from public.resume_versions as version
  where version.id = new.resume_version_id and version.user_id = new.user_id;
  if canonical_document is not null then new.parsed_data := canonical_document; end if;
  return new;
end
$function$;
drop trigger if exists base_resumes_canonical_document_sync on public.base_resumes;
create trigger base_resumes_canonical_document_sync
before insert or update of resume_version_id, parsed_data on public.base_resumes
for each row execute function public.sync_base_resume_canonical_document();
revoke all on function public.sync_base_resume_canonical_document() from public, anon, authenticated;
grant execute on function public.sync_base_resume_canonical_document() to service_role;

create or replace function public.resume_canonical_json_ready()
returns boolean
language sql
stable
security invoker
set search_path = ''
as $function$
  select exists (
    select 1 from pg_catalog.pg_trigger
    where tgrelid = pg_catalog.to_regclass('public.base_resumes')
      and tgname = 'base_resumes_canonical_document_sync'
      and not tgisinternal
  );
$function$;
revoke all on function public.resume_canonical_json_ready() from public, anon, authenticated;
grant execute on function public.resume_canonical_json_ready() to service_role;

-- AI Profile Sync Engine: versioned derived profiles and explicit decisions.
create table if not exists public.unified_career_profile_versions (
  id uuid primary key default gen_random_uuid(),
  user_id text not null references public.app_users(id) on delete cascade,
  version_number integer not null check (version_number > 0),
  resume_id uuid not null,
  resume_version_id uuid not null,
  schema_version text not null,
  source_fingerprint text not null check (source_fingerprint ~ '^[0-9a-f]{64}$'),
  profile_json jsonb not null check (jsonb_typeof(profile_json) = 'object'),
  completeness_score integer not null check (completeness_score between 0 and 100),
  conflict_count integer not null default 0 check (conflict_count >= 0),
  suggestion_count integer not null default 0 check (suggestion_count >= 0),
  generated_at timestamptz not null,
  created_at timestamptz not null default now(),
  constraint unified_profile_resume_owner_fk foreign key (resume_id, user_id) references public.resumes(id, user_id) on delete cascade,
  constraint unified_profile_version_owner_fk foreign key (resume_version_id, user_id) references public.resume_versions(id, user_id) on delete cascade,
  constraint unified_profile_user_version_unique unique (user_id, version_number),
  constraint unified_profile_user_source_unique unique (user_id, source_fingerprint)
);
create table if not exists public.profile_sync_suggestions (
  id uuid primary key default gen_random_uuid(),
  user_id text not null references public.app_users(id) on delete cascade,
  profile_version_id uuid not null references public.unified_career_profile_versions(id) on delete cascade,
  suggestion_key text not null check (suggestion_key ~ '^sync_[0-9a-f]{8}$'),
  target_source text not null check (target_source in ('resume', 'github', 'linkedin', 'project_library', 'applications', 'unified_profile')),
  operation text not null check (operation in ('add', 'review', 'merge', 'verify')),
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected')),
  suggestion_json jsonb not null check (jsonb_typeof(suggestion_json) = 'object'),
  decision_reason text check (decision_reason is null or char_length(decision_reason) <= 500),
  decided_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint profile_sync_suggestion_unique unique (profile_version_id, suggestion_key),
  constraint profile_sync_suggestion_decision_check check ((status = 'pending' and decided_at is null) or (status in ('approved', 'rejected') and decided_at is not null))
);
create table if not exists public.profile_sync_audit_log (
  id uuid primary key default gen_random_uuid(),
  user_id text not null references public.app_users(id) on delete cascade,
  profile_version_id uuid references public.unified_career_profile_versions(id) on delete set null,
  suggestion_id uuid references public.profile_sync_suggestions(id) on delete set null,
  action text not null check (action in ('profile.generated', 'suggestion.approved', 'suggestion.rejected')),
  details jsonb not null default '{}'::jsonb check (jsonb_typeof(details) = 'object'),
  created_at timestamptz not null default now()
);
create index if not exists unified_profile_user_created_idx on public.unified_career_profile_versions (user_id, created_at desc);
create index if not exists unified_profile_resume_version_idx on public.unified_career_profile_versions (resume_version_id, user_id);
create index if not exists profile_sync_suggestions_user_status_idx on public.profile_sync_suggestions (user_id, status, updated_at desc);
create index if not exists profile_sync_suggestions_profile_idx on public.profile_sync_suggestions (profile_version_id, created_at);
create index if not exists profile_sync_audit_user_created_idx on public.profile_sync_audit_log (user_id, created_at desc);
create index if not exists profile_sync_audit_profile_idx on public.profile_sync_audit_log (profile_version_id, created_at desc) where profile_version_id is not null;
alter table public.unified_career_profile_versions enable row level security;
alter table public.profile_sync_suggestions enable row level security;
alter table public.profile_sync_audit_log enable row level security;
revoke all on table public.unified_career_profile_versions from public, anon, authenticated;
revoke all on table public.profile_sync_suggestions from public, anon, authenticated;
revoke all on table public.profile_sync_audit_log from public, anon, authenticated;
grant select, insert, update, delete on table public.unified_career_profile_versions to service_role;
grant select, insert, update, delete on table public.profile_sync_suggestions to service_role;
grant select, insert on table public.profile_sync_audit_log to service_role;

create or replace function public.save_unified_career_profile(
  p_user_id text, p_resume_id uuid, p_resume_version_id uuid, p_schema_version text,
  p_source_fingerprint text, p_profile_json jsonb, p_completeness_score integer,
  p_conflict_count integer, p_suggestion_count integer, p_generated_at timestamptz
)
returns table (profile_version_id uuid, version_number integer, was_created boolean)
language plpgsql security invoker set search_path = ''
as $function$
declare
  existing_id uuid;
  existing_version integer;
  next_version integer;
begin
  if p_user_id is null or char_length(p_user_id) < 3 or p_source_fingerprint !~ '^[0-9a-f]{64}$'
    or jsonb_typeof(p_profile_json) <> 'object' or p_completeness_score not between 0 and 100
    or p_conflict_count < 0 or p_suggestion_count < 0 then
    raise exception 'INVALID_UNIFIED_PROFILE_INPUT';
  end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_user_id || ':unified-profile', 0));
  select profile.id, profile.version_number into existing_id, existing_version
  from public.unified_career_profile_versions as profile
  where profile.user_id = p_user_id and profile.source_fingerprint = p_source_fingerprint;
  if existing_id is not null then
    return query select existing_id, existing_version, false;
    return;
  end if;
  select coalesce(max(profile.version_number), 0) + 1 into next_version
  from public.unified_career_profile_versions as profile where profile.user_id = p_user_id;
  insert into public.unified_career_profile_versions (
    user_id, version_number, resume_id, resume_version_id, schema_version, source_fingerprint,
    profile_json, completeness_score, conflict_count, suggestion_count, generated_at
  ) values (
    p_user_id, next_version, p_resume_id, p_resume_version_id, p_schema_version, p_source_fingerprint,
    p_profile_json, p_completeness_score, p_conflict_count, p_suggestion_count, p_generated_at
  ) returning id into existing_id;
  return query select existing_id, next_version, true;
end;
$function$;
revoke all on function public.save_unified_career_profile(text, uuid, uuid, text, text, jsonb, integer, integer, integer, timestamptz) from public, anon, authenticated;
grant execute on function public.save_unified_career_profile(text, uuid, uuid, text, text, jsonb, integer, integer, integer, timestamptz) to service_role;

create or replace function public.review_profile_sync_suggestion(p_user_id text, p_suggestion_id uuid, p_status text, p_reason text default null)
returns text language plpgsql security invoker set search_path = ''
as $function$
declare
  suggestion public.profile_sync_suggestions%rowtype;
  decision_time timestamptz := pg_catalog.now();
begin
  if p_status not in ('approved', 'rejected') or (p_reason is not null and char_length(p_reason) > 500) then
    raise exception 'INVALID_PROFILE_SYNC_DECISION';
  end if;
  select * into suggestion from public.profile_sync_suggestions
  where id = p_suggestion_id and user_id = p_user_id for update;
  if not found then return 'not_found'; end if;
  if suggestion.status <> 'pending' then return 'already_decided'; end if;
  update public.profile_sync_suggestions
  set status = p_status, suggestion_json = pg_catalog.jsonb_set(suggestion_json, '{status}', pg_catalog.to_jsonb(p_status), true),
      decision_reason = p_reason, decided_at = decision_time, updated_at = decision_time
  where id = p_suggestion_id;
  insert into public.profile_sync_audit_log (user_id, profile_version_id, suggestion_id, action, details, created_at)
  values (p_user_id, suggestion.profile_version_id, p_suggestion_id,
    case when p_status = 'approved' then 'suggestion.approved' else 'suggestion.rejected' end,
    pg_catalog.jsonb_build_object('suggestionKey', suggestion.suggestion_key, 'reason', p_reason), decision_time);
  return 'reviewed';
end;
$function$;
revoke all on function public.review_profile_sync_suggestion(text, uuid, text, text) from public, anon, authenticated;
grant execute on function public.review_profile_sync_suggestion(text, uuid, text, text) to service_role;

notify pgrst, 'reload schema';
+

-- Portfolio Intelligence Platform schema snapshot.
-- Versioned Portfolio Intelligence analyses and explicit recommendation decisions.

create table if not exists public.portfolio_analyses (
  id uuid primary key default gen_random_uuid(),
  user_id text not null references public.app_users(id) on delete cascade,
  version_number integer not null check (version_number > 0),
  portfolio_url text not null check (char_length(portfolio_url) between 8 and 2048),
  source_fingerprint text not null check (source_fingerprint ~ '^[0-9a-f]{64}$'),
  schema_version text not null,
  engine_version text not null,
  analysis_json jsonb not null check (jsonb_typeof(analysis_json) = 'object'),
  overall_score numeric(5,1) not null check (overall_score between 0 and 100),
  performance_score numeric(5,1) not null check (performance_score between 0 and 100),
  seo_score numeric(5,1) not null check (seo_score between 0 and 100),
  accessibility_score numeric(5,1) not null check (accessibility_score between 0 and 100),
  project_quality_score numeric(5,1) not null check (project_quality_score between 0 and 100),
  lighthouse_status text not null check (lighthouse_status in ('available', 'unavailable', 'not_configured')),
  generated_at timestamptz not null,
  created_at timestamptz not null default now(),
  constraint portfolio_analysis_user_version_unique unique (user_id, version_number),
  constraint portfolio_analysis_user_fingerprint_unique unique (user_id, source_fingerprint)
);

create table if not exists public.portfolio_recommendations (
  id uuid primary key default gen_random_uuid(),
  user_id text not null references public.app_users(id) on delete cascade,
  analysis_id uuid not null references public.portfolio_analyses(id) on delete cascade,
  recommendation_key text not null check (recommendation_key ~ '^portfolio_[0-9a-f]{8}$'),
  category text not null check (category in ('performance', 'seo', 'accessibility', 'project_quality', 'professional_branding', 'technical_quality', 'content_quality', 'recruiter_experience', 'portfolio_completeness', 'ui_ux')),
  priority text not null check (priority in ('critical', 'high', 'medium', 'low')),
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected')),
  recommendation_json jsonb not null check (jsonb_typeof(recommendation_json) = 'object'),
  decision_reason text check (decision_reason is null or char_length(decision_reason) <= 500),
  decided_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint portfolio_recommendation_unique unique (analysis_id, recommendation_key),
  constraint portfolio_recommendation_decision_check check (
    (status = 'pending' and decided_at is null) or
    (status in ('approved', 'rejected') and decided_at is not null)
  )
);

create table if not exists public.portfolio_audit_log (
  id uuid primary key default gen_random_uuid(),
  user_id text not null references public.app_users(id) on delete cascade,
  analysis_id uuid references public.portfolio_analyses(id) on delete set null,
  recommendation_id uuid references public.portfolio_recommendations(id) on delete set null,
  action text not null check (action in ('analysis.generated', 'recommendation.approved', 'recommendation.rejected')),
  details jsonb not null default '{}'::jsonb check (jsonb_typeof(details) = 'object'),
  created_at timestamptz not null default now()
);

create index if not exists portfolio_analyses_user_created_idx on public.portfolio_analyses (user_id, created_at desc);
create index if not exists portfolio_analyses_url_created_idx on public.portfolio_analyses (user_id, portfolio_url, created_at desc);
create index if not exists portfolio_recommendations_user_status_idx on public.portfolio_recommendations (user_id, status, updated_at desc);
create index if not exists portfolio_recommendations_analysis_idx on public.portfolio_recommendations (analysis_id, created_at);
create index if not exists portfolio_audit_user_created_idx on public.portfolio_audit_log (user_id, created_at desc);

alter table public.portfolio_analyses enable row level security;
alter table public.portfolio_recommendations enable row level security;
alter table public.portfolio_audit_log enable row level security;
revoke all on table public.portfolio_analyses from public, anon, authenticated;
revoke all on table public.portfolio_recommendations from public, anon, authenticated;
revoke all on table public.portfolio_audit_log from public, anon, authenticated;
grant select, insert, update, delete on table public.portfolio_analyses to service_role;
grant select, insert, update, delete on table public.portfolio_recommendations to service_role;
grant select, insert on table public.portfolio_audit_log to service_role;

create or replace function public.save_portfolio_analysis(
  p_user_id text,
  p_portfolio_url text,
  p_source_fingerprint text,
  p_schema_version text,
  p_engine_version text,
  p_analysis_json jsonb,
  p_overall_score numeric,
  p_performance_score numeric,
  p_seo_score numeric,
  p_accessibility_score numeric,
  p_project_quality_score numeric,
  p_lighthouse_status text,
  p_generated_at timestamptz
)
returns table (analysis_id uuid, version_number integer, was_created boolean)
language plpgsql
security invoker
set search_path = ''
as $function$
declare
  existing_id uuid;
  existing_version integer;
  next_version integer;
begin
  if p_user_id is null or char_length(p_user_id) < 3
    or char_length(p_portfolio_url) not between 8 and 2048
    or p_source_fingerprint !~ '^[0-9a-f]{64}$'
    or jsonb_typeof(p_analysis_json) <> 'object'
    or p_overall_score not between 0 and 100
    or p_performance_score not between 0 and 100
    or p_seo_score not between 0 and 100
    or p_accessibility_score not between 0 and 100
    or p_project_quality_score not between 0 and 100
    or p_lighthouse_status not in ('available', 'unavailable', 'not_configured') then
    raise exception 'INVALID_PORTFOLIO_ANALYSIS_INPUT';
  end if;

  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_user_id || ':portfolio-analysis', 0));
  select analysis.id, analysis.version_number into existing_id, existing_version
  from public.portfolio_analyses as analysis
  where analysis.user_id = p_user_id and analysis.source_fingerprint = p_source_fingerprint;
  if existing_id is not null then
    return query select existing_id, existing_version, false;
    return;
  end if;

  select coalesce(max(analysis.version_number), 0) + 1 into next_version
  from public.portfolio_analyses as analysis where analysis.user_id = p_user_id;
  insert into public.portfolio_analyses (
    user_id, version_number, portfolio_url, source_fingerprint, schema_version,
    engine_version, analysis_json, overall_score, performance_score, seo_score,
    accessibility_score, project_quality_score, lighthouse_status, generated_at
  ) values (
    p_user_id, next_version, p_portfolio_url, p_source_fingerprint, p_schema_version,
    p_engine_version, p_analysis_json, p_overall_score, p_performance_score, p_seo_score,
    p_accessibility_score, p_project_quality_score, p_lighthouse_status, p_generated_at
  ) returning id into existing_id;
  return query select existing_id, next_version, true;
end;
$function$;

revoke all on function public.save_portfolio_analysis(text, text, text, text, text, jsonb, numeric, numeric, numeric, numeric, numeric, text, timestamptz) from public, anon, authenticated;
grant execute on function public.save_portfolio_analysis(text, text, text, text, text, jsonb, numeric, numeric, numeric, numeric, numeric, text, timestamptz) to service_role;

create or replace function public.review_portfolio_recommendation(
  p_user_id text,
  p_recommendation_id uuid,
  p_status text,
  p_reason text default null
)
returns text
language plpgsql
security invoker
set search_path = ''
as $function$
declare
  recommendation public.portfolio_recommendations%rowtype;
  decision_time timestamptz := pg_catalog.now();
begin
  if p_status not in ('approved', 'rejected') or (p_reason is not null and char_length(p_reason) > 500) then
    raise exception 'INVALID_PORTFOLIO_RECOMMENDATION_DECISION';
  end if;
  select * into recommendation from public.portfolio_recommendations
  where id = p_recommendation_id and user_id = p_user_id for update;
  if not found then return 'not_found'; end if;
  if recommendation.status <> 'pending' then return 'already_decided'; end if;
  update public.portfolio_recommendations
  set status = p_status,
      recommendation_json = pg_catalog.jsonb_set(recommendation_json, '{status}', pg_catalog.to_jsonb(p_status), true),
      decision_reason = p_reason,
      decided_at = decision_time,
      updated_at = decision_time
  where id = p_recommendation_id;
  insert into public.portfolio_audit_log (user_id, analysis_id, recommendation_id, action, details, created_at)
  values (p_user_id, recommendation.analysis_id, p_recommendation_id,
    case when p_status = 'approved' then 'recommendation.approved' else 'recommendation.rejected' end,
    pg_catalog.jsonb_build_object('recommendationKey', recommendation.recommendation_key, 'reason', p_reason), decision_time);
  return 'reviewed';
end;
$function$;

revoke all on function public.review_portfolio_recommendation(text, uuid, text, text) from public, anon, authenticated;
grant execute on function public.review_portfolio_recommendation(text, uuid, text, text) to service_role;

notify pgrst, 'reload schema';
