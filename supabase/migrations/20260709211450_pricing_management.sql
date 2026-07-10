-- Database-backed subscription pricing, coupons, and subscription lifecycle.
-- All access is server-side through the Supabase service role.

do $$
begin
  if exists (select 1 from pg_constraint where conname = 'app_users_subscription_status_check') then
    alter table public.app_users drop constraint app_users_subscription_status_check;
  end if;
  alter table public.app_users
    add constraint app_users_subscription_status_check
    check (subscription_status in ('inactive', 'active', 'trial', 'cancelled', 'expired'));
exception
  when duplicate_object then null;
end $$;

create table if not exists public.subscription_plans (
  id                    text primary key,
  name                  text not null,
  description           text not null default '',
  badge                 text,
  status                text not null default 'draft',
  display_order         integer not null default 0,
  currency              text not null default 'INR',
  monthly_price         integer,
  quarterly_price       integer,
  yearly_price          integer,
  lifetime_price        integer,
  trial_price           integer,
  trial_days            integer not null default 0,
  tax_percent           numeric(5,2) not null default 0,
  benefits              jsonb not null default '[]'::jsonb,
  features              jsonb not null default '{}'::jsonb,
  usage_limits          jsonb not null default '{}'::jsonb,
  ai_limits             jsonb not null default '{}'::jsonb,
  storage_limits        jsonb not null default '{}'::jsonb,
  support_level         text not null default 'standard',
  metadata              jsonb not null default '{}'::jsonb,
  created_by            text references public.app_users(id) on delete set null,
  updated_by            text references public.app_users(id) on delete set null,
  created_at            timestamptz not null default now(),
  updated_at            timestamptz not null default now(),
  constraint subscription_plans_id_format check (id ~ '^[a-z][a-z0-9_]{1,49}$'),
  constraint subscription_plans_status_check check (status in ('active', 'draft', 'hidden', 'archived')),
  constraint subscription_plans_currency_check check (currency ~ '^[A-Z]{3}$'),
  constraint subscription_plans_prices_check check (
    (monthly_price is null or monthly_price >= 0) and
    (quarterly_price is null or quarterly_price >= 0) and
    (yearly_price is null or yearly_price >= 0) and
    (lifetime_price is null or lifetime_price >= 0) and
    (trial_price is null or trial_price >= 0)
  ),
  constraint subscription_plans_trial_days_check check (trial_days between 0 and 365),
  constraint subscription_plans_tax_check check (tax_percent between 0 and 100)
);

create table if not exists public.pricing_coupons (
  id                  uuid primary key default gen_random_uuid(),
  code                text not null unique,
  description         text not null default '',
  discount_type       text not null,
  discount_value      integer not null,
  currency            text not null default 'INR',
  eligible_plan_ids   jsonb not null default '[]'::jsonb,
  eligible_user_ids   jsonb not null default '[]'::jsonb,
  max_redemptions     integer,
  max_per_user        integer not null default 1,
  starts_at           timestamptz,
  expires_at          timestamptz,
  is_active           boolean not null default true,
  metadata            jsonb not null default '{}'::jsonb,
  created_by          text references public.app_users(id) on delete set null,
  updated_by          text references public.app_users(id) on delete set null,
  created_at          timestamptz not null default now(),
  updated_at          timestamptz not null default now(),
  constraint pricing_coupons_code_check check (code = upper(code) and code ~ '^[A-Z0-9_-]{2,40}$'),
  constraint pricing_coupons_type_check check (discount_type in ('percent', 'fixed')),
  constraint pricing_coupons_value_check check (
    discount_value > 0 and (discount_type <> 'percent' or discount_value <= 100)
  ),
  constraint pricing_coupons_currency_check check (currency ~ '^[A-Z]{3}$'),
  constraint pricing_coupons_max_check check (
    (max_redemptions is null or max_redemptions > 0) and max_per_user > 0
  ),
  constraint pricing_coupons_window_check check (
    starts_at is null or expires_at is null or starts_at < expires_at
  )
);

create table if not exists public.coupon_redemptions (
  id                uuid primary key default gen_random_uuid(),
  coupon_id         uuid not null references public.pricing_coupons(id) on delete restrict,
  user_id           text not null references public.app_users(id) on delete cascade,
  payment_id        uuid references public.payments(id) on delete set null,
  plan_id           text not null,
  discount_amount   integer not null default 0,
  currency          text not null default 'INR',
  created_at        timestamptz not null default now(),
  constraint coupon_redemptions_amount_check check (discount_amount >= 0),
  constraint coupon_redemptions_currency_check check (currency ~ '^[A-Z]{3}$'),
  unique (coupon_id, payment_id)
);

create table if not exists public.subscription_events (
  id             uuid primary key default gen_random_uuid(),
  user_id        text not null references public.app_users(id) on delete cascade,
  from_plan_id   text,
  to_plan_id     text,
  event_type     text not null,
  source         text not null default 'system',
  payment_id     uuid references public.payments(id) on delete set null,
  metadata       jsonb not null default '{}'::jsonb,
  created_at     timestamptz not null default now(),
  constraint subscription_events_type_check check (
    event_type in ('upgrade', 'downgrade', 'cancel', 'reactivate', 'trial_started', 'trial_converted', 'expired', 'admin_change')
  )
);

create index if not exists subscription_plans_status_order_idx
  on public.subscription_plans (status, display_order, created_at);
create index if not exists pricing_coupons_active_idx
  on public.pricing_coupons (is_active, expires_at, created_at desc);
create index if not exists coupon_redemptions_coupon_idx
  on public.coupon_redemptions (coupon_id, created_at desc);
create index if not exists coupon_redemptions_user_idx
  on public.coupon_redemptions (user_id, created_at desc);
create index if not exists subscription_events_user_idx
  on public.subscription_events (user_id, created_at desc);
create index if not exists subscription_events_type_idx
  on public.subscription_events (event_type, created_at desc);
create unique index if not exists subscription_events_payment_unique_idx
  on public.subscription_events (payment_id)
  where payment_id is not null;

insert into public.subscription_plans (
  id, name, description, badge, status, display_order, currency, lifetime_price,
  benefits, features, usage_limits, ai_limits, storage_limits, support_level
)
values
  (
    'free', 'Free', 'Explore resume analysis and core career tools.', null, 'active', 0, 'INR', 0,
    '["Resume checks", "Basic exports", "GitHub README tools"]'::jsonb,
    '{"resume_optimize":{"included":false},"resume_export":{"included":false},"linkedin":{"included":false},"application_kit":{"included":false},"interview_prep":{"included":false},"github_readme":{"included":true},"cover_letter":{"included":false}}'::jsonb,
    '{"resume_match":5,"resume_export":5,"resume_check":5,"github_readme":3,"cover_letter":3}'::jsonb,
    '{"daily_requests":5,"monthly_requests":100,"max_output_tokens":2000}'::jsonb,
    '{"resume_upload_mb":5,"storage_mb":25,"project_upload_mb":20}'::jsonb,
    'community'
  ),
  (
    'resume_ats', 'Resume ATS', 'Get one resume to 90%+ and ATS-ready for a specific job.', null, 'active', 10, 'INR', 50000,
    '["ATS resume rewrite", "JD-matched keywords", "DOCX and PDF download"]'::jsonb,
    '{"resume_optimize":{"included":true},"resume_export":{"included":true},"linkedin":{"included":false},"application_kit":{"included":true},"interview_prep":{"included":true},"github_readme":{"included":true},"cover_letter":{"included":true}}'::jsonb,
    '{"resume_match":20,"resume_optimize":15,"resume_export":30,"resume_check":20,"application_kit":10,"interview_prep":10,"github_readme":10,"cover_letter":15}'::jsonb,
    '{"daily_requests":20,"monthly_requests":500,"max_output_tokens":4000}'::jsonb,
    '{"resume_upload_mb":10,"storage_mb":250,"project_upload_mb":20}'::jsonb,
    'email'
  ),
  (
    'resume_linkedin', 'Resume + LinkedIn', 'Resume optimization plus a role-matched LinkedIn improvement workflow.', 'Popular', 'active', 20, 'INR', 120000,
    '["Everything in Resume ATS", "LinkedIn optimization checklist", "Headline and About rewrite"]'::jsonb,
    '{"resume_optimize":{"included":true},"resume_export":{"included":true},"linkedin":{"included":true},"application_kit":{"included":true},"interview_prep":{"included":true},"github_readme":{"included":true},"cover_letter":{"included":true}}'::jsonb,
    '{"resume_match":20,"resume_optimize":15,"resume_export":30,"resume_check":20,"linkedin_analyze":10,"application_kit":10,"interview_prep":10,"github_readme":10,"cover_letter":15}'::jsonb,
    '{"daily_requests":30,"monthly_requests":750,"max_output_tokens":6000}'::jsonb,
    '{"resume_upload_mb":15,"storage_mb":500,"project_upload_mb":20}'::jsonb,
    'priority_email'
  ),
  (
    'full_package', 'Full Package', 'Resume, LinkedIn, application kit, project support, and interview preparation.', 'Best value', 'active', 30, 'INR', 250000,
    '["Everything in Resume + LinkedIn", "Application kit support", "Portfolio guidance and interview practice"]'::jsonb,
    '{"resume_optimize":{"included":true},"resume_export":{"included":true},"linkedin":{"included":true},"application_kit":{"included":true},"interview_prep":{"included":true},"github_readme":{"included":true},"cover_letter":{"included":true}}'::jsonb,
    '{"resume_match":30,"resume_optimize":20,"resume_export":40,"resume_check":30,"linkedin_analyze":15,"application_kit":15,"interview_prep":15,"github_readme":15,"cover_letter":20}'::jsonb,
    '{"daily_requests":50,"monthly_requests":1500,"max_output_tokens":8000}'::jsonb,
    '{"resume_upload_mb":20,"storage_mb":1024,"project_upload_mb":50}'::jsonb,
    'priority'
  )
on conflict (id) do nothing;

alter table public.subscription_plans enable row level security;
alter table public.pricing_coupons enable row level security;
alter table public.coupon_redemptions enable row level security;
alter table public.subscription_events enable row level security;

revoke all on table public.subscription_plans from anon, authenticated;
revoke all on table public.pricing_coupons from anon, authenticated;
revoke all on table public.coupon_redemptions from anon, authenticated;
revoke all on table public.subscription_events from anon, authenticated;

grant all on table public.subscription_plans to service_role;
grant all on table public.pricing_coupons to service_role;
grant all on table public.coupon_redemptions to service_role;
grant all on table public.subscription_events to service_role;

notify pgrst, 'reload schema';
