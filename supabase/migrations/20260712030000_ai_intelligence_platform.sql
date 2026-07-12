-- TalentLaunch AI Intelligence Platform. Server-only observability metadata;
-- prompt and response bodies remain outside telemetry tables.

create table if not exists public.ai_prompts (
  prompt_id text primary key check (prompt_id ~ '^[a-z][a-z0-9_.-]{2,100}$'),
  module text not null check (char_length(module) between 2 and 80),
  owner text not null check (char_length(owner) between 2 and 120),
  purpose text not null check (char_length(purpose) between 2 and 500),
  expected_output_schema text not null check (char_length(expected_output_schema) between 2 and 160),
  supported_models jsonb not null default '["*"]'::jsonb check (jsonb_typeof(supported_models) = 'array'),
  safety_constraints jsonb not null default '[]'::jsonb check (jsonb_typeof(safety_constraints) = 'array'),
  evaluation_metrics jsonb not null default '[]'::jsonb check (jsonb_typeof(evaluation_metrics) = 'array'),
  active_version integer not null default 1 check (active_version > 0),
  deprecated boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  updated_by text references public.app_users(id) on delete set null
);

create table if not exists public.ai_prompt_versions (
  id uuid primary key default gen_random_uuid(),
  prompt_id text not null references public.ai_prompts(prompt_id) on delete cascade,
  version integer not null check (version > 0),
  system_task text not null check (char_length(system_task) between 2 and 12000),
  content_hash text not null check (content_hash ~ '^[0-9a-f]{64}$'),
  change_note text check (change_note is null or char_length(change_note) <= 1000),
  author_user_id text references public.app_users(id) on delete set null,
  performance_before jsonb not null default '{}'::jsonb check (jsonb_typeof(performance_before) = 'object'),
  performance_after jsonb not null default '{}'::jsonb check (jsonb_typeof(performance_after) = 'object'),
  status text not null default 'published' check (status in ('published','deprecated')),
  created_at timestamptz not null default now(),
  unique (prompt_id, version),
  unique (prompt_id, content_hash)
);

create table if not exists public.ai_prompt_experiments (
  id uuid primary key default gen_random_uuid(),
  prompt_id text not null references public.ai_prompts(prompt_id) on delete cascade,
  name text not null check (char_length(name) between 2 and 160),
  control_version integer not null check (control_version > 0),
  challenger_version integer not null check (challenger_version > 0 and challenger_version <> control_version),
  challenger_allocation numeric(5,2) not null default 50 check (challenger_allocation between 1 and 99),
  status text not null default 'draft' check (status in ('draft','active','paused','completed','rolled_back')),
  metrics jsonb not null default '{}'::jsonb check (jsonb_typeof(metrics) = 'object'),
  starts_at timestamptz,
  ends_at timestamptz,
  created_by text references public.app_users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (prompt_id, name),
  constraint ai_prompt_experiments_control_version_fkey foreign key (prompt_id, control_version) references public.ai_prompt_versions(prompt_id, version),
  constraint ai_prompt_experiments_challenger_version_fkey foreign key (prompt_id, challenger_version) references public.ai_prompt_versions(prompt_id, version)
);
create unique index if not exists ai_prompt_experiments_one_active_idx on public.ai_prompt_experiments(prompt_id) where status = 'active';

do $migration$
begin
  if not exists (select 1 from pg_catalog.pg_constraint where conname = 'ai_prompt_experiments_control_version_fkey') then
    alter table public.ai_prompt_experiments add constraint ai_prompt_experiments_control_version_fkey foreign key (prompt_id, control_version) references public.ai_prompt_versions(prompt_id, version);
  end if;
  if not exists (select 1 from pg_catalog.pg_constraint where conname = 'ai_prompt_experiments_challenger_version_fkey') then
    alter table public.ai_prompt_experiments add constraint ai_prompt_experiments_challenger_version_fkey foreign key (prompt_id, challenger_version) references public.ai_prompt_versions(prompt_id, version);
  end if;
end
$migration$;

create table if not exists public.ai_feedback_events (
  id uuid primary key default gen_random_uuid(),
  idempotency_key text not null unique check (char_length(idempotency_key) between 16 and 160),
  user_id text references public.app_users(id) on delete cascade,
  request_id uuid,
  feature text not null check (char_length(feature) between 2 and 100),
  prompt_id text references public.ai_prompts(prompt_id) on delete set null,
  prompt_version integer,
  experiment_id uuid references public.ai_prompt_experiments(id) on delete set null,
  prompt_variant text check (prompt_variant is null or prompt_variant in ('control','challenger')),
  suggestion_id text check (suggestion_id is null or char_length(suggestion_id) <= 160),
  outcome text not null check (outcome in ('accepted','rejected','edited','ignored','corrected')),
  reason_code text check (reason_code is null or reason_code ~ '^[a-z0-9_:-]{2,80}$'),
  corrected_value_encrypted text,
  edit_distance integer check (edit_distance is null or edit_distance >= 0),
  metadata jsonb not null default '{}'::jsonb check (jsonb_typeof(metadata) = 'object' and octet_length(metadata::text) <= 16384),
  created_at timestamptz not null default now()
);
alter table public.ai_feedback_events add column if not exists experiment_id uuid references public.ai_prompt_experiments(id) on delete set null;
alter table public.ai_feedback_events add column if not exists prompt_variant text check (prompt_variant is null or prompt_variant in ('control','challenger'));

create table if not exists public.ai_quality_evaluations (
  id uuid primary key default gen_random_uuid(),
  request_log_id uuid references public.ai_request_logs(id) on delete cascade,
  request_id uuid not null,
  prompt_id text references public.ai_prompts(prompt_id) on delete set null,
  prompt_version integer,
  experiment_id uuid references public.ai_prompt_experiments(id) on delete set null,
  prompt_variant text check (prompt_variant is null or prompt_variant in ('control','challenger')),
  provider_slug text,
  model_name text,
  agent text,
  evaluation_source text not null check (evaluation_source in ('runtime_contract','user_feedback','offline_eval','human_review')),
  json_valid boolean,
  schema_compliant boolean,
  grounding_score integer check (grounding_score is null or grounding_score between 0 and 100),
  consistency_score integer check (consistency_score is null or consistency_score between 0 and 100),
  hallucination_risk integer check (hallucination_risk is null or hallucination_risk between 0 and 100),
  confidence_score integer check (confidence_score is null or confidence_score between 0 and 100),
  quality_score integer check (quality_score is null or quality_score between 0 and 100),
  metrics jsonb not null default '{}'::jsonb check (jsonb_typeof(metrics) = 'object' and octet_length(metrics::text) <= 16384),
  created_at timestamptz not null default now(),
  unique (request_log_id, evaluation_source)
);
alter table public.ai_quality_evaluations add column if not exists prompt_variant text check (prompt_variant is null or prompt_variant in ('control','challenger'));

create table if not exists public.ai_observability_alerts (
  id uuid primary key default gen_random_uuid(),
  fingerprint text not null unique check (fingerprint ~ '^[0-9a-f]{64}$'),
  alert_type text not null check (alert_type in ('failure_rate','high_cost','latency_spike','prompt_error','schema_failure','provider_outage','excessive_retries')),
  severity text not null check (severity in ('info','warning','critical')),
  status text not null default 'open' check (status in ('open','acknowledged','resolved')),
  provider_slug text,
  prompt_id text references public.ai_prompts(prompt_id) on delete set null,
  agent text,
  message text not null check (char_length(message) between 2 and 500),
  metrics jsonb not null default '{}'::jsonb check (jsonb_typeof(metrics) = 'object'),
  occurrences integer not null default 1 check (occurrences > 0),
  first_seen_at timestamptz not null default now(),
  last_seen_at timestamptz not null default now(),
  resolved_at timestamptz
);

create table if not exists public.ai_optimization_recommendations (
  id uuid primary key default gen_random_uuid(),
  fingerprint text not null unique check (fingerprint ~ '^[0-9a-f]{64}$'),
  category text not null check (category in ('tokens','cost','latency','retries','fallbacks','caching','context_compression','routing')),
  priority text not null check (priority in ('low','medium','high')),
  prompt_id text references public.ai_prompts(prompt_id) on delete set null,
  provider_slug text,
  title text not null check (char_length(title) between 2 and 200),
  rationale text not null check (char_length(rationale) between 2 and 1000),
  expected_impact text not null check (char_length(expected_impact) between 2 and 500),
  metrics jsonb not null default '{}'::jsonb check (jsonb_typeof(metrics) = 'object'),
  status text not null default 'open' check (status in ('open','accepted','dismissed','completed')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.ai_prompt_audit_log (
  id uuid primary key default gen_random_uuid(),
  prompt_id text references public.ai_prompts(prompt_id) on delete set null,
  actor_user_id text references public.app_users(id) on delete set null,
  action text not null check (char_length(action) between 2 and 100),
  previous_value jsonb,
  new_value jsonb,
  created_at timestamptz not null default now()
);

alter table public.ai_request_logs add column if not exists prompt_id text references public.ai_prompts(prompt_id) on delete set null;
alter table public.ai_request_logs add column if not exists prompt_version integer;
alter table public.ai_request_logs add column if not exists prompt_experiment_id uuid references public.ai_prompt_experiments(id) on delete set null;
alter table public.ai_request_logs add column if not exists prompt_variant text check (prompt_variant is null or prompt_variant in ('control','challenger'));
alter table public.ai_request_logs add column if not exists context_chars integer check (context_chars is null or context_chars >= 0);
alter table public.ai_request_logs add column if not exists streaming_duration_ms integer check (streaming_duration_ms is null or streaming_duration_ms >= 0);
alter table public.ai_request_logs add column if not exists schema_valid boolean;
alter table public.ai_request_logs add column if not exists quality_score integer check (quality_score is null or quality_score between 0 and 100);

create index if not exists ai_prompt_versions_prompt_idx on public.ai_prompt_versions(prompt_id, version desc);
create index if not exists ai_prompts_updated_by_idx on public.ai_prompts(updated_by);
create index if not exists ai_prompt_versions_author_idx on public.ai_prompt_versions(author_user_id);
create index if not exists ai_prompt_experiments_created_by_idx on public.ai_prompt_experiments(created_by);
create index if not exists ai_feedback_prompt_idx on public.ai_feedback_events(prompt_id, prompt_version, created_at desc);
create index if not exists ai_feedback_experiment_idx on public.ai_feedback_events(experiment_id, prompt_variant, created_at desc);
create index if not exists ai_feedback_user_idx on public.ai_feedback_events(user_id, created_at desc);
create index if not exists ai_quality_prompt_idx on public.ai_quality_evaluations(prompt_id, prompt_version, created_at desc);
create index if not exists ai_quality_model_idx on public.ai_quality_evaluations(provider_slug, model_name, created_at desc);
create index if not exists ai_prompt_audit_actor_idx on public.ai_prompt_audit_log(actor_user_id, created_at desc);
create index if not exists ai_alerts_status_idx on public.ai_observability_alerts(status, severity, last_seen_at desc);
create index if not exists ai_recommendations_status_idx on public.ai_optimization_recommendations(status, priority, created_at desc);
create index if not exists ai_request_logs_prompt_idx on public.ai_request_logs(prompt_id, prompt_version, created_at desc);

alter table public.ai_prompts enable row level security;
alter table public.ai_prompt_versions enable row level security;
alter table public.ai_prompt_experiments enable row level security;
alter table public.ai_feedback_events enable row level security;
alter table public.ai_quality_evaluations enable row level security;
alter table public.ai_observability_alerts enable row level security;
alter table public.ai_optimization_recommendations enable row level security;
alter table public.ai_prompt_audit_log enable row level security;

revoke all on table public.ai_prompts, public.ai_prompt_versions, public.ai_prompt_experiments, public.ai_feedback_events, public.ai_quality_evaluations, public.ai_observability_alerts, public.ai_optimization_recommendations, public.ai_prompt_audit_log from public, anon, authenticated;
grant select, insert, update, delete on table public.ai_prompts, public.ai_prompt_experiments, public.ai_observability_alerts, public.ai_optimization_recommendations to service_role;
grant select, insert on table public.ai_prompt_versions, public.ai_feedback_events, public.ai_quality_evaluations, public.ai_prompt_audit_log to service_role;

notify pgrst, 'reload schema';
