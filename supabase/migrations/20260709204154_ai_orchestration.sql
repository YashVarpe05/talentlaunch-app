-- Talent Launch provider-agnostic AI orchestration.
-- Provider credentials and request metadata are service-role only. Safe to run repeatedly.

create extension if not exists pgcrypto;

create table if not exists public.ai_providers (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique,
  name text not null,
  adapter text not null check (adapter in ('openai_responses', 'openai_compatible', 'anthropic', 'gemini', 'custom')),
  base_url text,
  enabled boolean not null default false,
  priority integer not null default 100 check (priority between 0 and 10000),
  region text,
  timeout_ms integer not null default 45000 check (timeout_ms between 1000 and 300000),
  max_retries integer not null default 1 check (max_retries between 0 and 5),
  rate_limit_rpm integer check (rate_limit_rpm is null or rate_limit_rpm > 0),
  circuit_failure_threshold integer not null default 3 check (circuit_failure_threshold between 1 and 20),
  circuit_cooldown_seconds integer not null default 60 check (circuit_cooldown_seconds between 5 and 3600),
  consecutive_failures integer not null default 0,
  circuit_open_until timestamptz,
  last_success_at timestamptz,
  last_error_at timestamptz,
  last_error text,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  updated_by text
);

create table if not exists public.ai_provider_keys (
  id uuid primary key default gen_random_uuid(),
  provider_id uuid not null references public.ai_providers(id) on delete cascade,
  label text not null,
  encrypted_value text not null,
  masked_value text not null,
  fingerprint text not null,
  enabled boolean not null default true,
  priority integer not null default 100 check (priority between 0 and 10000),
  consecutive_failures integer not null default 0,
  circuit_open_until timestamptz,
  last_success_at timestamptz,
  last_error_at timestamptz,
  last_error text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  updated_by text,
  unique (provider_id, fingerprint)
);

create table if not exists public.ai_models (
  id uuid primary key default gen_random_uuid(),
  provider_id uuid not null references public.ai_providers(id) on delete cascade,
  model_id text not null,
  name text not null,
  enabled boolean not null default true,
  is_default boolean not null default false,
  priority integer not null default 100 check (priority between 0 and 10000),
  capabilities jsonb not null default '{"text":true,"json":true,"stream":true}'::jsonb,
  input_cost_per_million numeric(14,6) not null default 0 check (input_cost_per_million >= 0),
  output_cost_per_million numeric(14,6) not null default 0 check (output_cost_per_million >= 0),
  quality_score integer not null default 50 check (quality_score between 0 and 100),
  latency_score integer not null default 50 check (latency_score between 0 and 100),
  context_window integer check (context_window is null or context_window > 0),
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  updated_by text,
  unique (provider_id, model_id)
);

create unique index if not exists ai_models_one_default_per_provider_idx
  on public.ai_models (provider_id) where is_default;

create table if not exists public.ai_feature_routes (
  feature text primary key,
  agent text not null,
  mode text not null default 'auto' check (mode in ('auto', 'manual', 'priority', 'cost', 'performance', 'latency', 'fallback')),
  model_chain jsonb not null default '[]'::jsonb,
  enabled boolean not null default true,
  max_attempts integer not null default 5 check (max_attempts between 1 and 20),
  timeout_ms integer check (timeout_ms is null or timeout_ms between 1000 and 300000),
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  updated_by text
);

create table if not exists public.ai_request_logs (
  id uuid primary key default gen_random_uuid(),
  request_id uuid not null,
  user_id text,
  feature text not null,
  agent text not null,
  mode text not null,
  provider_id uuid references public.ai_providers(id) on delete set null,
  provider_slug text not null,
  model_id uuid references public.ai_models(id) on delete set null,
  model_name text not null,
  key_id uuid references public.ai_provider_keys(id) on delete set null,
  status text not null check (status in ('running', 'success', 'failed')),
  latency_ms integer,
  tokens_in integer,
  tokens_out integer,
  estimated_cost numeric(14,8),
  attempt_number integer not null default 1,
  retry_count integer not null default 0,
  fallback_from text,
  error_code text,
  error_message text,
  created_at timestamptz not null default now(),
  completed_at timestamptz
);

create index if not exists ai_providers_routing_idx
  on public.ai_providers (enabled, priority, circuit_open_until);
create index if not exists ai_provider_keys_routing_idx
  on public.ai_provider_keys (provider_id, enabled, priority, circuit_open_until);
create index if not exists ai_models_routing_idx
  on public.ai_models (provider_id, enabled, priority);
create index if not exists ai_request_logs_created_idx
  on public.ai_request_logs (created_at desc);
create index if not exists ai_request_logs_feature_idx
  on public.ai_request_logs (feature, created_at desc);
create index if not exists ai_request_logs_user_idx
  on public.ai_request_logs (user_id, created_at desc);
create index if not exists ai_request_logs_request_idx
  on public.ai_request_logs (request_id, attempt_number);

create or replace function public.record_ai_attempt_result(
  target_provider_id uuid,
  target_key_id uuid,
  was_successful boolean,
  failure_message text default null
)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if was_successful then
    update public.ai_providers
      set consecutive_failures = 0,
          circuit_open_until = null,
          last_success_at = now(),
          last_error = null,
          updated_at = now()
      where id = target_provider_id;
    if target_key_id is not null then
      update public.ai_provider_keys
        set consecutive_failures = 0,
            circuit_open_until = null,
            last_success_at = now(),
            last_error = null,
            updated_at = now()
        where id = target_key_id;
    end if;
  else
    update public.ai_providers
      set consecutive_failures = consecutive_failures + 1,
          circuit_open_until = case
            when consecutive_failures + 1 >= circuit_failure_threshold
              then now() + make_interval(secs => circuit_cooldown_seconds)
            else circuit_open_until
          end,
          last_error_at = now(),
          last_error = left(coalesce(failure_message, 'Provider request failed'), 500),
          updated_at = now()
      where id = target_provider_id;
    if target_key_id is not null then
      update public.ai_provider_keys
        set consecutive_failures = consecutive_failures + 1,
            circuit_open_until = case
              when consecutive_failures + 1 >= 3 then now() + interval '60 seconds'
              else circuit_open_until
            end,
            last_error_at = now(),
            last_error = left(coalesce(failure_message, 'Provider request failed'), 500),
            updated_at = now()
        where id = target_key_id;
    end if;
  end if;
end;
$$;

create or replace function public.get_ai_admin_metrics(window_start timestamptz default now() - interval '24 hours')
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  with base as (
    select * from public.ai_request_logs where created_at >= window_start
  ), provider_groups as (
    select
      provider_slug,
      count(distinct request_id) as requests,
      count(*) as attempts,
      count(*) filter (where status = 'success') as successes,
      count(*) filter (where status = 'failed') as failures,
      round(avg(latency_ms) filter (where status = 'success')) as avg_latency_ms,
      coalesce(sum(tokens_in), 0) as tokens_in,
      coalesce(sum(tokens_out), 0) as tokens_out,
      coalesce(sum(estimated_cost), 0) as estimated_cost,
      count(*) filter (where fallback_from is not null) as fallbacks
    from base
    group by provider_slug
  ), feature_groups as (
    select
      feature,
      count(distinct request_id) as requests,
      count(*) as attempts,
      count(*) filter (where status = 'success') as successes,
      count(*) filter (where status = 'failed') as failures,
      round(avg(latency_ms) filter (where status = 'success')) as avg_latency_ms,
      coalesce(sum(tokens_in), 0) as tokens_in,
      coalesce(sum(tokens_out), 0) as tokens_out,
      coalesce(sum(estimated_cost), 0) as estimated_cost
    from base
    group by feature
  )
  select jsonb_build_object(
    'window_start', window_start,
    'requests', (select count(distinct request_id) from base),
    'attempts', (select count(*) from base),
    'successes', (select count(*) from base where status = 'success'),
    'failures', (select count(*) from base where status = 'failed'),
    'active', (select count(*) from base where status = 'running' and created_at >= now() - interval '10 minutes'),
    'tokens_in', (select coalesce(sum(tokens_in), 0) from base),
    'tokens_out', (select coalesce(sum(tokens_out), 0) from base),
    'estimated_cost', (select coalesce(sum(estimated_cost), 0) from base),
    'average_latency_ms', (select round(avg(latency_ms) filter (where status = 'success')) from base),
    'fallbacks', (select count(*) from base where fallback_from is not null),
    'providers', coalesce((select jsonb_agg(to_jsonb(provider_groups) order by requests desc) from provider_groups), '[]'::jsonb),
    'features', coalesce((select jsonb_agg(to_jsonb(feature_groups) order by requests desc) from feature_groups), '[]'::jsonb)
  );
$$;

insert into public.ai_providers (slug, name, adapter, base_url, priority, enabled, metadata)
values
  ('openai', 'OpenAI', 'openai_responses', 'https://api.openai.com/v1', 10, true, '{"env":"OPENAI_API_KEY","auth":"bearer"}'),
  ('gemini', 'Google Gemini', 'gemini', 'https://generativelanguage.googleapis.com/v1beta', 20, true, '{"env":"GEMINI_API_KEY","auth":"api_key"}'),
  ('anthropic', 'Anthropic', 'anthropic', 'https://api.anthropic.com/v1', 30, true, '{"env":"ANTHROPIC_API_KEY","auth":"api_key"}'),
  ('xai', 'xAI', 'openai_compatible', 'https://api.x.ai/v1', 40, false, '{"env":"XAI_API_KEY","auth":"bearer"}'),
  ('mistral', 'Mistral AI', 'openai_compatible', 'https://api.mistral.ai/v1', 50, false, '{"env":"MISTRAL_API_KEY","auth":"bearer"}'),
  ('groq', 'Groq', 'openai_compatible', 'https://api.groq.com/openai/v1', 60, false, '{"env":"GROQ_API_KEY","auth":"bearer"}'),
  ('together', 'Together AI', 'openai_compatible', 'https://api.together.xyz/v1', 70, false, '{"env":"TOGETHER_API_KEY","auth":"bearer"}'),
  ('openrouter', 'OpenRouter', 'openai_compatible', 'https://openrouter.ai/api/v1', 80, false, '{"env":"OPENROUTER_API_KEY","auth":"bearer"}'),
  ('cohere', 'Cohere', 'openai_compatible', 'https://api.cohere.ai/compatibility/v1', 90, false, '{"env":"COHERE_API_KEY","auth":"bearer"}'),
  ('deepseek', 'DeepSeek', 'openai_compatible', 'https://api.deepseek.com', 100, false, '{"env":"DEEPSEEK_API_KEY","auth":"bearer"}'),
  ('ollama', 'Ollama', 'openai_compatible', 'http://127.0.0.1:11434/v1', 110, false, '{"auth":"none","local":true}'),
  ('azure_openai', 'Azure OpenAI', 'openai_responses', null, 120, false, '{"env":"AZURE_OPENAI_API_KEY","auth":"api_key","requires_base_url":true}'),
  ('aws_bedrock', 'AWS Bedrock', 'custom', null, 130, false, '{"auth":"aws_sigv4","requires_adapter":true}'),
  ('vertex_ai', 'Google Vertex AI', 'custom', null, 140, false, '{"auth":"oauth","requires_adapter":true}')
on conflict (slug) do update set
  name = excluded.name,
  adapter = excluded.adapter,
  metadata = public.ai_providers.metadata || excluded.metadata;

insert into public.ai_models (
  provider_id, model_id, name, is_default, priority, quality_score, latency_score
)
select p.id, 'gpt-5.4-mini', 'GPT-5.4 mini',
  not exists (select 1 from public.ai_models m where m.provider_id = p.id and m.is_default),
  10, 82, 82
from public.ai_providers p where p.slug = 'openai'
on conflict (provider_id, model_id) do nothing;

insert into public.ai_models (
  provider_id, model_id, name, is_default, priority, quality_score, latency_score
)
select p.id, 'gemini-2.5-flash', 'Gemini 2.5 Flash',
  not exists (select 1 from public.ai_models m where m.provider_id = p.id and m.is_default),
  10, 75, 90
from public.ai_providers p where p.slug = 'gemini'
on conflict (provider_id, model_id) do nothing;

insert into public.ai_models (
  provider_id, model_id, name, is_default, priority, quality_score, latency_score
)
select p.id, 'claude-opus-4-8', 'Claude Opus 4.8',
  not exists (select 1 from public.ai_models m where m.provider_id = p.id and m.is_default),
  10, 95, 55
from public.ai_providers p where p.slug = 'anthropic'
on conflict (provider_id, model_id) do nothing;

insert into public.ai_models (
  provider_id, model_id, name, is_default, priority, quality_score, latency_score,
  capabilities
)
select p.id, 'llama3.2', 'Llama 3.2 (local)',
  not exists (select 1 from public.ai_models m where m.provider_id = p.id and m.is_default),
  10, 55, 65,
  '{"text":true,"json":true,"stream":true,"json_mode":true}'::jsonb
from public.ai_providers p where p.slug = 'ollama'
on conflict (provider_id, model_id) do nothing;

insert into public.ai_feature_routes (feature, agent, mode)
values
  ('default', 'career', 'auto'),
  ('resume_match', 'resume', 'performance'),
  ('resume_optimize', 'resume', 'performance'),
  ('resume_check', 'resume', 'performance'),
  ('linkedin_analyze', 'linkedin', 'auto'),
  ('github_readme', 'github', 'latency'),
  ('application_kit', 'job_description', 'auto'),
  ('interview_prep', 'career', 'performance'),
  ('cover_letter', 'career', 'auto'),
  ('project_metadata', 'project', 'cost')
on conflict (feature) do nothing;

alter table public.ai_providers enable row level security;
alter table public.ai_provider_keys enable row level security;
alter table public.ai_models enable row level security;
alter table public.ai_feature_routes enable row level security;
alter table public.ai_request_logs enable row level security;

revoke all on table public.ai_providers from anon, authenticated;
revoke all on table public.ai_provider_keys from anon, authenticated;
revoke all on table public.ai_models from anon, authenticated;
revoke all on table public.ai_feature_routes from anon, authenticated;
revoke all on table public.ai_request_logs from anon, authenticated;
revoke execute on function public.record_ai_attempt_result(uuid, uuid, boolean, text) from public, anon, authenticated;
revoke execute on function public.get_ai_admin_metrics(timestamptz) from public, anon, authenticated;

grant select, insert, update, delete on table public.ai_providers to service_role;
grant select, insert, update, delete on table public.ai_provider_keys to service_role;
grant select, insert, update, delete on table public.ai_models to service_role;
grant select, insert, update, delete on table public.ai_feature_routes to service_role;
grant select, insert, update, delete on table public.ai_request_logs to service_role;
grant execute on function public.record_ai_attempt_result(uuid, uuid, boolean, text) to service_role;
grant execute on function public.get_ai_admin_metrics(timestamptz) to service_role;

notify pgrst, 'reload schema';
