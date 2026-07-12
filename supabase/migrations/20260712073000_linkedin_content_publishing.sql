-- User-approved LinkedIn content drafts and OAuth publishing credentials.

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

notify pgrst, 'reload schema';
