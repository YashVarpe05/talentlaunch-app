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

notify pgrst, 'reload schema';
