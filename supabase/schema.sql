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
  current_plan    text not null default 'free',      -- free | resume_ats | resume_linkedin | full_package
  is_admin        boolean not null default false,
  plan_expires_at timestamptz,
  created_at      timestamptz not null default now()
);
alter table public.app_users add column if not exists is_admin boolean not null default false;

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

create table if not exists public.linkedin_audits (
  id           uuid primary key default gen_random_uuid(),
  user_id      text not null references public.app_users(id) on delete cascade,
  jd_id        uuid references public.job_descriptions(id) on delete set null,
  storage_path text,
  score        numeric,
  checklist    jsonb,
  created_at   timestamptz not null default now()
);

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
    select 1 from pg_constraint where conname = 'payments_order_id_unique'
  ) then
    alter table public.payments
      add constraint payments_order_id_unique
      unique (razorpay_order_id);
  end if;
end $$;
create index if not exists payments_item_idx on public.payments (item_type, item_id, created_at desc);
create index if not exists payments_user_idx on public.payments (user_id, created_at desc);
create unique index if not exists payments_razorpay_order_id_unique_idx
  on public.payments (razorpay_order_id);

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
alter table public.linkedin_audits     enable row level security;
alter table public.github_integrations enable row level security;
alter table public.generated_projects  enable row level security;
alter table public.admin_project_templates enable row level security;
alter table public.user_project_assignments enable row level security;
alter table public.payments            enable row level security;
alter table public.admin_integration_configs enable row level security;
alter table public.admin_pricing_configs enable row level security;
alter table public.project_unlocks enable row level security;
alter table public.admin_audit_logs enable row level security;

-- These tables are accessed only from Next.js server code with the service role.
-- Do not expose admin library data to browser-side anon/authenticated clients.
revoke all on table public.app_users from anon, authenticated;
revoke all on table public.job_descriptions from anon, authenticated;
revoke all on table public.resumes from anon, authenticated;
revoke all on table public.resume_checker_reports from anon, authenticated;
revoke all on table public.linkedin_audits from anon, authenticated;
revoke all on table public.github_integrations from anon, authenticated;
revoke all on table public.admin_project_templates from anon, authenticated;
revoke all on table public.user_project_assignments from anon, authenticated;
revoke all on table public.generated_projects from anon, authenticated;
revoke all on table public.payments from anon, authenticated;
revoke all on table public.admin_integration_configs from anon, authenticated;
revoke all on table public.admin_pricing_configs from anon, authenticated;
revoke all on table public.project_unlocks from anon, authenticated;
revoke all on table public.admin_audit_logs from anon, authenticated;
grant select, insert, update, delete on table public.app_users to service_role;
grant select, insert, update, delete on table public.job_descriptions to service_role;
grant select, insert, update, delete on table public.resumes to service_role;
grant select, insert, update, delete on table public.resume_checker_reports to service_role;

notify pgrst, 'reload schema';
grant select, insert, update, delete on table public.linkedin_audits to service_role;
grant select, insert, update, delete on table public.github_integrations to service_role;
grant select, insert, update, delete on table public.admin_project_templates to service_role;
grant select, insert, update, delete on table public.user_project_assignments to service_role;
grant select, insert, update, delete on table public.generated_projects to service_role;
grant select, insert, update, delete on table public.payments to service_role;
grant select, insert, update, delete on table public.admin_integration_configs to service_role;
grant select, insert, update, delete on table public.admin_pricing_configs to service_role;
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
