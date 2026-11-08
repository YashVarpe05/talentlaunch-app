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
