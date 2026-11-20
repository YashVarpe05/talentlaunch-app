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
  account_deletion_started_at timestamptz,
  account_deletion_previous_status text,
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
alter table public.app_users add column if not exists account_deletion_started_at timestamptz;
alter table public.app_users add column if not exists account_deletion_previous_status text;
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
  profile_source text check (profile_source is null or profile_source in ('manual', 'data_export', 'pdf', 'official_api', 'base_resume_draft')),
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
   '["Resume checks", "GitHub README tools", "Portfolio scans"]'::jsonb,
   '{"resume_optimize":{"included":false},"resume_export":{"included":false},"linkedin":{"included":false},"application_kit":{"included":false},"interview_prep":{"included":false},"github_readme":{"included":true},"cover_letter":{"included":false}}'::jsonb,
   '{"resume_match":5,"resume_export":5,"resume_check":5,"github_readme":3,"cover_letter":3}'::jsonb,
   '{"daily_requests":5,"monthly_requests":100,"max_output_tokens":2000}'::jsonb,
   '{"resume_upload_mb":5,"storage_mb":25,"project_upload_mb":20}'::jsonb, 'community'),
  ('resume_ats', 'Resume ATS', 'Get one resume to 90%+ and ATS-ready for a specific job.', null, 'active', 10, 'INR', 50000,
   '["ATS resume rewrite", "JD-matched keywords", "DOCX and PDF download"]'::jsonb,
   '{"resume_optimize":{"included":true},"resume_export":{"included":true},"linkedin":{"included":false},"application_kit":{"included":false},"interview_prep":{"included":false},"github_readme":{"included":true},"cover_letter":{"included":false}}'::jsonb,
   '{"resume_match":20,"resume_optimize":15,"resume_export":30,"resume_check":20,"application_kit":10,"interview_prep":10,"github_readme":10,"cover_letter":15}'::jsonb,
   '{"daily_requests":20,"monthly_requests":500,"max_output_tokens":4000}'::jsonb,
   '{"resume_upload_mb":10,"storage_mb":250,"project_upload_mb":20}'::jsonb, 'email'),
  ('resume_linkedin', 'Resume + LinkedIn', 'Resume optimization plus a role-matched LinkedIn improvement workflow.', 'Popular', 'active', 20, 'INR', 120000,
   '["Everything in Resume ATS", "LinkedIn optimization checklist", "Headline and About rewrite"]'::jsonb,
   '{"resume_optimize":{"included":true},"resume_export":{"included":true},"linkedin":{"included":true},"application_kit":{"included":false},"interview_prep":{"included":false},"github_readme":{"included":true},"cover_letter":{"included":false}}'::jsonb,
   '{"resume_match":20,"resume_optimize":15,"resume_export":30,"resume_check":20,"linkedin_analyze":10,"application_kit":10,"interview_prep":10,"github_readme":10,"cover_letter":15}'::jsonb,
   '{"daily_requests":30,"monthly_requests":750,"max_output_tokens":6000}'::jsonb,
   '{"resume_upload_mb":15,"storage_mb":500,"project_upload_mb":20}'::jsonb, 'priority_email'),
  ('full_package', 'Full Package', 'Resume, LinkedIn, application kit, project support, and interview preparation.', 'Best value', 'active', 30, 'INR', 250000,
   '["Everything in Resume + LinkedIn", "Application kit and cover letters", "Interview preparation and Q&A"]'::jsonb,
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

-- Durable, service-role-only replay protection for private LinkedIn Coach staging uploads.

alter table public.app_users
  add column if not exists account_deletion_started_at timestamptz,
  add column if not exists account_deletion_previous_status text;

alter table public.resume_upload_sessions
  add column if not exists signed_upload_expires_at timestamptz;

update public.resume_upload_sessions
set signed_upload_expires_at = greatest(
  expires_at,
  created_at + interval '3 hours'
)
where signed_upload_expires_at is null;

alter table public.resume_upload_sessions
  alter column signed_upload_expires_at set default (now() + interval '3 hours'),
  alter column signed_upload_expires_at set not null;

do $$
begin
  if not exists (
    select 1
    from pg_catalog.pg_constraint
    where conname = 'resume_upload_sessions_signed_upload_expiry_check'
      and conrelid = 'public.resume_upload_sessions'::pg_catalog.regclass
  ) then
    alter table public.resume_upload_sessions
      add constraint resume_upload_sessions_signed_upload_expiry_check check (
        signed_upload_expires_at >= expires_at
        and signed_upload_expires_at > created_at
      );
  end if;
  if not exists (
    select 1
    from pg_catalog.pg_constraint
    where conname = 'resume_upload_sessions_quarantine_path_check'
      and conrelid = 'public.resume_upload_sessions'::pg_catalog.regclass
  ) then
    alter table public.resume_upload_sessions
      add constraint resume_upload_sessions_quarantine_path_check check (
        object_path ~* '^quarantine/[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}/[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}[.]upload$'
        and split_part(object_path, '/', 2) = id::text
        and split_part(split_part(object_path, '/', 3), '.', 1) = file_id::text
      );
  end if;
end
$$;

create table if not exists public.account_deletion_tombstones (
  user_id text primary key check (
    char_length(user_id) between 1 and 256
    and user_id = btrim(user_id)
    and user_id !~ '[[:cntrl:]]'
  ),
  status text not null default 'cleanup_pending' check (
    status in ('cleanup_pending', 'identity_pending', 'identity_deleted')
  ),
  identity_deleted_at timestamptz,
  expires_at timestamptz not null default (now() + interval '30 days'),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint account_deletion_tombstones_time_check check (
    expires_at > created_at
    and updated_at >= created_at
    and (identity_deleted_at is null or identity_deleted_at >= created_at)
    and (status <> 'identity_deleted' or identity_deleted_at is not null)
  )
);

create table if not exists public.completed_account_deletion_markers (
  identity_hash text primary key check (identity_hash ~ '^[0-9a-f]{64}$'),
  completed_at timestamptz not null default now(),
  expires_at timestamptz not null default (now() + interval '30 days'),
  constraint completed_account_deletion_markers_time_check check (
    expires_at > completed_at
  )
);

-- Migrate markers created by the earlier draft without retaining the raw
-- Clerk identity once durable cleanup has completed.
insert into public.completed_account_deletion_markers (
  identity_hash,
  completed_at,
  expires_at
)
select
  pg_catalog.encode(
    pg_catalog.sha256(pg_catalog.convert_to(user_id, 'UTF8')),
    'hex'
  ),
  coalesce(identity_deleted_at, updated_at),
  greatest(expires_at, coalesce(identity_deleted_at, updated_at) + interval '1 second')
from public.account_deletion_tombstones
where status = 'completed'
on conflict (identity_hash) do update
set completed_at = least(
      public.completed_account_deletion_markers.completed_at,
      excluded.completed_at
    ),
    expires_at = greatest(
      public.completed_account_deletion_markers.expires_at,
      excluded.expires_at
    );

delete from public.account_deletion_tombstones
where status = 'completed';

alter table public.account_deletion_tombstones
  drop constraint if exists account_deletion_tombstones_status_check,
  drop constraint if exists account_deletion_tombstones_time_check;

alter table public.account_deletion_tombstones
  add constraint account_deletion_tombstones_status_check check (
    status in ('cleanup_pending', 'identity_pending', 'identity_deleted')
  ),
  add constraint account_deletion_tombstones_time_check check (
    expires_at > created_at
    and updated_at >= created_at
    and (identity_deleted_at is null or identity_deleted_at >= created_at)
    and (status <> 'identity_deleted' or identity_deleted_at is not null)
  );

create index if not exists account_deletion_tombstones_status_idx
  on public.account_deletion_tombstones (status, updated_at, user_id);
create index if not exists completed_account_deletion_markers_expiry_idx
  on public.completed_account_deletion_markers (expires_at, identity_hash);

alter table public.account_deletion_tombstones enable row level security;
alter table public.completed_account_deletion_markers enable row level security;
revoke all on table public.account_deletion_tombstones from public, anon, authenticated;
revoke all on table public.completed_account_deletion_markers from public, anon, authenticated;
grant select, insert, update, delete on table public.account_deletion_tombstones to service_role;
grant select, insert, update, delete on table public.completed_account_deletion_markers to service_role;

create or replace function public.guard_app_user_deletion_tombstone()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  protected_state_change boolean := tg_op = 'INSERT';
begin
  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended(new.id, 20260723)
  );
  if tg_op = 'UPDATE' then
    protected_state_change :=
      new.account_status is distinct from old.account_status
      or new.account_deletion_started_at
        is distinct from old.account_deletion_started_at;
  end if;
  if new.account_deletion_started_at is not null and new.account_status <> 'deactivated' then
    raise exception 'ACCOUNT_DELETION_LOCK_REQUIRES_DEACTIVATION'
      using errcode = '23514';
  end if;
  if protected_state_change
    and not (
      tg_op = 'UPDATE'
      and new.account_status = 'deactivated'
      and new.account_deletion_started_at is not null
    )
    and exists (
    select 1
    from public.account_deletion_tombstones
    where user_id = new.id
  ) then
    raise exception 'ACCOUNT_DELETION_IN_PROGRESS'
      using errcode = '23514';
  end if;
  if protected_state_change and exists (
    select 1
    from public.completed_account_deletion_markers
    where identity_hash = pg_catalog.encode(
        pg_catalog.sha256(pg_catalog.convert_to(new.id, 'UTF8')),
        'hex'
      )
      and expires_at > statement_timestamp()
  ) then
    raise exception 'ACCOUNT_DELETION_IN_PROGRESS'
      using errcode = '23514';
  end if;
  return new;
end;
$$;

revoke all on function public.guard_app_user_deletion_tombstone()
  from public, anon, authenticated;
grant execute on function public.guard_app_user_deletion_tombstone()
  to service_role;

drop trigger if exists app_users_deletion_tombstone_guard on public.app_users;
create trigger app_users_deletion_tombstone_guard
before insert or update of account_status, account_deletion_started_at
on public.app_users
for each row execute function public.guard_app_user_deletion_tombstone();

-- Repair rows produced by the earlier non-atomic draft before the finalizer
-- sees them. The trigger allows only this move toward the deletion state.
update public.app_users as app_user
   set account_status = 'deactivated',
       account_deletion_started_at = coalesce(
         app_user.account_deletion_started_at,
         statement_timestamp()
       ),
       account_deletion_previous_status = coalesce(
         app_user.account_deletion_previous_status,
         app_user.account_status
       ),
       updated_at = statement_timestamp()
  from public.account_deletion_tombstones as tombstone
 where tombstone.user_id = app_user.id
   and (
     app_user.account_status <> 'deactivated'
     or app_user.account_deletion_started_at is null
   );

create or replace function public.reserve_account_deletion(p_user_id text)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  deletion_status text;
  existing_status text;
  existing_previous_status text;
  computed_identity_hash text;
begin
  if p_user_id is null
    or char_length(p_user_id) not between 1 and 256
    or p_user_id <> btrim(p_user_id)
    or p_user_id ~ '[[:cntrl:]]' then
    raise exception 'INVALID_ACCOUNT_DELETION_IDENTITY'
      using errcode = '22023';
  end if;

  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended(p_user_id, 20260723)
  );
  computed_identity_hash := pg_catalog.encode(
    pg_catalog.sha256(pg_catalog.convert_to(p_user_id, 'UTF8')),
    'hex'
  );

  if exists (
    select 1
    from public.completed_account_deletion_markers
    where identity_hash = computed_identity_hash
      and expires_at > statement_timestamp()
  ) then
    return 'completed';
  end if;

  select account_status, account_deletion_previous_status
    into existing_status, existing_previous_status
    from public.app_users
    where id = p_user_id
    for update;
  if found then
    update public.app_users
       set account_status = 'deactivated',
           account_deletion_started_at = coalesce(
             account_deletion_started_at,
             statement_timestamp()
           ),
           account_deletion_previous_status = coalesce(
             account_deletion_previous_status,
             existing_previous_status,
             existing_status
           ),
           updated_at = statement_timestamp()
     where id = p_user_id;
  end if;

  select status
    into deletion_status
    from public.account_deletion_tombstones
    where user_id = p_user_id
    for update;
  if found then
    return deletion_status;
  end if;

  insert into public.account_deletion_tombstones (
    user_id,
    status,
    identity_deleted_at,
    expires_at,
    updated_at
  )
  values (
    p_user_id,
    'cleanup_pending',
    null,
    statement_timestamp() + interval '30 days',
    statement_timestamp()
  );
  return 'cleanup_pending';
end;
$$;

revoke all on function public.reserve_account_deletion(text)
  from public, anon, authenticated;
grant execute on function public.reserve_account_deletion(text)
  to service_role;

create or replace function public._redact_account_deletion_audit_jsonb(
  p_value jsonb,
  p_user_id text
)
returns jsonb
language plpgsql
immutable
strict
parallel safe
security invoker
set search_path = ''
as $$
declare
  redacted_value jsonb;
begin
  case pg_catalog.jsonb_typeof(p_value)
    when 'string' then
      return pg_catalog.to_jsonb(
        pg_catalog.replace(p_value #>> '{}', p_user_id, '[deleted-account]')
      );
    when 'array' then
      select coalesce(
        pg_catalog.jsonb_agg(
          public._redact_account_deletion_audit_jsonb(item.value, p_user_id)
          order by item.ordinality
        ),
        '[]'::jsonb
      )
        into redacted_value
        from pg_catalog.jsonb_array_elements(p_value)
          with ordinality as item(value, ordinality);
    when 'object' then
      select coalesce(
        pg_catalog.jsonb_object_agg(
          pg_catalog.replace(entry.key, p_user_id, '[deleted-account]'),
          public._redact_account_deletion_audit_jsonb(entry.value, p_user_id)
        ),
        '{}'::jsonb
      )
        into redacted_value
        from pg_catalog.jsonb_each(p_value) as entry(key, value);
    else
      return p_value;
  end case;
  return redacted_value;
end;
$$;

revoke all on function public._redact_account_deletion_audit_jsonb(jsonb, text)
  from public, anon, authenticated, service_role;

create or replace function public._redact_admin_audit_archive_jsonb(
  p_value jsonb
)
returns jsonb
language plpgsql
immutable
strict
parallel safe
security invoker
set search_path = ''
as $$
declare
  redacted_value jsonb;
begin
  case pg_catalog.jsonb_typeof(p_value)
    when 'array' then
      select coalesce(
        pg_catalog.jsonb_agg(
          public._redact_admin_audit_archive_jsonb(item.value)
          order by item.ordinality
        ),
        '[]'::jsonb
      )
        into redacted_value
        from pg_catalog.jsonb_array_elements(p_value)
          with ordinality as item(value, ordinality);
    when 'object' then
      select coalesce(
        pg_catalog.jsonb_object_agg(
          entry.key,
          case
            when entry.key ~*
              '(secret|password|token|authorization|signature|api[_-]?key|private[_-]?key)'
              then pg_catalog.to_jsonb('[REDACTED]'::text)
            else public._redact_admin_audit_archive_jsonb(entry.value)
          end
        ),
        '{}'::jsonb
      )
        into redacted_value
        from pg_catalog.jsonb_each(p_value) as entry(key, value);
    else
      return p_value;
  end case;
  return redacted_value;
end;
$$;

revoke all on function public._redact_admin_audit_archive_jsonb(jsonb)
  from public, anon, authenticated, service_role;

create or replace function public.archive_expired_admin_audit_logs(
  p_archived_by text,
  p_cutoff timestamptz,
  p_limit integer default 1000
)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  candidate_log_ids uuid[];
  locked_log_ids uuid[];
  identity_value text;
  effective_archived_by text;
  archived_count integer := 0;
begin
  if p_archived_by is null
    or char_length(p_archived_by) not between 1 and 256
    or p_archived_by <> btrim(p_archived_by)
    or p_archived_by ~ '[[:cntrl:]]' then
    raise exception 'INVALID_AUDIT_ARCHIVE_ACTOR'
      using errcode = '22023';
  end if;
  if p_cutoff is null or p_cutoff >= statement_timestamp() then
    raise exception 'INVALID_AUDIT_ARCHIVE_CUTOFF'
      using errcode = '22023';
  end if;
  if p_limit is null or p_limit not between 1 and 1000 then
    raise exception 'INVALID_AUDIT_ARCHIVE_LIMIT'
      using errcode = '22023';
  end if;

  -- Account deletion and archive movement must never observe each other's
  -- half-finished state. This global lock is always acquired before user and
  -- row locks, preventing global/row lock inversion.
  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended(
      'talentlaunch.admin_audit_archive',
      20260723
    )
  );

  select coalesce(
    pg_catalog.array_agg(
      candidate.id
      order by candidate.created_at, candidate.id
    ),
    array[]::uuid[]
  )
    into candidate_log_ids
    from (
      select audit_log.id, audit_log.created_at
        from public.admin_audit_logs as audit_log
       where audit_log.created_at < p_cutoff
       order by audit_log.created_at, audit_log.id
       limit p_limit
    ) as candidate;
  if pg_catalog.cardinality(candidate_log_ids) = 0 then
    return 0;
  end if;

  -- Match account deletion's per-user lock and acquire every identity in a
  -- stable order before taking audit-row locks.
  for identity_value in
    select distinct identities.user_id collate "C" as user_id
      from (
        select p_archived_by as user_id
        union all
        select audit_log.admin_user_id
          from public.admin_audit_logs as audit_log
         where audit_log.id = any(candidate_log_ids)
        union all
        select audit_log.affected_user_id
          from public.admin_audit_logs as audit_log
         where audit_log.id = any(candidate_log_ids)
        union all
        select audit_log.target_id
          from public.admin_audit_logs as audit_log
         where audit_log.id = any(candidate_log_ids)
           and (
             exists (
               select 1
                 from public.app_users as app_user
                where app_user.id = audit_log.target_id
             )
             or exists (
               select 1
                 from public.account_deletion_tombstones as tombstone
                where tombstone.user_id = audit_log.target_id
             )
           )
      ) as identities
     where identities.user_id is not null
     order by user_id
  loop
    perform pg_catalog.pg_advisory_xact_lock(
      pg_catalog.hashtextextended(identity_value, 20260723)
    );
  end loop;

  select coalesce(
    pg_catalog.array_agg(
      locked_log.id
      order by locked_log.created_at, locked_log.id
    ),
    array[]::uuid[]
  )
    into locked_log_ids
    from (
      select audit_log.id, audit_log.created_at
        from public.admin_audit_logs as audit_log
       where audit_log.id = any(candidate_log_ids)
         and audit_log.created_at < p_cutoff
       order by audit_log.created_at, audit_log.id
       for update skip locked
    ) as locked_log;
  if pg_catalog.cardinality(locked_log_ids) = 0 then
    return 0;
  end if;

  select case
      when exists (
        select 1
          from public.app_users as app_user
         where app_user.id = p_archived_by
           and app_user.account_status = 'active'
           and app_user.account_deletion_started_at is null
           and not exists (
             select 1
               from public.account_deletion_tombstones as tombstone
              where tombstone.user_id = p_archived_by
           )
      ) then p_archived_by
      else null
    end
    into effective_archived_by;

  insert into public.admin_audit_archives (
    original_log_id,
    payload,
    original_created_at,
    archived_by
  )
  select audit_log.id,
         public._redact_admin_audit_archive_jsonb(
           pg_catalog.to_jsonb(audit_log)
         ),
         audit_log.created_at,
         effective_archived_by
    from public.admin_audit_logs as audit_log
   where audit_log.id = any(locked_log_ids)
  on conflict (original_log_id) do nothing;

  with deleted as (
    delete from public.admin_audit_logs as audit_log
     where audit_log.id = any(locked_log_ids)
       and exists (
         select 1
           from public.admin_audit_archives as archive
          where archive.original_log_id = audit_log.id
       )
    returning audit_log.id
  )
  select pg_catalog.count(*)::integer
    into archived_count
    from deleted;
  return archived_count;
end;
$$;

revoke all on function public.archive_expired_admin_audit_logs(
  text,
  timestamptz,
  integer
)
  from public, anon, authenticated, service_role;
grant execute on function public.archive_expired_admin_audit_logs(
  text,
  timestamptz,
  integer
)
  to service_role;

-- Older AI orchestration tables stored Clerk identities as unconstrained text.
-- Install FK serialization for delayed attempts and configuration writes,
-- repair legacy orphans, and then validate the new constraints.
do $$
declare
  target record;
  relation_oid oid;
begin
  for target in
    select *
      from (
        values
          (
            'ai_request_logs',
            'user_id',
            'ai_request_logs_user_id_app_users_fk'
          ),
          (
            'ai_providers',
            'updated_by',
            'ai_providers_updated_by_app_users_fk'
          ),
          (
            'ai_provider_keys',
            'updated_by',
            'ai_provider_keys_updated_by_app_users_fk'
          ),
          (
            'ai_models',
            'updated_by',
            'ai_models_updated_by_app_users_fk'
          ),
          (
            'ai_feature_routes',
            'updated_by',
            'ai_feature_routes_updated_by_app_users_fk'
          )
      ) as targets(table_name, column_name, constraint_name)
  loop
    relation_oid := pg_catalog.to_regclass(
      pg_catalog.format('public.%I', target.table_name)
    );
    if relation_oid is null then
      continue;
    end if;

    if not exists (
      select 1
        from pg_catalog.pg_constraint as constraint_row
       where constraint_row.conrelid = relation_oid
         and constraint_row.conname = target.constraint_name
    ) then
      execute pg_catalog.format(
        'alter table public.%I '
        || 'add constraint %I '
        || 'foreign key (%I) references public.app_users(id) '
        || 'on delete set null not valid',
        target.table_name,
        target.constraint_name,
        target.column_name
      );
    end if;

    -- NOT VALID still enforces all new writes. Install it before repairing
    -- legacy rows so concurrent attempts cannot create another orphan.
    execute pg_catalog.format(
      'update public.%I as source '
      || 'set %I = null '
      || 'where source.%I is not null '
      || 'and not exists ('
      || 'select 1 from public.app_users as app_user '
      || 'where app_user.id = source.%I'
      || ')',
      target.table_name,
      target.column_name,
      target.column_name,
      target.column_name
    );

    execute pg_catalog.format(
      'alter table public.%I validate constraint %I',
      target.table_name,
      target.constraint_name
    );
  end loop;
end
$$;

create or replace function public.guard_admin_audit_log_update()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
declare
  deletion_user_id text := nullif(
    pg_catalog.current_setting(
      'talentlaunch.account_deletion_audit_user',
      true
    ),
    ''
  );
  anonymizer_owner text;
  expected_row jsonb;
begin
  select pg_catalog.pg_get_userbyid(routine.proowner)
    into anonymizer_owner
    from pg_catalog.pg_proc as routine
    where routine.oid = pg_catalog.to_regprocedure(
      'public.anonymize_account_deletion_audit_ledgers(text)'
    );

  if deletion_user_id is not null
    and current_user = anonymizer_owner then
    expected_row := pg_catalog.to_jsonb(old) || pg_catalog.jsonb_build_object(
      'admin_user_id',
        case when old.admin_user_id = deletion_user_id then null else old.admin_user_id end,
      'affected_user_id',
        case when old.affected_user_id = deletion_user_id then null else old.affected_user_id end,
      'action',
        pg_catalog.replace(old.action, deletion_user_id, '[deleted-account]'),
      'target_type',
        pg_catalog.replace(old.target_type, deletion_user_id, '[deleted-account]'),
      'target_id',
        case
          when old.target_id = deletion_user_id then null
          else pg_catalog.replace(old.target_id, deletion_user_id, '[deleted-account]')
        end,
      'module',
        pg_catalog.replace(old.module, deletion_user_id, '[deleted-account]'),
      'reason',
        pg_catalog.replace(old.reason, deletion_user_id, '[deleted-account]'),
      'previous_value',
        public._redact_account_deletion_audit_jsonb(old.previous_value, deletion_user_id),
      'new_value',
        public._redact_account_deletion_audit_jsonb(old.new_value, deletion_user_id),
      'ip_address',
        pg_catalog.replace(old.ip_address, deletion_user_id, '[deleted-account]'),
      'user_agent',
        pg_catalog.replace(old.user_agent, deletion_user_id, '[deleted-account]'),
      'browser',
        pg_catalog.replace(old.browser, deletion_user_id, '[deleted-account]'),
      'device',
        pg_catalog.replace(old.device, deletion_user_id, '[deleted-account]'),
      'session_id',
        pg_catalog.replace(old.session_id, deletion_user_id, '[deleted-account]'),
      'request_id',
        pg_catalog.replace(old.request_id, deletion_user_id, '[deleted-account]'),
      'feature',
        pg_catalog.replace(old.feature, deletion_user_id, '[deleted-account]'),
      'metadata',
        public._redact_account_deletion_audit_jsonb(old.metadata, deletion_user_id)
    );
    if pg_catalog.to_jsonb(new) = expected_row
      and pg_catalog.to_jsonb(new) is distinct from pg_catalog.to_jsonb(old) then
      return new;
    end if;
  end if;

  raise exception 'AUDIT_LOG_IMMUTABLE' using errcode = '55000';
end;
$$;

revoke all on function public.guard_admin_audit_log_update()
  from public, anon, authenticated, service_role;

create or replace function public.guard_admin_audit_archive_update()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
declare
  deletion_user_id text := nullif(
    pg_catalog.current_setting(
      'talentlaunch.account_deletion_audit_user',
      true
    ),
    ''
  );
  anonymizer_owner text;
  old_row jsonb := pg_catalog.to_jsonb(old);
  expected_row jsonb;
begin
  select pg_catalog.pg_get_userbyid(routine.proowner)
    into anonymizer_owner
    from pg_catalog.pg_proc as routine
    where routine.oid = pg_catalog.to_regprocedure(
      'public.anonymize_account_deletion_audit_ledgers(text)'
    );

  if deletion_user_id is not null
    and current_user = anonymizer_owner then
    expected_row := old_row || pg_catalog.jsonb_build_object(
      'archived_by',
        case
          when old_row->>'archived_by' = deletion_user_id then null
          else old_row->'archived_by'
        end,
      'payload',
        public._redact_account_deletion_audit_jsonb(
          old_row->'payload',
          deletion_user_id
        )
    );
    if pg_catalog.to_jsonb(new) = expected_row
      and pg_catalog.to_jsonb(new) is distinct from old_row then
      return new;
    end if;
  end if;

  raise exception 'AUDIT_ARCHIVE_IMMUTABLE' using errcode = '55000';
end;
$$;

revoke all on function public.guard_admin_audit_archive_update()
  from public, anon, authenticated, service_role;

create or replace function public.guard_recruiter_decision_log_update()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
declare
  deletion_user_id text := nullif(
    pg_catalog.current_setting(
      'talentlaunch.account_deletion_audit_user',
      true
    ),
    ''
  );
  anonymizer_owner text;
  old_row jsonb := pg_catalog.to_jsonb(old);
  expected_row jsonb;
  candidate_belongs_to_user boolean := false;
begin
  select pg_catalog.pg_get_userbyid(routine.proowner)
    into anonymizer_owner
    from pg_catalog.pg_proc as routine
    where routine.oid = pg_catalog.to_regprocedure(
      'public.anonymize_account_deletion_audit_ledgers(text)'
    );

  if deletion_user_id is not null
    and current_user = anonymizer_owner then
    if old_row->>'candidate_id' is not null
      and pg_catalog.to_regclass('public.recruiter_candidates') is not null then
      select exists (
        select 1
          from public.recruiter_candidates as candidate
         where candidate.id = (old_row->>'candidate_id')::uuid
           and candidate.candidate_user_id = deletion_user_id
      )
        into candidate_belongs_to_user;
    end if;

    expected_row := old_row || pg_catalog.jsonb_build_object(
      'candidate_id',
        case
          when candidate_belongs_to_user then null
          else old_row->'candidate_id'
        end,
      'actor_user_id',
        case
          when old_row->>'actor_user_id' = deletion_user_id then null
          else old_row->'actor_user_id'
        end,
      'action',
        pg_catalog.replace(
          old_row->>'action',
          deletion_user_id,
          '[deleted-account]'
        ),
      'previous_value',
        public._redact_account_deletion_audit_jsonb(
          old_row->'previous_value',
          deletion_user_id
        ),
      'new_value',
        public._redact_account_deletion_audit_jsonb(
          old_row->'new_value',
          deletion_user_id
        ),
      'reason',
        pg_catalog.replace(
          old_row->>'reason',
          deletion_user_id,
          '[deleted-account]'
        )
    );
    if pg_catalog.to_jsonb(new) = expected_row
      and pg_catalog.to_jsonb(new) is distinct from old_row then
      return new;
    end if;
  end if;

  raise exception 'RECRUITER_LEDGER_IMMUTABLE' using errcode = '55000';
end;
$$;

revoke all on function public.guard_recruiter_decision_log_update()
  from public, anon, authenticated, service_role;

create or replace function public.guard_recruiter_access_audit_update()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
declare
  deletion_user_id text := nullif(
    pg_catalog.current_setting(
      'talentlaunch.account_deletion_audit_user',
      true
    ),
    ''
  );
  anonymizer_owner text;
  old_row jsonb := pg_catalog.to_jsonb(old);
  expected_row jsonb;
begin
  select pg_catalog.pg_get_userbyid(routine.proowner)
    into anonymizer_owner
    from pg_catalog.pg_proc as routine
    where routine.oid = pg_catalog.to_regprocedure(
      'public.anonymize_account_deletion_audit_ledgers(text)'
    );

  if deletion_user_id is not null
    and current_user = anonymizer_owner then
    expected_row := old_row || pg_catalog.jsonb_build_object(
      'candidate_user_id',
        case
          when old_row->>'candidate_user_id' = deletion_user_id then null
          else old_row->'candidate_user_id'
        end,
      'actor_user_id',
        case
          when old_row->>'actor_user_id' = deletion_user_id then null
          else old_row->'actor_user_id'
        end,
      'action',
        pg_catalog.replace(
          old_row->>'action',
          deletion_user_id,
          '[deleted-account]'
        ),
      'resource_type',
        pg_catalog.replace(
          old_row->>'resource_type',
          deletion_user_id,
          '[deleted-account]'
        ),
      'resource_id',
        case
          when old_row->>'resource_id' = deletion_user_id then null
          else pg_catalog.replace(
            old_row->>'resource_id',
            deletion_user_id,
            '[deleted-account]'
          )
        end,
      'scopes',
        public._redact_account_deletion_audit_jsonb(
          old_row->'scopes',
          deletion_user_id
        ),
      'metadata',
        public._redact_account_deletion_audit_jsonb(
          old_row->'metadata',
          deletion_user_id
        )
    );
    if pg_catalog.to_jsonb(new) = expected_row
      and pg_catalog.to_jsonb(new) is distinct from old_row then
      return new;
    end if;
  end if;

  raise exception 'RECRUITER_LEDGER_IMMUTABLE' using errcode = '55000';
end;
$$;

revoke all on function public.guard_recruiter_access_audit_update()
  from public, anon, authenticated, service_role;

create or replace function public.guard_enterprise_audit_log_update()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
declare
  deletion_user_id text := nullif(
    pg_catalog.current_setting(
      'talentlaunch.account_deletion_audit_user',
      true
    ),
    ''
  );
  anonymizer_owner text;
  old_row jsonb := pg_catalog.to_jsonb(old);
  expected_row jsonb;
begin
  select pg_catalog.pg_get_userbyid(routine.proowner)
    into anonymizer_owner
    from pg_catalog.pg_proc as routine
    where routine.oid = pg_catalog.to_regprocedure(
      'public.anonymize_account_deletion_audit_ledgers(text)'
    );

  if deletion_user_id is not null
    and current_user = anonymizer_owner then
    expected_row := old_row || pg_catalog.jsonb_build_object(
      'actor_user_id',
        case
          when old_row->>'actor_user_id' = deletion_user_id then null
          else old_row->'actor_user_id'
        end,
      'action',
        pg_catalog.replace(
          old_row->>'action',
          deletion_user_id,
          '[deleted-account]'
        ),
      'resource_type',
        pg_catalog.replace(
          old_row->>'resource_type',
          deletion_user_id,
          '[deleted-account]'
        ),
      'resource_id',
        case
          when old_row->>'resource_id' = deletion_user_id then null
          else pg_catalog.replace(
            old_row->>'resource_id',
            deletion_user_id,
            '[deleted-account]'
          )
        end,
      'previous_value',
        public._redact_account_deletion_audit_jsonb(
          old_row->'previous_value',
          deletion_user_id
        ),
      'new_value',
        public._redact_account_deletion_audit_jsonb(
          old_row->'new_value',
          deletion_user_id
        ),
      'metadata',
        public._redact_account_deletion_audit_jsonb(
          old_row->'metadata',
          deletion_user_id
        )
    );
    if pg_catalog.to_jsonb(new) = expected_row
      and pg_catalog.to_jsonb(new) is distinct from old_row then
      return new;
    end if;
  end if;

  raise exception 'ENTERPRISE_AUDIT_LOG_IMMUTABLE'
    using errcode = '55000';
end;
$$;

revoke all on function public.guard_enterprise_audit_log_update()
  from public, anon, authenticated, service_role;

drop trigger if exists admin_audit_logs_immutable on public.admin_audit_logs;
create trigger admin_audit_logs_immutable
before update on public.admin_audit_logs
for each row execute function public.guard_admin_audit_log_update();

do $$
begin
  if pg_catalog.to_regclass('public.admin_audit_archives') is not null then
    execute 'drop trigger if exists admin_audit_archives_immutable '
      || 'on public.admin_audit_archives';
    execute 'create trigger admin_audit_archives_immutable '
      || 'before update on public.admin_audit_archives '
      || 'for each row execute function '
      || 'public.guard_admin_audit_archive_update()';
    execute 'revoke insert, update, delete '
      || 'on table public.admin_audit_archives from service_role';
    execute 'grant select '
      || 'on table public.admin_audit_archives to service_role';
  end if;
  if pg_catalog.to_regclass('public.recruiter_decision_logs') is not null then
    execute 'drop trigger if exists recruiter_decision_immutable '
      || 'on public.recruiter_decision_logs';
    execute 'create trigger recruiter_decision_immutable '
      || 'before update on public.recruiter_decision_logs '
      || 'for each row execute function '
      || 'public.guard_recruiter_decision_log_update()';
  end if;
  if pg_catalog.to_regclass('public.recruiter_access_audit') is not null then
    execute 'drop trigger if exists recruiter_access_immutable '
      || 'on public.recruiter_access_audit';
    execute 'create trigger recruiter_access_immutable '
      || 'before update on public.recruiter_access_audit '
      || 'for each row execute function '
      || 'public.guard_recruiter_access_audit_update()';
  end if;
  if pg_catalog.to_regclass('public.enterprise_audit_logs') is not null then
    execute 'drop trigger if exists enterprise_audit_log_immutable '
      || 'on public.enterprise_audit_logs';
    execute 'create trigger enterprise_audit_log_immutable '
      || 'before update on public.enterprise_audit_logs '
      || 'for each row execute function '
      || 'public.guard_enterprise_audit_log_update()';
  end if;
end
$$;

create or replace function public.anonymize_account_deletion_audit_ledgers(
  p_user_id text
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if p_user_id is null
    or char_length(p_user_id) not between 1 and 256
    or p_user_id <> btrim(p_user_id)
    or p_user_id ~ '[[:cntrl:]]' then
    raise exception 'INVALID_ACCOUNT_DELETION_IDENTITY'
      using errcode = '22023';
  end if;

  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended(
      'talentlaunch.admin_audit_archive',
      20260723
    )
  );
  perform pg_catalog.set_config(
    'talentlaunch.account_deletion_audit_user',
    p_user_id,
    true
  );
  update public.admin_audit_logs
     set admin_user_id = case
           when admin_user_id = p_user_id then null
           else admin_user_id
         end,
         affected_user_id = case
           when affected_user_id = p_user_id then null
           else affected_user_id
         end,
         action = pg_catalog.replace(action, p_user_id, '[deleted-account]'),
         target_type = pg_catalog.replace(
           target_type,
           p_user_id,
           '[deleted-account]'
         ),
         target_id = case
           when target_id = p_user_id then null
           else pg_catalog.replace(target_id, p_user_id, '[deleted-account]')
         end,
         module = pg_catalog.replace(module, p_user_id, '[deleted-account]'),
         reason = pg_catalog.replace(reason, p_user_id, '[deleted-account]'),
         previous_value = public._redact_account_deletion_audit_jsonb(
           previous_value,
           p_user_id
         ),
         new_value = public._redact_account_deletion_audit_jsonb(
           new_value,
           p_user_id
         ),
         ip_address = pg_catalog.replace(
           ip_address,
           p_user_id,
           '[deleted-account]'
         ),
         user_agent = pg_catalog.replace(
           user_agent,
           p_user_id,
           '[deleted-account]'
         ),
         browser = pg_catalog.replace(browser, p_user_id, '[deleted-account]'),
         device = pg_catalog.replace(device, p_user_id, '[deleted-account]'),
         session_id = pg_catalog.replace(
           session_id,
           p_user_id,
           '[deleted-account]'
         ),
         request_id = pg_catalog.replace(
           request_id,
           p_user_id,
           '[deleted-account]'
         ),
         feature = pg_catalog.replace(feature, p_user_id, '[deleted-account]'),
         metadata = public._redact_account_deletion_audit_jsonb(
           metadata,
           p_user_id
         )
   where admin_user_id = p_user_id
      or affected_user_id = p_user_id
      or pg_catalog.strpos(coalesce(action, ''), p_user_id) > 0
      or pg_catalog.strpos(coalesce(target_type, ''), p_user_id) > 0
      or pg_catalog.strpos(coalesce(target_id, ''), p_user_id) > 0
      or pg_catalog.strpos(coalesce(module, ''), p_user_id) > 0
      or pg_catalog.strpos(coalesce(reason, ''), p_user_id) > 0
      or pg_catalog.strpos(coalesce(previous_value::text, ''), p_user_id) > 0
      or pg_catalog.strpos(coalesce(new_value::text, ''), p_user_id) > 0
      or pg_catalog.strpos(coalesce(ip_address, ''), p_user_id) > 0
      or pg_catalog.strpos(coalesce(user_agent, ''), p_user_id) > 0
      or pg_catalog.strpos(coalesce(browser, ''), p_user_id) > 0
      or pg_catalog.strpos(coalesce(device, ''), p_user_id) > 0
      or pg_catalog.strpos(coalesce(session_id, ''), p_user_id) > 0
      or pg_catalog.strpos(coalesce(request_id, ''), p_user_id) > 0
      or pg_catalog.strpos(coalesce(feature, ''), p_user_id) > 0
      or pg_catalog.strpos(metadata::text, p_user_id) > 0;

  if pg_catalog.to_regclass('public.admin_audit_archives') is not null then
    execute $redact_admin_audit_archives$
      update public.admin_audit_archives as archive
         set archived_by = case
               when archive.archived_by = $1 then null
               else archive.archived_by
             end,
             payload = public._redact_account_deletion_audit_jsonb(
               archive.payload,
               $1
             )
       where archive.archived_by = $1
          or pg_catalog.strpos(archive.payload::text, $1) > 0
    $redact_admin_audit_archives$ using p_user_id;
  end if;

  if pg_catalog.to_regclass('public.recruiter_decision_logs') is not null
    and pg_catalog.to_regclass('public.recruiter_candidates') is not null then
    execute $redact_recruiter_decisions$
      update public.recruiter_decision_logs as decision
         set candidate_id = case
               when exists (
                 select 1
                   from public.recruiter_candidates as candidate
                  where candidate.id = decision.candidate_id
                    and candidate.candidate_user_id = $1
               ) then null
               else decision.candidate_id
             end,
             actor_user_id = case
               when decision.actor_user_id = $1 then null
               else decision.actor_user_id
             end,
             action = pg_catalog.replace(
               decision.action,
               $1,
               '[deleted-account]'
             ),
             previous_value =
               public._redact_account_deletion_audit_jsonb(
                 decision.previous_value,
                 $1
               ),
             new_value = public._redact_account_deletion_audit_jsonb(
               decision.new_value,
               $1
             ),
             reason = pg_catalog.replace(
               decision.reason,
               $1,
               '[deleted-account]'
             )
       where decision.actor_user_id = $1
          or exists (
            select 1
              from public.recruiter_candidates as candidate
             where candidate.id = decision.candidate_id
               and candidate.candidate_user_id = $1
          )
          or pg_catalog.strpos(coalesce(decision.action, ''), $1) > 0
          or pg_catalog.strpos(
            coalesce(decision.previous_value::text, ''),
            $1
          ) > 0
          or pg_catalog.strpos(
            coalesce(decision.new_value::text, ''),
            $1
          ) > 0
          or pg_catalog.strpos(coalesce(decision.reason, ''), $1) > 0
    $redact_recruiter_decisions$ using p_user_id;
  end if;

  if pg_catalog.to_regclass('public.recruiter_access_audit') is not null then
    execute $redact_recruiter_access$
      update public.recruiter_access_audit as access_log
         set candidate_user_id = case
               when access_log.candidate_user_id = $1 then null
               else access_log.candidate_user_id
             end,
             actor_user_id = case
               when access_log.actor_user_id = $1 then null
               else access_log.actor_user_id
             end,
             action = pg_catalog.replace(
               access_log.action,
               $1,
               '[deleted-account]'
             ),
             resource_type = pg_catalog.replace(
               access_log.resource_type,
               $1,
               '[deleted-account]'
             ),
             resource_id = case
               when access_log.resource_id = $1 then null
               else pg_catalog.replace(
                 access_log.resource_id,
                 $1,
                 '[deleted-account]'
               )
             end,
             scopes = public._redact_account_deletion_audit_jsonb(
               access_log.scopes,
               $1
             ),
             metadata = public._redact_account_deletion_audit_jsonb(
               access_log.metadata,
               $1
             )
       where access_log.candidate_user_id = $1
          or access_log.actor_user_id = $1
          or pg_catalog.strpos(coalesce(access_log.action, ''), $1) > 0
          or pg_catalog.strpos(
            coalesce(access_log.resource_type, ''),
            $1
          ) > 0
          or pg_catalog.strpos(coalesce(access_log.resource_id, ''), $1) > 0
          or pg_catalog.strpos(access_log.scopes::text, $1) > 0
          or pg_catalog.strpos(access_log.metadata::text, $1) > 0
    $redact_recruiter_access$ using p_user_id;
  end if;

  if pg_catalog.to_regclass('public.enterprise_audit_logs') is not null then
    execute $redact_enterprise_audit_logs$
      update public.enterprise_audit_logs as audit_log
         set actor_user_id = case
               when audit_log.actor_user_id = $1 then null
               else audit_log.actor_user_id
             end,
             action = pg_catalog.replace(
               audit_log.action,
               $1,
               '[deleted-account]'
             ),
             resource_type = pg_catalog.replace(
               audit_log.resource_type,
               $1,
               '[deleted-account]'
             ),
             resource_id = case
               when audit_log.resource_id = $1 then null
               else pg_catalog.replace(
                 audit_log.resource_id,
                 $1,
                 '[deleted-account]'
               )
             end,
             previous_value =
               public._redact_account_deletion_audit_jsonb(
                 audit_log.previous_value,
                 $1
               ),
             new_value = public._redact_account_deletion_audit_jsonb(
               audit_log.new_value,
               $1
             ),
             metadata = public._redact_account_deletion_audit_jsonb(
               audit_log.metadata,
               $1
             )
       where audit_log.actor_user_id = $1
          or pg_catalog.strpos(coalesce(audit_log.action, ''), $1) > 0
          or pg_catalog.strpos(
            coalesce(audit_log.resource_type, ''),
            $1
          ) > 0
          or pg_catalog.strpos(coalesce(audit_log.resource_id, ''), $1) > 0
          or pg_catalog.strpos(
            coalesce(audit_log.previous_value::text, ''),
            $1
          ) > 0
          or pg_catalog.strpos(
            coalesce(audit_log.new_value::text, ''),
            $1
          ) > 0
          or pg_catalog.strpos(
            coalesce(audit_log.metadata::text, ''),
            $1
          ) > 0
    $redact_enterprise_audit_logs$ using p_user_id;
  end if;

  if pg_catalog.to_regclass('public.ai_request_logs') is not null then
    execute $redact_ai_request_logs$
      update public.ai_request_logs
         set user_id = null
       where user_id = $1
    $redact_ai_request_logs$ using p_user_id;
  end if;
  if pg_catalog.to_regclass('public.ai_providers') is not null then
    execute $redact_ai_providers$
      update public.ai_providers
         set updated_by = null
       where updated_by = $1
    $redact_ai_providers$ using p_user_id;
  end if;
  if pg_catalog.to_regclass('public.ai_provider_keys') is not null then
    execute $redact_ai_provider_keys$
      update public.ai_provider_keys
         set updated_by = null
       where updated_by = $1
    $redact_ai_provider_keys$ using p_user_id;
  end if;
  if pg_catalog.to_regclass('public.ai_models') is not null then
    execute $redact_ai_models$
      update public.ai_models
         set updated_by = null
       where updated_by = $1
    $redact_ai_models$ using p_user_id;
  end if;
  if pg_catalog.to_regclass('public.ai_feature_routes') is not null then
    execute $redact_ai_feature_routes$
      update public.ai_feature_routes
         set updated_by = null
       where updated_by = $1
    $redact_ai_feature_routes$ using p_user_id;
  end if;

  perform pg_catalog.set_config(
    'talentlaunch.account_deletion_audit_user',
    '',
    true
  );
end;
$$;

revoke all on function public.anonymize_account_deletion_audit_ledgers(text)
  from public, anon, authenticated, service_role;

create or replace function public.finalize_account_deletion(p_user_id text)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  deletion_status text;
  deleted_at_value timestamptz;
  computed_identity_hash text;
  locked_candidate_id text;
  locked_app_user_id text;
begin
  if p_user_id is null
    or char_length(p_user_id) not between 1 and 256
    or p_user_id <> btrim(p_user_id)
    or p_user_id ~ '[[:cntrl:]]' then
    raise exception 'INVALID_ACCOUNT_DELETION_IDENTITY'
      using errcode = '22023';
  end if;

  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended(
      'talentlaunch.admin_audit_archive',
      20260723
    )
  );
  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended(p_user_id, 20260723)
  );
  computed_identity_hash := pg_catalog.encode(
    pg_catalog.sha256(pg_catalog.convert_to(p_user_id, 'UTF8')),
    'hex'
  );

  select status, identity_deleted_at
    into deletion_status, deleted_at_value
    from public.account_deletion_tombstones
    where user_id = p_user_id
    for update;
  if not found then
    return exists (
      select 1
      from public.completed_account_deletion_markers
      where identity_hash = computed_identity_hash
        and expires_at > statement_timestamp()
    );
  end if;
  if deletion_status <> 'identity_deleted' then
    raise exception 'ACCOUNT_DELETION_IDENTITY_NOT_DELETED'
      using errcode = '55000';
  end if;

  -- Scheduled finalization may encounter a tombstone written by an older
  -- draft. Reassert the deletion lock before the quiescence/deletion gates.
  update public.app_users
     set account_deletion_previous_status = coalesce(
           account_deletion_previous_status,
           account_status
         ),
         account_status = 'deactivated',
         account_deletion_started_at = coalesce(
           account_deletion_started_at,
           statement_timestamp()
         ),
         updated_at = statement_timestamp()
   where id = p_user_id;

  if deleted_at_value is null
    or deleted_at_value > statement_timestamp() - interval '15 minutes' then
    return false;
  end if;

  -- Drain decision-ledger inserts that reference the user through candidate_id
  -- alone before the candidate cascade can remove their immutable history.
  if pg_catalog.to_regclass('public.recruiter_candidates') is not null then
    for locked_candidate_id in
      execute
        'select candidate.id::text '
        || 'from public.recruiter_candidates as candidate '
        || 'where candidate.candidate_user_id = $1 '
        || 'order by candidate.id '
        || 'for update'
      using p_user_id
    loop
      null;
    end loop;
  end if;

  -- FOR UPDATE conflicts with the KEY SHARE lock taken by FK inserts. It makes
  -- pre-existing audit/AI writes finish before the recursive scrub and forces
  -- later writes to observe the deleted principal instead of committing raw IDs.
  select app_user.id
    into locked_app_user_id
    from public.app_users as app_user
   where app_user.id = p_user_id
   for update;

  perform public.anonymize_account_deletion_audit_ledgers(p_user_id);

  delete from public.app_users
   where id = p_user_id
     and account_status = 'deactivated';
  if exists (select 1 from public.app_users where id = p_user_id) then
    raise exception 'ACCOUNT_DELETION_ACTIVE_ACCOUNT_BLOCKED'
      using errcode = '55000';
  end if;

  insert into public.completed_account_deletion_markers (
    identity_hash,
    completed_at,
    expires_at
  )
  values (
    computed_identity_hash,
    statement_timestamp(),
    statement_timestamp() + interval '30 days'
  )
  on conflict (identity_hash) do update
  set completed_at = excluded.completed_at,
      expires_at = excluded.expires_at;

  delete from public.account_deletion_tombstones
   where user_id = p_user_id
     and status = 'identity_deleted';
  return true;
end;
$$;

revoke all on function public.finalize_account_deletion(text)
  from public, anon, authenticated;
grant execute on function public.finalize_account_deletion(text)
  to service_role;

create or replace function public.guard_resume_upload_session_owner()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  owner_is_active boolean;
begin
  -- The row lock serializes session reservation with account deletion.
  select account_status = 'active'
      and account_deletion_started_at is null
      and not exists (
        select 1
        from public.account_deletion_tombstones
        where user_id = new.user_id
      )
      and not exists (
        select 1
        from public.completed_account_deletion_markers
        where identity_hash = pg_catalog.encode(
            pg_catalog.sha256(pg_catalog.convert_to(new.user_id, 'UTF8')),
            'hex'
          )
          and expires_at > statement_timestamp()
      )
    into owner_is_active
    from public.app_users
    where id = new.user_id
    for update;
  if owner_is_active is distinct from true then
    raise exception 'RESUME_UPLOAD_OWNER_UNAVAILABLE'
      using errcode = '23514';
  end if;
  return new;
end;
$$;

revoke all on function public.guard_resume_upload_session_owner()
  from public, anon, authenticated;
grant execute on function public.guard_resume_upload_session_owner()
  to service_role;

drop trigger if exists resume_upload_sessions_active_owner on public.resume_upload_sessions;
create trigger resume_upload_sessions_active_owner
before insert on public.resume_upload_sessions
for each row execute function public.guard_resume_upload_session_owner();

create table if not exists public.linkedin_upload_manifests (
  id uuid primary key default gen_random_uuid(),
  user_id text references public.app_users(id) on delete set null,
  owner_key text not null check (owner_key ~ '^[A-Za-z0-9_-]{43}$'),
  kind text not null check (kind in ('profile', 'profile_photo', 'banner')),
  bucket text not null check (
    bucket in (
      'linkedin-coach-archive-staging',
      'linkedin-coach-document-staging',
      'linkedin-coach-media-staging'
    )
  ),
  object_path text not null unique check (
    char_length(object_path) between 1 and 320
    and object_path !~ '[[:cntrl:]\\]'
    and object_path !~ '^/'
    and object_path ~ '^users/[A-Za-z0-9_-]{43}/(profile|profile_photo|banner)/[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}-upload\.(pdf|zip|png|jpg)$'
    and split_part(object_path, '/', 2) = owner_key
    and split_part(object_path, '/', 3) = kind
  ),
  original_filename text not null check (char_length(original_filename) between 1 and 180),
  safe_filename text not null check (
    char_length(safe_filename) between 1 and 120
    and safe_filename ~ '^[A-Za-z0-9][A-Za-z0-9._-]{0,119}$'
  ),
  expected_mime text not null,
  expected_bytes integer not null check (expected_bytes between 1 and 20971520),
  status text not null default 'pending' check (status in ('pending', 'consumed', 'cleanup_pending')),
  expires_at timestamptz not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  consumed_at timestamptz,
  constraint linkedin_upload_manifests_bucket_kind_mime_check check (
    (
      kind = 'profile'
      and (
        (
          bucket = 'linkedin-coach-document-staging'
          and expected_mime = 'application/pdf'
          and object_path ~ '\.pdf$'
        )
        or (
          bucket = 'linkedin-coach-archive-staging'
          and expected_mime in ('application/zip', 'application/x-zip-compressed')
          and object_path ~ '\.zip$'
        )
      )
    )
    or (
      kind in ('profile_photo', 'banner')
      and bucket = 'linkedin-coach-media-staging'
      and expected_mime in ('image/jpeg', 'image/png')
      and (
        (expected_mime = 'image/jpeg' and object_path ~ '\.jpg$')
        or (expected_mime = 'image/png' and object_path ~ '\.png$')
      )
    )
  ),
  constraint linkedin_upload_manifests_time_check check (
    expires_at > created_at
    and updated_at >= created_at
    and (consumed_at is null or consumed_at >= created_at)
    and (status <> 'consumed' or consumed_at is not null)
  )
);

create index if not exists linkedin_upload_manifests_user_idx
  on public.linkedin_upload_manifests (user_id, created_at desc, id desc);
create index if not exists linkedin_upload_manifests_status_idx
  on public.linkedin_upload_manifests (status, expires_at, id);
create index if not exists linkedin_upload_manifests_expiry_idx
  on public.linkedin_upload_manifests (expires_at, id);

alter table public.linkedin_upload_manifests enable row level security;
revoke all on table public.linkedin_upload_manifests from public, anon, authenticated;
grant select, insert, update, delete on table public.linkedin_upload_manifests to service_role;

create or replace function public.guard_linkedin_upload_manifest_owner()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  owner_is_active boolean;
begin
  -- The row lock serializes target issuance with account deactivation/deletion.
  select account_status = 'active'
      and account_deletion_started_at is null
      and not exists (
        select 1
        from public.account_deletion_tombstones
        where user_id = new.user_id
      )
      and not exists (
        select 1
        from public.completed_account_deletion_markers
        where identity_hash = pg_catalog.encode(
            pg_catalog.sha256(pg_catalog.convert_to(new.user_id, 'UTF8')),
            'hex'
          )
          and expires_at > statement_timestamp()
      )
    into owner_is_active
    from public.app_users
    where id = new.user_id
    for update;
  if owner_is_active is distinct from true then
    raise exception 'LinkedIn uploads are unavailable while the account is inactive'
      using errcode = '23514';
  end if;
  return new;
end;
$$;

revoke all on function public.guard_linkedin_upload_manifest_owner() from public, anon, authenticated;
grant execute on function public.guard_linkedin_upload_manifest_owner() to service_role;

drop trigger if exists linkedin_upload_manifests_active_owner on public.linkedin_upload_manifests;
create trigger linkedin_upload_manifests_active_owner
before insert on public.linkedin_upload_manifests
for each row execute function public.guard_linkedin_upload_manifest_owner();

create or replace function public.reserve_linkedin_upload_manifests(
  p_user_id text,
  p_owner_key text,
  p_manifests jsonb
)
returns setof public.linkedin_upload_manifests
language plpgsql
security definer
set search_path = ''
as $$
declare
  owner_is_active boolean;
  requested_count integer;
  requested_bytes bigint;
  active_count integer;
  active_bytes bigint;
begin
  if p_user_id is null
    or char_length(p_user_id) not between 1 and 256
    or p_user_id <> btrim(p_user_id)
    or p_user_id ~ '[[:cntrl:]]'
    or p_owner_key is null
    or p_owner_key !~ '^[A-Za-z0-9_-]{43}$'
    or jsonb_typeof(p_manifests) <> 'array' then
    raise exception 'INVALID_LINKEDIN_UPLOAD_RESERVATION'
      using errcode = '22023';
  end if;

  select count(*)::integer, coalesce(sum((item ->> 'expected_bytes')::bigint), 0)
    into requested_count, requested_bytes
    from jsonb_array_elements(p_manifests) as requested(item);
  if requested_count not between 1 and 3
    or requested_bytes not between 1 and 536870912 then
    raise exception 'INVALID_LINKEDIN_UPLOAD_RESERVATION'
      using errcode = '22023';
  end if;

  -- This lock is shared with account deletion and serializes concurrent
  -- reservations for the same account before capacity is calculated.
  select account_status = 'active'
      and account_deletion_started_at is null
      and not exists (
        select 1
        from public.account_deletion_tombstones
        where user_id = p_user_id
      )
      and not exists (
        select 1
        from public.completed_account_deletion_markers
        where identity_hash = pg_catalog.encode(
            pg_catalog.sha256(pg_catalog.convert_to(p_user_id, 'UTF8')),
            'hex'
          )
          and expires_at > statement_timestamp()
      )
    into owner_is_active
    from public.app_users
    where id = p_user_id
    for update;
  if owner_is_active is distinct from true then
    raise exception 'LINKEDIN_UPLOAD_OWNER_UNAVAILABLE'
      using errcode = '23514';
  end if;

  select count(*)::integer, coalesce(sum(expected_bytes)::bigint, 0)
    into active_count, active_bytes
    from public.linkedin_upload_manifests
    where user_id = p_user_id
      and expires_at > statement_timestamp();
  if active_count + requested_count > 72
    or active_bytes + requested_bytes > 536870912 then
    raise exception 'LINKEDIN_UPLOAD_CAPACITY_REACHED'
      using errcode = 'P0001';
  end if;

  return query
    insert into public.linkedin_upload_manifests (
      user_id,
      owner_key,
      kind,
      bucket,
      object_path,
      original_filename,
      safe_filename,
      expected_mime,
      expected_bytes,
      expires_at
    )
    select
      p_user_id,
      p_owner_key,
      manifest.kind,
      manifest.bucket,
      manifest.object_path,
      manifest.original_filename,
      manifest.safe_filename,
      manifest.expected_mime,
      manifest.expected_bytes,
      manifest.expires_at
    from jsonb_to_recordset(p_manifests) as manifest(
      kind text,
      bucket text,
      object_path text,
      original_filename text,
      safe_filename text,
      expected_mime text,
      expected_bytes integer,
      expires_at timestamptz
    )
    returning *;
end;
$$;

revoke all on function public.reserve_linkedin_upload_manifests(text, text, jsonb)
  from public, anon, authenticated;
grant execute on function public.reserve_linkedin_upload_manifests(text, text, jsonb)
  to service_role;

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
  granted_scopes text[] not null
    constraint linkedin_integrations_granted_scopes_check check (
      granted_scopes @> array['openid', 'profile']::text[]
      and granted_scopes <@ array['openid', 'profile', 'w_member_social']::text[]
    ),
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

create or replace function public.update_linkedin_analysis_progress(
  p_user_id text,
  p_analysis_id uuid,
  p_progress_kind text,
  p_item_id text,
  p_value text
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_checklist jsonb;
  v_items jsonb;
  v_item jsonb;
  v_progress jsonb;
  v_progress_key text;
  v_progress_value jsonb;
  v_now timestamptz := clock_timestamp();
begin
  if p_user_id is null
    or p_analysis_id is null
    or p_progress_kind is null
    or p_progress_kind not in ('coach_step', 'recommendation')
    or p_item_id is null
    or char_length(p_item_id) not between 1 and 120
    or p_item_id !~ '^[A-Za-z0-9._:-]+$'
    or p_value is null
  then
    return null;
  end if;

  select checklist
    into v_checklist
  from public.linkedin_audits
  where id = p_analysis_id
    and user_id = p_user_id
  for update;

  if not found or jsonb_typeof(v_checklist) is distinct from 'object' then
    return null;
  end if;

  if p_progress_kind = 'coach_step' then
    if p_value not in ('add_to_checklist', 'keep_current', 'confirmed') then
      return null;
    end if;
    v_items := v_checklist #> '{intelligence,coach,steps}';
    if jsonb_typeof(v_items) is distinct from 'array' then
      return null;
    end if;
    select item
      into v_item
    from jsonb_array_elements(v_items) as items(item)
    where item ->> 'id' = p_item_id
    limit 1;
    if not found or (p_value = 'confirmed' and v_item ->> 'status' is distinct from 'pass') then
      return null;
    end if;
    if exists (
      select 1
      from public.notification_deliveries
      where id = p_analysis_id
        and user_id = p_user_id
        and channel = 'email'
        and status in ('processing', 'delivered')
    ) then
      return jsonb_build_object('status', 'locked');
    end if;
    v_progress_key := 'coachStepProgress';
    v_progress_value := jsonb_build_object('decision', p_value, 'updatedAt', v_now);
  else
    if p_value not in ('pending', 'applied', 'needs_clarification', 'dismissed') then
      return null;
    end if;
    v_items := v_checklist #> '{intelligence,recommendations}';
    if jsonb_typeof(v_items) is distinct from 'array' then
      return null;
    end if;
    perform 1
    from jsonb_array_elements(v_items) as items(item)
    where item ->> 'id' = p_item_id
    limit 1;
    if not found then
      return null;
    end if;
    v_progress_key := 'recommendationProgress';
    v_progress_value := jsonb_build_object('status', p_value, 'updatedAt', v_now);
  end if;

  v_progress := case
    when jsonb_typeof(v_checklist -> v_progress_key) = 'object'
      then v_checklist -> v_progress_key
    else '{}'::jsonb
  end;
  v_progress := jsonb_set(v_progress, array[p_item_id], v_progress_value, true);
  v_checklist := jsonb_set(v_checklist, array[v_progress_key], v_progress, true);

  update public.linkedin_audits
  set checklist = v_checklist
  where id = p_analysis_id
    and user_id = p_user_id;

  return jsonb_build_object('status', 'updated', 'progress', v_progress);
end;
$function$;

revoke all on function public.update_linkedin_analysis_progress(text, uuid, text, text, text)
  from public, anon, authenticated;
grant execute on function public.update_linkedin_analysis_progress(text, uuid, text, text, text)
  to service_role;

create or replace function public.claim_linkedin_coach_email_delivery(
  p_user_id text,
  p_analysis_id uuid,
  p_recipient text,
  p_subject text,
  p_claim_token text
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_checklist jsonb;
  v_steps jsonb;
  v_progress jsonb;
  v_step jsonb;
  v_presentation jsonb;
  v_selection jsonb;
  v_primary_ids jsonb;
  v_clarification_ids jsonb;
  v_delivery public.notification_deliveries%rowtype;
  v_now timestamptz := clock_timestamp();
  v_retry_count integer;
  v_payload jsonb;
begin
  if p_user_id is null
    or p_analysis_id is null
    or p_recipient is null
    or char_length(p_recipient) not between 3 and 320
    or p_recipient ~ '[[:cntrl:]]'
    or p_subject is null
    or char_length(p_subject) not between 1 and 200
    or p_subject ~ '[[:cntrl:]]'
    or p_claim_token is null
    or char_length(p_claim_token) <> 36
    or p_claim_token !~ '^[A-Za-z0-9-]+$'
  then
    return null;
  end if;

  select checklist
    into v_checklist
  from public.linkedin_audits
  where id = p_analysis_id
    and user_id = p_user_id
  for update;

  if not found or jsonb_typeof(v_checklist) is distinct from 'object' then
    return jsonb_build_object('status', 'unavailable');
  end if;
  if v_checklist #>> '{intelligence,schemaVersion}' is distinct from '1.1'
    or v_checklist #>> '{intelligence,profile,schemaVersion}' is distinct from '1.1'
  then
    return jsonb_build_object('status', 'incomplete');
  end if;

  v_steps := v_checklist #> '{intelligence,coach,steps}';
  v_progress := v_checklist -> 'coachStepProgress';
  if jsonb_typeof(v_steps) is distinct from 'array'
    or jsonb_typeof(v_progress) is distinct from 'object'
  then
    return jsonb_build_object('status', 'incomplete');
  end if;
  if jsonb_array_length(v_steps) = 0
    or exists (
      select 1
      from jsonb_array_elements(v_steps) as steps(item)
      where coalesce(item ->> 'id', '') = ''
        or coalesce(v_progress #>> array[item ->> 'id', 'decision'], '') not in (
          'add_to_checklist',
          'keep_current',
          'confirmed'
        )
        or (
          v_progress #>> array[item ->> 'id', 'decision'] = 'confirmed'
          and item ->> 'status' is distinct from 'pass'
        )
    )
  then
    return jsonb_build_object('status', 'incomplete');
  end if;

  for v_step in
    select item
    from jsonb_array_elements(v_steps) as steps(item)
  loop
    continue when v_progress #>> array[v_step ->> 'id', 'decision'] <> 'add_to_checklist';

    v_presentation := v_step -> 'presentation';
    v_selection := coalesce(
      v_progress #> array[v_step ->> 'id', 'selection'],
      '{}'::jsonb
    );

    if not (case v_presentation ->> 'kind'
      when 'copy-comparison' then
        coalesce(btrim(v_step ->> 'action'), '') <> ''
        or coalesce(btrim(v_step ->> 'suggestion'), '') <> ''
        or coalesce(btrim(v_presentation ->> 'suggested'), '') <> ''
        or case
          when jsonb_typeof(v_presentation -> 'options') = 'array'
            then jsonb_array_length(v_presentation -> 'options') > 0
          else false
        end
      when 'skills-evidence' then
        coalesce(btrim(v_step ->> 'action'), '') <> ''
        or coalesce(btrim(v_step ->> 'suggestion'), '') <> ''
        or case
          when jsonb_typeof(v_presentation -> 'suggested') = 'array'
            then jsonb_array_length(v_presentation -> 'suggested') > 0
          else false
        end
      when 'rewrite-pairs' then
        coalesce(btrim(v_step ->> 'action'), '') <> ''
        or coalesce(btrim(v_step ->> 'suggestion'), '') <> ''
        or case
          when jsonb_typeof(v_presentation -> 'items') = 'array'
            then jsonb_array_length(v_presentation -> 'items') > 0
          else false
        end
      when 'experience-entries' then case
        when v_presentation ->> 'decisionMode' = 'role-reminders' then
          coalesce(btrim(v_step ->> 'action'), '') <> ''
          or coalesce(btrim(v_step ->> 'suggestion'), '') <> ''
          or case
            when jsonb_typeof(v_presentation -> 'entries') = 'array'
              then jsonb_array_length(v_presentation -> 'entries') > 0
            else false
          end
        else coalesce(btrim(v_step ->> 'action'), '') <> ''
          or coalesce(btrim(v_step ->> 'suggestion'), '') <> ''
      end
      when 'recommendation-templates' then case
        when jsonb_typeof(v_presentation -> 'templates') = 'array'
          then jsonb_array_length(v_presentation -> 'templates') > 0
        else false
      end
      when 'media-diagnostic' then true
      else coalesce(btrim(v_step ->> 'action'), '') <> ''
        or coalesce(btrim(v_step ->> 'suggestion'), '') <> ''
    end)
    then
      return jsonb_build_object('status', 'incomplete');
    end if;

    if v_presentation ->> 'kind' = 'copy-comparison' then
      if jsonb_typeof(v_presentation -> 'options') is distinct from 'array'
        or jsonb_typeof(v_selection) is distinct from 'object'
      then
        return jsonb_build_object('status', 'incomplete');
      end if;
      if exists (
          select 1
          from jsonb_object_keys(v_selection) as keys(key)
          where key <> 'optionId'
        )
        or (
          v_selection ? 'optionId'
          and jsonb_typeof(v_selection -> 'optionId') is distinct from 'string'
        )
        or (
          jsonb_array_length(v_presentation -> 'options') > 0
          and not (v_selection ? 'optionId')
        )
        or (
          v_selection ? 'optionId'
          and not exists (
            select 1
            from jsonb_array_elements(v_presentation -> 'options') as options(item)
            where item ->> 'id' = v_selection ->> 'optionId'
          )
        )
      then
        return jsonb_build_object('status', 'incomplete');
      end if;
    end if;

    if v_presentation ->> 'kind' = 'skills-evidence' then
      if jsonb_typeof(v_presentation -> 'suggested') is distinct from 'array'
        or jsonb_typeof(v_selection) is distinct from 'object'
      then
        return jsonb_build_object('status', 'incomplete');
      end if;
      if exists (
          select 1
          from jsonb_object_keys(v_selection) as keys(key)
          where key <> 'skillIds'
        )
        or (
          v_selection ? 'skillIds'
          and jsonb_typeof(v_selection -> 'skillIds') is distinct from 'array'
        )
      then
        return jsonb_build_object('status', 'incomplete');
      end if;

      v_primary_ids := coalesce(v_selection -> 'skillIds', '[]'::jsonb);
      if jsonb_array_length(v_primary_ids) > 12
        or (
          jsonb_array_length(v_presentation -> 'suggested') > 0
          and jsonb_array_length(v_primary_ids) = 0
        )
      then
        return jsonb_build_object('status', 'incomplete');
      end if;
      if exists (
        select 1
        from jsonb_array_elements(v_primary_ids) as selected(item)
        where jsonb_typeof(item) is distinct from 'string'
          or char_length(btrim(item #>> '{}')) not between 1 and 80
          or (item #>> '{}') ~ '[[:cntrl:]]'
      ) or (
        select count(*) <> count(distinct item)
        from jsonb_array_elements_text(v_primary_ids) as selected(item)
      ) or exists (
        select 1
        from jsonb_array_elements(v_primary_ids) as requested(item)
        where not exists (
          select 1
          from jsonb_array_elements(v_presentation -> 'suggested') as allowed(item)
          where allowed.item = requested.item
        )
      ) then
        return jsonb_build_object('status', 'incomplete');
      end if;
    end if;

    if v_presentation ->> 'kind' = 'rewrite-pairs' then
      if jsonb_typeof(v_presentation -> 'items') is distinct from 'array'
        or jsonb_typeof(v_selection) is distinct from 'object'
      then
        return jsonb_build_object('status', 'incomplete');
      end if;
      if exists (
          select 1
          from jsonb_object_keys(v_selection) as keys(key)
          where key not in ('rewriteIds', 'clarificationIds')
        )
        or (
          v_selection ? 'rewriteIds'
          and jsonb_typeof(v_selection -> 'rewriteIds') is distinct from 'array'
        )
        or (
          v_selection ? 'clarificationIds'
          and jsonb_typeof(v_selection -> 'clarificationIds') is distinct from 'array'
        )
      then
        return jsonb_build_object('status', 'incomplete');
      end if;

      v_primary_ids := coalesce(v_selection -> 'rewriteIds', '[]'::jsonb);
      v_clarification_ids := coalesce(v_selection -> 'clarificationIds', '[]'::jsonb);
      if jsonb_array_length(v_primary_ids) > 3
        or jsonb_array_length(v_clarification_ids) > 3
        or (
          jsonb_array_length(v_presentation -> 'items') > 0
          and jsonb_array_length(v_primary_ids) + jsonb_array_length(v_clarification_ids) = 0
        )
      then
        return jsonb_build_object('status', 'incomplete');
      end if;
      if exists (
        select 1
        from jsonb_array_elements(v_primary_ids || v_clarification_ids) as selected(item)
        where jsonb_typeof(item) is distinct from 'string'
          or char_length(btrim(item #>> '{}')) not between 1 and 120
          or (item #>> '{}') !~ '^[A-Za-z0-9._:-]+$'
      ) then
        return jsonb_build_object('status', 'incomplete');
      end if;
      if (
        select count(*) <> count(distinct item)
        from jsonb_array_elements_text(v_primary_ids) as selected(item)
      ) or (
        select count(*) <> count(distinct item)
        from jsonb_array_elements_text(v_clarification_ids) as selected(item)
      ) or exists (
        select 1
        from jsonb_array_elements_text(v_primary_ids) as primary_items(item)
        join jsonb_array_elements_text(v_clarification_ids) as clarification_items(item)
          on clarification_items.item = primary_items.item
      ) then
        return jsonb_build_object('status', 'incomplete');
      end if;
      if exists (
        select 1
        from jsonb_array_elements_text(v_primary_ids) as requested(item)
        where not exists (
          select 1
          from jsonb_array_elements(v_presentation -> 'items') as allowed(item)
          where allowed.item ->> 'id' = requested.item
            and allowed.item -> 'requiresClarification' is distinct from 'true'::jsonb
        )
      ) or exists (
        select 1
        from jsonb_array_elements_text(v_clarification_ids) as requested(item)
        where not exists (
          select 1
          from jsonb_array_elements(v_presentation -> 'items') as allowed(item)
          where allowed.item ->> 'id' = requested.item
            and allowed.item -> 'requiresClarification' is not distinct from 'true'::jsonb
        )
      ) then
        return jsonb_build_object('status', 'incomplete');
      end if;
    end if;

    if v_presentation ->> 'kind' = 'experience-entries'
      and v_presentation ->> 'decisionMode' = 'role-reminders'
    then
      if jsonb_typeof(v_presentation -> 'entries') is distinct from 'array'
        or jsonb_typeof(v_selection) is distinct from 'object'
      then
        return jsonb_build_object('status', 'incomplete');
      end if;
      if exists (
          select 1
          from jsonb_object_keys(v_selection) as keys(key)
          where key not in ('experienceActionIds', 'experienceClarificationIds')
        )
        or (
          v_selection ? 'experienceActionIds'
          and jsonb_typeof(v_selection -> 'experienceActionIds') is distinct from 'array'
        )
        or (
          v_selection ? 'experienceClarificationIds'
          and jsonb_typeof(v_selection -> 'experienceClarificationIds') is distinct from 'array'
        )
      then
        return jsonb_build_object('status', 'incomplete');
      end if;

      v_primary_ids := coalesce(v_selection -> 'experienceActionIds', '[]'::jsonb);
      v_clarification_ids := coalesce(v_selection -> 'experienceClarificationIds', '[]'::jsonb);
      if jsonb_array_length(v_primary_ids) > 12
        or jsonb_array_length(v_clarification_ids) > 12
        or jsonb_array_length(v_primary_ids) + jsonb_array_length(v_clarification_ids) > 12
        or (
          jsonb_array_length(v_presentation -> 'entries') > 0
          and jsonb_array_length(v_primary_ids) + jsonb_array_length(v_clarification_ids) = 0
        )
      then
        return jsonb_build_object('status', 'incomplete');
      end if;
      if exists (
        select 1
        from jsonb_array_elements(v_primary_ids || v_clarification_ids) as selected(item)
        where jsonb_typeof(item) is distinct from 'string'
          or char_length(btrim(item #>> '{}')) not between 1 and 120
          or (item #>> '{}') !~ '^[A-Za-z0-9._:-]+$'
      ) then
        return jsonb_build_object('status', 'incomplete');
      end if;
      if (
        select count(*) <> count(distinct item)
        from jsonb_array_elements_text(v_primary_ids) as selected(item)
      ) or (
        select count(*) <> count(distinct item)
        from jsonb_array_elements_text(v_clarification_ids) as selected(item)
      ) or exists (
        select 1
        from jsonb_array_elements_text(v_primary_ids) as primary_items(item)
        join jsonb_array_elements_text(v_clarification_ids) as clarification_items(item)
          on clarification_items.item = primary_items.item
      ) then
        return jsonb_build_object('status', 'incomplete');
      end if;
      if exists (
        select 1
        from jsonb_array_elements_text(v_primary_ids) as requested(item)
        where not exists (
          select 1
          from jsonb_array_elements(v_presentation -> 'entries') as allowed(item)
          where allowed.item ->> 'id' = requested.item
            and allowed.item ->> 'status' = 'warning'
            and allowed.item -> 'requiresClarification' is distinct from 'true'::jsonb
        )
      ) or exists (
        select 1
        from jsonb_array_elements_text(v_clarification_ids) as requested(item)
        where not exists (
          select 1
          from jsonb_array_elements(v_presentation -> 'entries') as allowed(item)
          where allowed.item ->> 'id' = requested.item
            and allowed.item ->> 'status' = 'warning'
            and allowed.item -> 'requiresClarification' is not distinct from 'true'::jsonb
        )
      ) then
        return jsonb_build_object('status', 'incomplete');
      end if;
    end if;
  end loop;

  v_payload := jsonb_build_object(
    'kind', 'linkedin_coach_checklist',
    'analysisId', p_analysis_id::text,
    'subject', p_subject,
    'claimToken', p_claim_token
  );

  select *
    into v_delivery
  from public.notification_deliveries
  where id = p_analysis_id
  for update;

  if not found then
    insert into public.notification_deliveries (
      id,
      user_id,
      channel,
      recipient,
      scheduled_for,
      status,
      payload
    )
    values (
      p_analysis_id,
      p_user_id,
      'email',
      p_recipient,
      v_now,
      'processing',
      v_payload
    );
    return jsonb_build_object(
      'status', 'claimed',
      'retryCount', 0,
      'checklist', v_checklist
    );
  end if;

  if v_delivery.user_id is distinct from p_user_id
    or v_delivery.channel is distinct from 'email'
  then
    return jsonb_build_object('status', 'unavailable');
  end if;

  if v_delivery.status = 'delivered' then
    return jsonb_build_object(
      'status', 'delivered',
      'sentAt', v_delivery.sent_at,
      'recipient', v_delivery.recipient
    );
  end if;

  if v_delivery.status = 'processing'
    and coalesce(v_delivery.delivery_result, '') like 'provider_attempt_started:%'
  then
    return jsonb_build_object('status', 'indeterminate');
  end if;

  if v_delivery.status = 'processing'
    and v_delivery.updated_at > v_now - interval '2 minutes'
  then
    return jsonb_build_object('status', 'processing');
  end if;

  if v_delivery.retry_count >= 20 then
    return jsonb_build_object('status', 'exhausted');
  end if;

  v_retry_count := v_delivery.retry_count + 1;
  update public.notification_deliveries
  set status = 'processing',
      recipient = p_recipient,
      scheduled_for = v_now,
      retry_count = v_retry_count,
      delivery_result = null,
      provider_message_id = null,
      payload = v_payload,
      sent_at = null,
      updated_at = v_now
  where id = p_analysis_id;

  return jsonb_build_object(
    'status', 'claimed',
    'retryCount', v_retry_count,
    'checklist', v_checklist
  );
end;
$function$;

revoke all on function public.claim_linkedin_coach_email_delivery(text, uuid, text, text, text)
  from public, anon, authenticated;
grant execute on function public.claim_linkedin_coach_email_delivery(text, uuid, text, text, text)
  to service_role;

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
grant select on table public.admin_audit_archives to service_role;

drop trigger if exists admin_audit_archives_immutable
  on public.admin_audit_archives;
create trigger admin_audit_archives_immutable
before update on public.admin_audit_archives
for each row execute function public.guard_admin_audit_archive_update();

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
-- Persist one frozen LinkedIn Coach choice after validating it against the saved report.
create or replace function public.update_linkedin_coach_step_progress(
  p_user_id text,
  p_analysis_id uuid,
  p_step_id text,
  p_decision text,
  p_selection jsonb default '{}'::jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_checklist jsonb;
  v_steps jsonb;
  v_step jsonb;
  v_presentation jsonb;
  v_progress jsonb;
  v_progress_value jsonb;
  v_selection jsonb := coalesce(p_selection, '{}'::jsonb);
  v_option_id text;
  v_now timestamptz := clock_timestamp();
begin
  if p_user_id is null
    or p_analysis_id is null
    or p_step_id is null
    or char_length(p_step_id) not between 1 and 120
    or p_step_id !~ '^[A-Za-z0-9._:-]+$'
    or p_decision is null
    or p_decision not in ('add_to_checklist', 'keep_current', 'confirmed')
    or jsonb_typeof(v_selection) is distinct from 'object'
    or octet_length(v_selection::text) > 4096
  then
    return null;
  end if;
  if exists (
    select 1
    from jsonb_object_keys(v_selection) as keys(key)
    where key not in ('optionId', 'skillIds', 'rewriteIds', 'clarificationIds', 'experienceActionIds', 'experienceClarificationIds')
  ) then
    return null;
  end if;

  if v_selection ? 'optionId' then
    if jsonb_typeof(v_selection -> 'optionId') is distinct from 'string' then
      return null;
    end if;
    v_option_id := btrim(v_selection ->> 'optionId');
    if char_length(v_option_id) not between 1 and 120
      or v_option_id !~ '^[A-Za-z0-9._:-]+$'
    then
      return null;
    end if;
    v_selection := jsonb_set(v_selection, '{optionId}', to_jsonb(v_option_id), false);
  end if;

  if v_selection ? 'skillIds' then
    if jsonb_typeof(v_selection -> 'skillIds') is distinct from 'array' then
      return null;
    end if;
    if jsonb_array_length(v_selection -> 'skillIds') > 12
      or exists (
        select 1
        from jsonb_array_elements(v_selection -> 'skillIds') as skills(item)
        where jsonb_typeof(item) is distinct from 'string'
          or char_length(btrim(item #>> '{}')) not between 1 and 80
          or (item #>> '{}') ~ '[[:cntrl:]]'
      )
      or (
        select count(*) <> count(distinct item)
        from jsonb_array_elements_text(v_selection -> 'skillIds') as skill_values(item)
      )
    then
      return null;
    end if;
  end if;

  if v_selection ? 'rewriteIds' then
    if jsonb_typeof(v_selection -> 'rewriteIds') is distinct from 'array' then
      return null;
    end if;
    if jsonb_array_length(v_selection -> 'rewriteIds') > 3
      or exists (
        select 1
        from jsonb_array_elements(v_selection -> 'rewriteIds') as rewrites(item)
        where jsonb_typeof(item) is distinct from 'string'
          or char_length(btrim(item #>> '{}')) not between 1 and 120
          or (item #>> '{}') !~ '^[A-Za-z0-9._:-]+$'
      )
      or (
        select count(*) <> count(distinct item)
        from jsonb_array_elements_text(v_selection -> 'rewriteIds') as rewrite_values(item)
      )
    then
      return null;
    end if;
  end if;

  if v_selection ? 'clarificationIds' then
    if jsonb_typeof(v_selection -> 'clarificationIds') is distinct from 'array' then
      return null;
    end if;
    if jsonb_array_length(v_selection -> 'clarificationIds') > 3
      or exists (
        select 1
        from jsonb_array_elements(v_selection -> 'clarificationIds') as clarifications(item)
        where jsonb_typeof(item) is distinct from 'string'
          or char_length(btrim(item #>> '{}')) not between 1 and 120
          or (item #>> '{}') !~ '^[A-Za-z0-9._:-]+$'
      )
      or (
        select count(*) <> count(distinct item)
        from jsonb_array_elements_text(v_selection -> 'clarificationIds') as clarification_values(item)
      )
    then
      return null;
    end if;
  end if;

  if v_selection ? 'experienceActionIds' then
    if jsonb_typeof(v_selection -> 'experienceActionIds') is distinct from 'array' then
      return null;
    end if;
    if jsonb_array_length(v_selection -> 'experienceActionIds') > 12
      or exists (
        select 1
        from jsonb_array_elements(v_selection -> 'experienceActionIds') as experience_actions(item)
        where jsonb_typeof(item) is distinct from 'string'
          or char_length(btrim(item #>> '{}')) not between 1 and 120
          or (item #>> '{}') !~ '^[A-Za-z0-9._:-]+$'
      )
      or (
        select count(*) <> count(distinct item)
        from jsonb_array_elements_text(v_selection -> 'experienceActionIds') as experience_action_values(item)
      )
    then
      return null;
    end if;
  end if;

  if v_selection ? 'experienceClarificationIds' then
    if jsonb_typeof(v_selection -> 'experienceClarificationIds') is distinct from 'array' then
      return null;
    end if;
    if jsonb_array_length(v_selection -> 'experienceClarificationIds') > 12
      or exists (
        select 1
        from jsonb_array_elements(v_selection -> 'experienceClarificationIds') as experience_clarifications(item)
        where jsonb_typeof(item) is distinct from 'string'
          or char_length(btrim(item #>> '{}')) not between 1 and 120
          or (item #>> '{}') !~ '^[A-Za-z0-9._:-]+$'
      )
      or (
        select count(*) <> count(distinct item)
        from jsonb_array_elements_text(v_selection -> 'experienceClarificationIds') as experience_clarification_values(item)
      )
    then
      return null;
    end if;
  end if;

  if coalesce(jsonb_array_length(v_selection -> 'experienceActionIds'), 0)
      + coalesce(jsonb_array_length(v_selection -> 'experienceClarificationIds'), 0) > 12
  then
    return null;
  end if;

  if v_selection ? 'rewriteIds'
    and v_selection ? 'clarificationIds'
    and exists (
      select 1
      from jsonb_array_elements_text(v_selection -> 'rewriteIds') as rewrites(item)
      join jsonb_array_elements_text(v_selection -> 'clarificationIds') as clarifications(item)
        on clarifications.item = rewrites.item
    )
  then
    return null;
  end if;

  if v_selection ? 'experienceActionIds'
    and v_selection ? 'experienceClarificationIds'
    and exists (
      select 1
      from jsonb_array_elements_text(v_selection -> 'experienceActionIds') as experience_actions(item)
      join jsonb_array_elements_text(v_selection -> 'experienceClarificationIds') as experience_clarifications(item)
        on experience_clarifications.item = experience_actions.item
    )
  then
    return null;
  end if;

  select checklist
    into v_checklist
  from public.linkedin_audits
  where id = p_analysis_id
    and user_id = p_user_id
  for update;

  if not found or jsonb_typeof(v_checklist) is distinct from 'object' then
    return null;
  end if;

  v_steps := v_checklist #> '{intelligence,coach,steps}';
  if jsonb_typeof(v_steps) is distinct from 'array' then
    return null;
  end if;

  select item
    into v_step
  from jsonb_array_elements(v_steps) as steps(item)
  where item ->> 'id' = p_step_id
  limit 1;

  if not found
    or (p_decision = 'confirmed' and v_step ->> 'status' is distinct from 'pass')
  then
    return null;
  end if;

  v_presentation := v_step -> 'presentation';
  if p_decision = 'add_to_checklist'
    and not (case v_presentation ->> 'kind'
      when 'copy-comparison' then
        coalesce(btrim(v_step ->> 'action'), '') <> ''
        or coalesce(btrim(v_step ->> 'suggestion'), '') <> ''
        or coalesce(btrim(v_presentation ->> 'suggested'), '') <> ''
        or case
          when jsonb_typeof(v_presentation -> 'options') = 'array'
            then jsonb_array_length(v_presentation -> 'options') > 0
          else false
        end
      when 'skills-evidence' then
        coalesce(btrim(v_step ->> 'action'), '') <> ''
        or coalesce(btrim(v_step ->> 'suggestion'), '') <> ''
        or case
          when jsonb_typeof(v_presentation -> 'suggested') = 'array'
            then jsonb_array_length(v_presentation -> 'suggested') > 0
          else false
        end
      when 'rewrite-pairs' then
        coalesce(btrim(v_step ->> 'action'), '') <> ''
        or coalesce(btrim(v_step ->> 'suggestion'), '') <> ''
        or case
          when jsonb_typeof(v_presentation -> 'items') = 'array'
            then jsonb_array_length(v_presentation -> 'items') > 0
          else false
        end
      when 'experience-entries' then case
        when v_presentation ->> 'decisionMode' = 'role-reminders' then
          coalesce(btrim(v_step ->> 'action'), '') <> ''
          or coalesce(btrim(v_step ->> 'suggestion'), '') <> ''
          or case
            when jsonb_typeof(v_presentation -> 'entries') = 'array'
              then jsonb_array_length(v_presentation -> 'entries') > 0
            else false
          end
        else coalesce(btrim(v_step ->> 'action'), '') <> ''
          or coalesce(btrim(v_step ->> 'suggestion'), '') <> ''
      end
      when 'recommendation-templates' then case
        when jsonb_typeof(v_presentation -> 'templates') = 'array'
          then jsonb_array_length(v_presentation -> 'templates') > 0
        else false
      end
      when 'media-diagnostic' then true
      else coalesce(btrim(v_step ->> 'action'), '') <> ''
        or coalesce(btrim(v_step ->> 'suggestion'), '') <> ''
    end)
  then
    return null;
  end if;

  if p_decision = 'add_to_checklist'
    and v_presentation ->> 'kind' = 'copy-comparison'
  then
    if jsonb_typeof(v_presentation -> 'options') is distinct from 'array' then
      return null;
    end if;
    if jsonb_array_length(v_presentation -> 'options') > 0
      and (
        v_option_id is null
        or not exists (
          select 1
          from jsonb_array_elements(v_presentation -> 'options') as options(item)
          where item ->> 'id' = v_option_id
        )
      )
    then
      return null;
    end if;
  end if;

  if p_decision = 'add_to_checklist'
    and v_presentation ->> 'kind' = 'skills-evidence'
  then
    if jsonb_typeof(v_presentation -> 'suggested') is distinct from 'array' then
      return null;
    end if;
    if jsonb_array_length(v_presentation -> 'suggested') > 0
      and coalesce(jsonb_array_length(v_selection -> 'skillIds'), 0) = 0
    then
      return null;
    end if;
  end if;

  if p_decision = 'add_to_checklist'
    and v_presentation ->> 'kind' = 'rewrite-pairs'
  then
    if jsonb_typeof(v_presentation -> 'items') is distinct from 'array' then
      return null;
    end if;
    if jsonb_array_length(v_presentation -> 'items') > 0
      and coalesce(jsonb_array_length(v_selection -> 'rewriteIds'), 0)
        + coalesce(jsonb_array_length(v_selection -> 'clarificationIds'), 0) = 0
    then
      return null;
    end if;
  end if;

  if p_decision = 'add_to_checklist'
    and v_presentation ->> 'kind' = 'experience-entries'
    and v_presentation ->> 'decisionMode' = 'role-reminders'
  then
    if jsonb_typeof(v_presentation -> 'entries') is distinct from 'array' then
      return null;
    end if;
    if jsonb_array_length(v_presentation -> 'entries') > 0
      and coalesce(jsonb_array_length(v_selection -> 'experienceActionIds'), 0)
        + coalesce(jsonb_array_length(v_selection -> 'experienceClarificationIds'), 0) = 0
    then
      return null;
    end if;
  end if;

  if v_option_id is not null and (
    v_presentation ->> 'kind' is distinct from 'copy-comparison'
    or jsonb_typeof(v_presentation -> 'options') is distinct from 'array'
    or not exists (
      select 1
      from jsonb_array_elements(v_presentation -> 'options') as options(item)
      where item ->> 'id' = v_option_id
    )
  ) then
    return null;
  end if;

  if v_selection ? 'skillIds' and (
    v_presentation ->> 'kind' is distinct from 'skills-evidence'
    or jsonb_typeof(v_presentation -> 'suggested') is distinct from 'array'
    or exists (
      select 1
      from jsonb_array_elements(v_selection -> 'skillIds') as requested(item)
      where not exists (
        select 1
        from jsonb_array_elements(v_presentation -> 'suggested') as allowed(item)
        where allowed.item = requested.item
      )
    )
  ) then
    return null;
  end if;

  if v_selection ? 'rewriteIds' and (
    v_presentation ->> 'kind' is distinct from 'rewrite-pairs'
    or jsonb_typeof(v_presentation -> 'items') is distinct from 'array'
    or exists (
      select 1
      from jsonb_array_elements_text(v_selection -> 'rewriteIds') as requested(item)
      where not exists (
        select 1
        from jsonb_array_elements(v_presentation -> 'items') as allowed(item)
        where allowed.item ->> 'id' = requested.item
          and allowed.item -> 'requiresClarification' is distinct from 'true'::jsonb
      )
    )
  ) then
    return null;
  end if;

  if v_selection ? 'clarificationIds' and (
    v_presentation ->> 'kind' is distinct from 'rewrite-pairs'
    or jsonb_typeof(v_presentation -> 'items') is distinct from 'array'
    or exists (
      select 1
      from jsonb_array_elements_text(v_selection -> 'clarificationIds') as requested(item)
      where not exists (
        select 1
        from jsonb_array_elements(v_presentation -> 'items') as allowed(item)
        where allowed.item ->> 'id' = requested.item
          and allowed.item -> 'requiresClarification' is not distinct from 'true'::jsonb
      )
    )
  ) then
    return null;
  end if;

  if v_selection ? 'experienceActionIds' and (
    v_presentation ->> 'kind' is distinct from 'experience-entries'
    or v_presentation ->> 'decisionMode' is distinct from 'role-reminders'
    or jsonb_typeof(v_presentation -> 'entries') is distinct from 'array'
    or exists (
      select 1
      from jsonb_array_elements_text(v_selection -> 'experienceActionIds') as requested(item)
      where not exists (
        select 1
        from jsonb_array_elements(v_presentation -> 'entries') as allowed(item)
        where allowed.item ->> 'id' = requested.item
          and allowed.item ->> 'status' = 'warning'
          and allowed.item -> 'requiresClarification' is distinct from 'true'::jsonb
      )
    )
  ) then
    return null;
  end if;

  if v_selection ? 'experienceClarificationIds' and (
    v_presentation ->> 'kind' is distinct from 'experience-entries'
    or v_presentation ->> 'decisionMode' is distinct from 'role-reminders'
    or jsonb_typeof(v_presentation -> 'entries') is distinct from 'array'
    or exists (
      select 1
      from jsonb_array_elements_text(v_selection -> 'experienceClarificationIds') as requested(item)
      where not exists (
        select 1
        from jsonb_array_elements(v_presentation -> 'entries') as allowed(item)
        where allowed.item ->> 'id' = requested.item
          and allowed.item ->> 'status' = 'warning'
          and allowed.item -> 'requiresClarification' is not distinct from 'true'::jsonb
      )
    )
  ) then
    return null;
  end if;

  if exists (
    select 1
    from public.notification_deliveries
    where id = p_analysis_id
      and user_id = p_user_id
      and channel = 'email'
      and status in ('processing', 'delivered')
  ) then
    return jsonb_build_object('status', 'locked');
  end if;

  if p_decision <> 'add_to_checklist' then
    v_selection := '{}'::jsonb;
  end if;
  v_progress_value := jsonb_build_object(
    'decision', p_decision,
    'updatedAt', v_now
  );
  if v_selection <> '{}'::jsonb then
    v_progress_value := v_progress_value || jsonb_build_object('selection', v_selection);
  end if;

  v_progress := case
    when jsonb_typeof(v_checklist -> 'coachStepProgress') = 'object'
      then v_checklist -> 'coachStepProgress'
    else '{}'::jsonb
  end;
  v_progress := jsonb_set(v_progress, array[p_step_id], v_progress_value, true);
  v_checklist := jsonb_set(v_checklist, array['coachStepProgress'], v_progress, true);

  update public.linkedin_audits
  set checklist = v_checklist
  where id = p_analysis_id
    and user_id = p_user_id;

  return jsonb_build_object('status', 'updated', 'progress', v_progress);
end;
$function$;

revoke all on function public.update_linkedin_coach_step_progress(text, uuid, text, text, jsonb)
  from public, anon, authenticated;
grant execute on function public.update_linkedin_coach_step_progress(text, uuid, text, text, jsonb)
  to service_role;

-- Freshness-fenced LinkedIn Coach entry points. Keep the v1 implementations
-- above owner-only so bootstrap installs match the forward migration state.
create or replace function public.linkedin_current_analysis_fence(
  p_user_id text,
  p_analysis_id uuid,
  p_expected_fingerprint text
)
returns text
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_latest_analysis_id uuid;
  v_checklist jsonb;
begin
  if p_user_id is null
    or char_length(p_user_id) not between 1 and 256
    or p_analysis_id is null
    or p_expected_fingerprint is null
    or p_expected_fingerprint !~ '^[0-9a-f]{64}$'
  then
    return 'unavailable';
  end if;

  -- The immediate linkedin_audits.user_id foreign key must take a key-share
  -- lock on this parent row for inserts. Holding FOR UPDATE therefore prevents
  -- a newer same-user analysis from appearing between this check and mutation.
  perform 1
  from public.app_users
  where id = p_user_id
  for update;

  if not found then
    return 'unavailable';
  end if;

  select id, checklist
    into v_latest_analysis_id, v_checklist
  from public.linkedin_audits
  where user_id = p_user_id
  order by created_at desc, id desc
  limit 1
  for update;

  if not found then
    return 'unavailable';
  end if;
  if v_latest_analysis_id is distinct from p_analysis_id then
    return 'newer_analysis_exists';
  end if;
  if jsonb_typeof(v_checklist) is distinct from 'object'
    or v_checklist #>> '{evidenceSnapshot,schemaVersion}' is distinct from '1.0'
    or coalesce(v_checklist #>> '{evidenceSnapshot,fingerprint}', '') !~ '^[0-9a-f]{64}$'
  then
    return 'snapshot_missing';
  end if;
  if v_checklist #>> '{evidenceSnapshot,fingerprint}' is distinct from p_expected_fingerprint then
    return 'fingerprint_mismatch';
  end if;
  return 'current';
end;
$function$;

revoke all on function public.linkedin_current_analysis_fence(text, uuid, text)
  from public, anon, authenticated, service_role;

create or replace function public.update_current_linkedin_analysis_progress(
  p_user_id text,
  p_analysis_id uuid,
  p_expected_fingerprint text,
  p_progress_kind text,
  p_item_id text,
  p_value text
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_fence text;
begin
  v_fence := public.linkedin_current_analysis_fence(
    p_user_id,
    p_analysis_id,
    p_expected_fingerprint
  );
  if v_fence <> 'current' then
    return jsonb_build_object('status', 'stale', 'reason', v_fence);
  end if;
  return public.update_linkedin_analysis_progress(
    p_user_id,
    p_analysis_id,
    p_progress_kind,
    p_item_id,
    p_value
  );
end;
$function$;

revoke all on function public.update_current_linkedin_analysis_progress(text, uuid, text, text, text, text)
  from public, anon, authenticated, service_role;
grant execute on function public.update_current_linkedin_analysis_progress(text, uuid, text, text, text, text)
  to service_role;

create or replace function public.update_current_linkedin_coach_step_progress(
  p_user_id text,
  p_analysis_id uuid,
  p_expected_fingerprint text,
  p_step_id text,
  p_decision text,
  p_selection jsonb default '{}'::jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_fence text;
begin
  v_fence := public.linkedin_current_analysis_fence(
    p_user_id,
    p_analysis_id,
    p_expected_fingerprint
  );
  if v_fence <> 'current' then
    return jsonb_build_object('status', 'stale', 'reason', v_fence);
  end if;
  return public.update_linkedin_coach_step_progress(
    p_user_id,
    p_analysis_id,
    p_step_id,
    p_decision,
    coalesce(p_selection, '{}'::jsonb)
  );
end;
$function$;

revoke all on function public.update_current_linkedin_coach_step_progress(text, uuid, text, text, text, jsonb)
  from public, anon, authenticated, service_role;
grant execute on function public.update_current_linkedin_coach_step_progress(text, uuid, text, text, text, jsonb)
  to service_role;

create or replace function public.claim_current_linkedin_coach_email_delivery(
  p_user_id text,
  p_analysis_id uuid,
  p_expected_fingerprint text,
  p_recipient text,
  p_subject text,
  p_claim_token text
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_fence text;
  v_result jsonb;
begin
  v_fence := public.linkedin_current_analysis_fence(
    p_user_id,
    p_analysis_id,
    p_expected_fingerprint
  );
  if v_fence <> 'current' then
    return jsonb_build_object('status', 'stale', 'reason', v_fence);
  end if;

  v_result := public.claim_linkedin_coach_email_delivery(
    p_user_id,
    p_analysis_id,
    p_recipient,
    p_subject,
    p_claim_token
  );
  if v_result ->> 'status' = 'claimed' then
    update public.notification_deliveries
    set payload = coalesce(payload, '{}'::jsonb) || jsonb_build_object(
          'evidenceFingerprint', p_expected_fingerprint
        ),
        updated_at = clock_timestamp()
    where id = p_analysis_id
      and user_id = p_user_id
      and channel = 'email'
      and status = 'processing'
      and payload ->> 'claimToken' = p_claim_token;
    if not found then
      raise exception using
        errcode = 'P0001',
        message = 'LinkedIn checklist freshness fence could not be persisted.';
    end if;
  end if;
  return v_result;
end;
$function$;

revoke all on function public.claim_current_linkedin_coach_email_delivery(text, uuid, text, text, text, text)
  from public, anon, authenticated, service_role;
grant execute on function public.claim_current_linkedin_coach_email_delivery(text, uuid, text, text, text, text)
  to service_role;

revoke execute on function public.update_linkedin_analysis_progress(text, uuid, text, text, text)
  from service_role;
revoke execute on function public.update_linkedin_coach_step_progress(text, uuid, text, text, jsonb)
  from service_role;
revoke execute on function public.claim_linkedin_coach_email_delivery(text, uuid, text, text, text)
  from service_role;

-- Learning catalog for skill-gap recommendations.
--
-- learning_resources holds courses, learning paths, certifications, videos, and
-- official docs from the curated seed, the Microsoft Learn catalog, and the
-- YouTube Data API. Rows are keyed by (provider, external_id) so every sync is
-- an idempotent upsert. learning_catalog_searches records each paid YouTube
-- search so the sync can cache results for 14 days and stay under the daily
-- quota. learning_resource_proposals is the review queue for a later scout:
-- nothing in it is shown to users until a human approves it.
--
-- All three tables are server-only: RLS on, no policies, service role grants.

create table if not exists public.learning_resources (
  id               uuid primary key default gen_random_uuid(),
  provider         text not null check (char_length(provider) between 1 and 60),
  external_id      text not null check (char_length(external_id) between 1 and 300),
  title            text not null check (char_length(title) between 1 and 300),
  url              text not null check (url ~ '^https://' and char_length(url) <= 2000),
  kind             text not null check (kind in ('video', 'course', 'certification', 'path', 'docs')),
  skills           text[] not null default '{}'::text[],
  level            text check (level in ('beginner', 'intermediate', 'advanced')),
  is_free          boolean not null default false,
  has_certificate  boolean not null default false,
  duration_minutes integer check (duration_minutes is null or duration_minutes between 0 and 100000),
  published_at     timestamptz,
  last_verified_at timestamptz,
  active           boolean not null default true,
  metadata         jsonb not null default '{}'::jsonb check (jsonb_typeof(metadata) = 'object'),
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  constraint learning_resources_provider_external_id_key unique (provider, external_id)
);

create index if not exists learning_resources_skills_idx
  on public.learning_resources using gin (skills);
create index if not exists learning_resources_active_kind_idx
  on public.learning_resources (kind)
  where active;

create table if not exists public.learning_catalog_searches (
  provider     text not null check (char_length(provider) between 1 and 60),
  query_key    text not null check (char_length(query_key) between 1 and 300),
  searched_at  timestamptz not null default now(),
  result_count integer not null default 0 check (result_count >= 0),
  primary key (provider, query_key)
);

create index if not exists learning_catalog_searches_recent_idx
  on public.learning_catalog_searches (provider, searched_at desc);

create table if not exists public.learning_resource_proposals (
  id            uuid primary key default gen_random_uuid(),
  provider      text not null check (char_length(provider) between 1 and 60),
  external_id   text not null check (char_length(external_id) between 1 and 300),
  title         text not null check (char_length(title) between 1 and 300),
  url           text not null check (url ~ '^https://' and char_length(url) <= 2000),
  kind          text not null check (kind in ('video', 'course', 'certification', 'path', 'docs')),
  skills        text[] not null default '{}'::text[],
  rationale     text check (rationale is null or char_length(rationale) <= 2000),
  proposed_by   text not null check (char_length(proposed_by) between 1 and 120),
  status        text not null default 'pending' check (status in ('pending', 'approved', 'rejected')),
  reviewed_by   text,
  reviewed_at   timestamptz,
  metadata      jsonb not null default '{}'::jsonb check (jsonb_typeof(metadata) = 'object'),
  created_at    timestamptz not null default now(),
  constraint learning_resource_proposals_review_check check (
    (status = 'pending' and reviewed_at is null) or (status <> 'pending' and reviewed_at is not null)
  )
);

create unique index if not exists learning_resource_proposals_pending_idx
  on public.learning_resource_proposals (provider, external_id)
  where status = 'pending';

create or replace function public.touch_learning_resource_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $function$
begin
  new.updated_at := now();
  return new;
end;
$function$;

drop trigger if exists learning_resources_touch_updated_at on public.learning_resources;
create trigger learning_resources_touch_updated_at
  before update on public.learning_resources
  for each row execute function public.touch_learning_resource_updated_at();

revoke all on function public.touch_learning_resource_updated_at() from public, anon, authenticated;

alter table public.learning_resources enable row level security;
alter table public.learning_catalog_searches enable row level security;
alter table public.learning_resource_proposals enable row level security;

revoke all on table public.learning_resources from anon, authenticated;
revoke all on table public.learning_catalog_searches from anon, authenticated;
revoke all on table public.learning_resource_proposals from anon, authenticated;
grant select, insert, update, delete on table public.learning_resources to service_role;
grant select, insert, update, delete on table public.learning_catalog_searches to service_role;
grant select, insert, update, delete on table public.learning_resource_proposals to service_role;
-- Live job feed: open roles from public employer job boards (Greenhouse, Lever, Ashby), plus an
-- optional licensed aggregator. Postings are normalized into one searchable, service-role-only
-- table, refreshed by a scheduled job, and ranked against each member's canonical Resume.

create table if not exists public.job_sources (
  id uuid primary key default gen_random_uuid(),
  kind text not null check (kind in ('greenhouse', 'lever', 'ashby', 'adzuna')),
  board_token text not null check (
    char_length(board_token) between 1 and 120
    and board_token ~ '^[A-Za-z0-9._-]+$'
  ),
  company_name text not null check (char_length(company_name) between 1 and 160),
  country text not null default 'IN' check (country ~ '^[A-Z]{2}$'),
  enabled boolean not null default true,
  last_synced_at timestamptz,
  last_status text not null default 'pending' check (last_status in ('pending', 'ok', 'empty', 'failed')),
  last_error text check (last_error is null or char_length(last_error) <= 500),
  last_job_count integer not null default 0 check (last_job_count >= 0),
  consecutive_failures integer not null default 0 check (consecutive_failures >= 0),
  added_by text not null default 'seed' check (char_length(added_by) between 1 and 256),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint job_sources_kind_token_key unique (kind, board_token)
);

create table if not exists public.job_postings (
  id uuid primary key default gen_random_uuid(),
  source_id uuid not null references public.job_sources(id) on delete cascade,
  external_id text not null check (char_length(external_id) between 1 and 200),
  title text not null check (char_length(title) between 1 and 300),
  company text not null check (char_length(company) between 1 and 160),
  location text check (location is null or char_length(location) <= 300),
  country text check (country is null or country ~ '^[A-Z]{2}$'),
  is_remote boolean not null default false,
  employment_type text check (employment_type is null or char_length(employment_type) <= 80),
  department text check (department is null or char_length(department) <= 160),
  apply_url text not null check (apply_url ~ '^https://' and char_length(apply_url) <= 2048),
  description text not null check (char_length(description) <= 40000),
  skills text[] not null default '{}' check (cardinality(skills) <= 80),
  seniority text check (seniority is null or seniority in ('intern', 'entry', 'mid', 'senior', 'lead', 'manager')),
  required_experience_years smallint check (required_experience_years is null or required_experience_years between 0 and 40),
  posted_at timestamptz,
  first_seen_at timestamptz not null default now(),
  last_seen_at timestamptz not null default now(),
  closed_at timestamptz,
  content_hash text not null check (content_hash ~ '^[0-9a-f]{64}$'),
  search_vector tsvector generated always as (
    setweight(to_tsvector('simple'::regconfig, coalesce(title, '')), 'A')
    || setweight(to_tsvector('simple'::regconfig, coalesce(company, '')), 'B')
    || setweight(to_tsvector('simple'::regconfig, coalesce(location, '')), 'C')
    || setweight(to_tsvector('simple'::regconfig, left(description, 4000)), 'D')
  ) stored,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint job_postings_source_external_key unique (source_id, external_id),
  constraint job_postings_time_check check (
    last_seen_at >= first_seen_at
    and (closed_at is null or closed_at >= first_seen_at)
  )
);

create index if not exists job_postings_open_recent_idx
  on public.job_postings (posted_at desc nulls last)
  where closed_at is null;
create index if not exists job_postings_skills_idx on public.job_postings using gin (skills);
create index if not exists job_postings_search_idx on public.job_postings using gin (search_vector);
create index if not exists job_postings_closed_idx on public.job_postings (closed_at) where closed_at is not null;

create table if not exists public.job_posting_interactions (
  user_id text not null references public.app_users(id) on delete cascade,
  posting_id uuid not null references public.job_postings(id) on delete cascade,
  action text not null check (action in ('saved', 'dismissed', 'apply_clicked')),
  application_id uuid references public.applications(id) on delete set null,
  created_at timestamptz not null default now(),
  primary key (user_id, posting_id, action)
);

create index if not exists job_posting_interactions_posting_idx on public.job_posting_interactions (posting_id);

-- One bounded, reproducible recommendation snapshot per member: recomputed when the Base Resume
-- version or the feed day changes. Items hold posting references and fit projections only.
create table if not exists public.job_recommendation_snapshots (
  user_id text primary key references public.app_users(id) on delete cascade,
  resume_version_id uuid not null,
  feed_day date not null,
  engine_version text not null check (char_length(engine_version) between 1 and 40),
  items jsonb not null default '[]'::jsonb check (
    jsonb_typeof(items) = 'array'
    and jsonb_array_length(items) <= 50
  ),
  created_at timestamptz not null default now()
);

create table if not exists public.job_ingestion_runs (
  id uuid primary key default gen_random_uuid(),
  trigger text not null check (trigger in ('cron', 'admin')),
  status text not null default 'running' check (status in ('running', 'completed', 'failed')),
  sources_attempted integer not null default 0 check (sources_attempted >= 0),
  sources_succeeded integer not null default 0 check (sources_succeeded >= 0),
  postings_upserted integer not null default 0 check (postings_upserted >= 0),
  postings_closed integer not null default 0 check (postings_closed >= 0),
  postings_purged integer not null default 0 check (postings_purged >= 0),
  error text check (error is null or char_length(error) <= 500),
  started_at timestamptz not null default now(),
  finished_at timestamptz,
  constraint job_ingestion_runs_time_check check (finished_at is null or finished_at >= started_at)
);

create index if not exists job_ingestion_runs_started_idx on public.job_ingestion_runs (started_at desc);

alter table public.job_sources enable row level security;
alter table public.job_postings enable row level security;
alter table public.job_posting_interactions enable row level security;
alter table public.job_recommendation_snapshots enable row level security;
alter table public.job_ingestion_runs enable row level security;

revoke all on table public.job_sources from public, anon, authenticated;
revoke all on table public.job_postings from public, anon, authenticated;
revoke all on table public.job_posting_interactions from public, anon, authenticated;
revoke all on table public.job_recommendation_snapshots from public, anon, authenticated;
revoke all on table public.job_ingestion_runs from public, anon, authenticated;

grant select, insert, update, delete on table public.job_sources to service_role;
grant select, insert, update, delete on table public.job_postings to service_role;
grant select, insert, update, delete on table public.job_posting_interactions to service_role;
grant select, insert, update, delete on table public.job_recommendation_snapshots to service_role;
grant select, insert, update, delete on table public.job_ingestion_runs to service_role;

-- Seed: public boards verified on 2026-11-08 to return India-located openings.
insert into public.job_sources (kind, board_token, company_name, added_by) values
  ('greenhouse', 'okta', 'Okta', 'seed'),
  ('greenhouse', 'mongodb', 'MongoDB', 'seed'),
  ('greenhouse', 'purestorage', 'Everpure', 'seed'),
  ('greenhouse', 'inmobi', 'InMobi', 'seed'),
  ('greenhouse', 'zetaglobal', 'Zeta Global', 'seed'),
  ('greenhouse', 'gitlab', 'GitLab', 'seed'),
  ('greenhouse', 'rubrik', 'Rubrik', 'seed'),
  ('greenhouse', 'toast', 'Toast', 'seed'),
  ('greenhouse', 'glance', 'Glance', 'seed'),
  ('greenhouse', 'netskope', 'Netskope', 'seed'),
  ('greenhouse', 'elastic', 'Elastic', 'seed'),
  ('greenhouse', 'hackerrank', 'HackerRank', 'seed'),
  ('greenhouse', 'coinbase', 'Coinbase', 'seed'),
  ('greenhouse', 'druva', 'Druva', 'seed'),
  ('greenhouse', 'airbnb', 'Airbnb', 'seed'),
  ('greenhouse', 'groww', 'Groww', 'seed'),
  ('greenhouse', 'sumologic', 'Sumo Logic', 'seed'),
  ('greenhouse', 'datadog', 'Datadog', 'seed'),
  ('greenhouse', 'samsara', 'Samsara', 'seed'),
  ('greenhouse', 'newrelic', 'New Relic', 'seed'),
  ('greenhouse', 'yugabyte', 'YugabyteDB', 'seed'),
  ('lever', 'mindtickle', 'Mindtickle', 'seed'),
  ('lever', 'fampay', 'Fam', 'seed'),
  ('lever', 'pocketfm', 'Pocket FM', 'seed'),
  ('ashby', 'sarvam', 'Sarvam AI', 'seed'),
  ('ashby', 'spotdraft', 'SpotDraft', 'seed'),
  ('ashby', 'atlan', 'Atlan', 'seed'),
  ('ashby', 'composio', 'Composio', 'seed'),
  ('ashby', 'clueso', 'Clueso', 'seed')
on conflict (kind, board_token) do nothing;

-- Career Agent: one resumable run per student per input fingerprint. A run holds each specialist
-- agent's bounded output (steps) and the coordinator's plan. It stores references and projections
-- of data other modules already own; it never stores resume text, prompts or model responses.

create table if not exists public.career_agent_runs (
  id uuid primary key default gen_random_uuid(),
  user_id text not null references public.app_users(id) on delete cascade,
  trigger text not null check (trigger in ('resume_upload', 'job_saved', 'interview_finished', 'manual', 'page_view')),
  status text not null default 'running' check (status in ('running', 'completed', 'partial', 'failed')),
  input_fingerprint text not null check (input_fingerprint ~ '^[0-9a-f]{64}$'),
  engine_version text not null check (char_length(engine_version) between 1 and 40),
  steps jsonb not null default '[]'::jsonb check (
    jsonb_typeof(steps) = 'array'
    and jsonb_array_length(steps) <= 12
    and pg_column_size(steps) <= 65536
  ),
  plan jsonb check (plan is null or (jsonb_typeof(plan) = 'object' and pg_column_size(plan) <= 65536)),
  attempts integer not null default 0 check (attempts between 0 and 20),
  lease_until timestamptz,
  error text check (error is null or char_length(error) <= 500),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  completed_at timestamptz,
  constraint career_agent_runs_user_fingerprint_key unique (user_id, input_fingerprint),
  constraint career_agent_runs_time_check check (
    updated_at >= created_at
    and (completed_at is null or completed_at >= created_at)
  )
);

create index if not exists career_agent_runs_user_recent_idx
  on public.career_agent_runs (user_id, updated_at desc);

alter table public.career_agent_runs enable row level security;
revoke all on table public.career_agent_runs from public, anon, authenticated;
grant select, insert, update, delete on table public.career_agent_runs to service_role;
