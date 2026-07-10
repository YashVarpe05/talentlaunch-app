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
  name text not null,
  offset_days integer not null,
  template_key text not null references public.notification_templates(key) on delete restrict,
  channels jsonb not null default '["in_app"]'::jsonb,
  delivery_time_utc time not null default '09:00',
  is_active boolean not null default true,
  updated_by text references public.app_users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint subscription_reminder_offset_check check (offset_days between -365 and 365),
  unique (name)
);

create table if not exists public.notification_deliveries (
  id uuid primary key default gen_random_uuid(),
  user_id text not null references public.app_users(id) on delete cascade,
  rule_id uuid references public.subscription_reminder_rules(id) on delete set null,
  template_key text references public.notification_templates(key) on delete set null,
  channel text not null,
  recipient text,
  scheduled_for timestamptz not null,
  status text not null default 'queued',
  delivery_result text,
  retry_count integer not null default 0,
  provider_message_id text,
  payload jsonb not null default '{}'::jsonb,
  sent_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint notification_deliveries_channel_check check (channel in ('email', 'in_app', 'push', 'sms', 'whatsapp')),
  constraint notification_deliveries_status_check check (status in ('queued', 'processing', 'delivered', 'failed', 'skipped')),
  constraint notification_deliveries_retry_check check (retry_count between 0 and 20),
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

notify pgrst, 'reload schema';
