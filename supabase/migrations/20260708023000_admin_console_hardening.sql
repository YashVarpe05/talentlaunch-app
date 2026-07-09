-- Talent Launch admin console + project unlock hardening.
-- Idempotent migration for existing Supabase projects.

alter table public.app_users add column if not exists is_admin boolean not null default false;

create table if not exists public.admin_project_templates (
  id              uuid primary key default gen_random_uuid(),
  owner_user_id   text not null references public.app_users(id) on delete cascade,
  name            text not null,
  title           text not null,
  description     text not null,
  category        text not null check (category in ('dsa', 'web_dev', 'ai_ml')),
  skills          jsonb not null default '[]'::jsonb,
  tags            jsonb not null default '[]'::jsonb,
  files           jsonb not null default '[]'::jsonb,
  visibility      text not null default 'public',
  requires_unlock boolean not null default true,
  price_amount    integer,
  price_currency  text,
  is_active       boolean not null default true,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);
alter table public.admin_project_templates add column if not exists tags jsonb not null default '[]'::jsonb;
alter table public.admin_project_templates add column if not exists visibility text not null default 'public';
alter table public.admin_project_templates add column if not exists requires_unlock boolean not null default true;
alter table public.admin_project_templates add column if not exists price_amount integer;
alter table public.admin_project_templates add column if not exists price_currency text;
do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'admin_project_templates_visibility_check') then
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
  if not exists (select 1 from pg_constraint where conname = 'generated_projects_admin_template_id_fkey') then
    alter table public.generated_projects
      add constraint generated_projects_admin_template_id_fkey
      foreign key (admin_template_id)
      references public.admin_project_templates(id)
      on delete set null;
  end if;
end $$;
create index if not exists generated_projects_admin_template_idx
  on public.generated_projects (admin_template_id, created_at desc);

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
  if not exists (select 1 from pg_constraint where conname = 'payments_admin_template_id_fkey') then
    alter table public.payments
      add constraint payments_admin_template_id_fkey
      foreign key (admin_template_id)
      references public.admin_project_templates(id)
      on delete set null;
  end if;
  if not exists (select 1 from pg_constraint where conname = 'payments_razorpay_order_id_key')
     and not exists (select 1 from pg_constraint where conname = 'payments_order_id_unique') then
    alter table public.payments
      add constraint payments_order_id_unique
      unique (razorpay_order_id);
  end if;
end $$;
create unique index if not exists payments_razorpay_order_id_unique_idx
  on public.payments (razorpay_order_id);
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

alter table public.admin_project_templates enable row level security;
alter table public.user_project_assignments enable row level security;
alter table public.generated_projects enable row level security;
alter table public.payments enable row level security;
alter table public.admin_integration_configs enable row level security;
alter table public.admin_pricing_configs enable row level security;
alter table public.project_unlocks enable row level security;
alter table public.admin_audit_logs enable row level security;

revoke all on table public.admin_project_templates from anon, authenticated;
revoke all on table public.user_project_assignments from anon, authenticated;
revoke all on table public.generated_projects from anon, authenticated;
revoke all on table public.payments from anon, authenticated;
revoke all on table public.admin_integration_configs from anon, authenticated;
revoke all on table public.admin_pricing_configs from anon, authenticated;
revoke all on table public.project_unlocks from anon, authenticated;
revoke all on table public.admin_audit_logs from anon, authenticated;

grant select, insert, update, delete on table public.admin_project_templates to service_role;
grant select, insert, update, delete on table public.user_project_assignments to service_role;
grant select, insert, update, delete on table public.generated_projects to service_role;
grant select, insert, update, delete on table public.payments to service_role;
grant select, insert, update, delete on table public.admin_integration_configs to service_role;
grant select, insert, update, delete on table public.admin_pricing_configs to service_role;
grant select, insert, update, delete on table public.project_unlocks to service_role;
grant select, insert, update, delete on table public.admin_audit_logs to service_role;
