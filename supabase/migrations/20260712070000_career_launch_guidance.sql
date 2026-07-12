-- Paid Career Launch 1:1 booking lifecycle. Payment remains in the shared
-- payments ledger; this table stores service delivery state only.

create table if not exists public.career_guidance_bookings (
  id uuid primary key default gen_random_uuid(),
  user_id text not null references public.app_users(id) on delete cascade,
  payment_id uuid references public.payments(id) on delete set null,
  report_id uuid references public.resume_checker_reports(id) on delete set null,
  mentor_user_id text references public.app_users(id) on delete set null,
  status text not null default 'payment_pending'
    check (status in ('payment_pending', 'ready_to_schedule', 'scheduled', 'completed', 'cancelled', 'refunded')),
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

create index if not exists career_guidance_bookings_user_created_idx
  on public.career_guidance_bookings (user_id, created_at desc);
create index if not exists career_guidance_bookings_status_scheduled_idx
  on public.career_guidance_bookings (status, scheduled_at)
  where status in ('ready_to_schedule', 'scheduled');
create unique index if not exists career_guidance_bookings_payment_uidx
  on public.career_guidance_bookings (payment_id) where payment_id is not null;
create unique index if not exists career_guidance_bookings_provider_uidx
  on public.career_guidance_bookings (provider, provider_booking_id)
  where provider_booking_id is not null;

alter table public.career_guidance_bookings enable row level security;
revoke all on table public.career_guidance_bookings from public, anon, authenticated;
grant select, insert, update, delete on table public.career_guidance_bookings to service_role;

insert into public.admin_pricing_configs (key, label, amount, currency, is_active)
values ('career_launch_call', 'Career Launch 1:1', 50000, 'INR', true)
on conflict (key) do nothing;

notify pgrst, 'reload schema';
