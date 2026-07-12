-- Versioned Portfolio Intelligence analyses and explicit recommendation decisions.

create table if not exists public.portfolio_analyses (
  id uuid primary key default gen_random_uuid(),
  user_id text not null references public.app_users(id) on delete cascade,
  version_number integer not null check (version_number > 0),
  portfolio_url text not null check (char_length(portfolio_url) between 8 and 2048),
  source_fingerprint text not null check (source_fingerprint ~ '^[0-9a-f]{64}$'),
  schema_version text not null,
  engine_version text not null,
  analysis_json jsonb not null check (jsonb_typeof(analysis_json) = 'object'),
  overall_score numeric(5,1) not null check (overall_score between 0 and 100),
  performance_score numeric(5,1) not null check (performance_score between 0 and 100),
  seo_score numeric(5,1) not null check (seo_score between 0 and 100),
  accessibility_score numeric(5,1) not null check (accessibility_score between 0 and 100),
  project_quality_score numeric(5,1) not null check (project_quality_score between 0 and 100),
  lighthouse_status text not null check (lighthouse_status in ('available', 'unavailable', 'not_configured')),
  generated_at timestamptz not null,
  created_at timestamptz not null default now(),
  constraint portfolio_analysis_user_version_unique unique (user_id, version_number),
  constraint portfolio_analysis_user_fingerprint_unique unique (user_id, source_fingerprint)
);

create table if not exists public.portfolio_recommendations (
  id uuid primary key default gen_random_uuid(),
  user_id text not null references public.app_users(id) on delete cascade,
  analysis_id uuid not null references public.portfolio_analyses(id) on delete cascade,
  recommendation_key text not null check (recommendation_key ~ '^portfolio_[0-9a-f]{8}$'),
  category text not null check (category in ('performance', 'seo', 'accessibility', 'project_quality', 'professional_branding', 'technical_quality', 'content_quality', 'recruiter_experience', 'portfolio_completeness', 'ui_ux')),
  priority text not null check (priority in ('critical', 'high', 'medium', 'low')),
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected')),
  recommendation_json jsonb not null check (jsonb_typeof(recommendation_json) = 'object'),
  decision_reason text check (decision_reason is null or char_length(decision_reason) <= 500),
  decided_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint portfolio_recommendation_unique unique (analysis_id, recommendation_key),
  constraint portfolio_recommendation_decision_check check (
    (status = 'pending' and decided_at is null) or
    (status in ('approved', 'rejected') and decided_at is not null)
  )
);

create table if not exists public.portfolio_audit_log (
  id uuid primary key default gen_random_uuid(),
  user_id text not null references public.app_users(id) on delete cascade,
  analysis_id uuid references public.portfolio_analyses(id) on delete set null,
  recommendation_id uuid references public.portfolio_recommendations(id) on delete set null,
  action text not null check (action in ('analysis.generated', 'recommendation.approved', 'recommendation.rejected')),
  details jsonb not null default '{}'::jsonb check (jsonb_typeof(details) = 'object'),
  created_at timestamptz not null default now()
);

create index if not exists portfolio_analyses_user_created_idx on public.portfolio_analyses (user_id, created_at desc);
create index if not exists portfolio_analyses_url_created_idx on public.portfolio_analyses (user_id, portfolio_url, created_at desc);
create index if not exists portfolio_recommendations_user_status_idx on public.portfolio_recommendations (user_id, status, updated_at desc);
create index if not exists portfolio_recommendations_analysis_idx on public.portfolio_recommendations (analysis_id, created_at);
create index if not exists portfolio_audit_user_created_idx on public.portfolio_audit_log (user_id, created_at desc);

alter table public.portfolio_analyses enable row level security;
alter table public.portfolio_recommendations enable row level security;
alter table public.portfolio_audit_log enable row level security;
revoke all on table public.portfolio_analyses from public, anon, authenticated;
revoke all on table public.portfolio_recommendations from public, anon, authenticated;
revoke all on table public.portfolio_audit_log from public, anon, authenticated;
grant select, insert, update, delete on table public.portfolio_analyses to service_role;
grant select, insert, update, delete on table public.portfolio_recommendations to service_role;
grant select, insert on table public.portfolio_audit_log to service_role;

create or replace function public.save_portfolio_analysis(
  p_user_id text,
  p_portfolio_url text,
  p_source_fingerprint text,
  p_schema_version text,
  p_engine_version text,
  p_analysis_json jsonb,
  p_overall_score numeric,
  p_performance_score numeric,
  p_seo_score numeric,
  p_accessibility_score numeric,
  p_project_quality_score numeric,
  p_lighthouse_status text,
  p_generated_at timestamptz
)
returns table (analysis_id uuid, version_number integer, was_created boolean)
language plpgsql
security invoker
set search_path = ''
as $function$
declare
  existing_id uuid;
  existing_version integer;
  next_version integer;
begin
  if p_user_id is null or char_length(p_user_id) < 3
    or char_length(p_portfolio_url) not between 8 and 2048
    or p_source_fingerprint !~ '^[0-9a-f]{64}$'
    or jsonb_typeof(p_analysis_json) <> 'object'
    or p_overall_score not between 0 and 100
    or p_performance_score not between 0 and 100
    or p_seo_score not between 0 and 100
    or p_accessibility_score not between 0 and 100
    or p_project_quality_score not between 0 and 100
    or p_lighthouse_status not in ('available', 'unavailable', 'not_configured') then
    raise exception 'INVALID_PORTFOLIO_ANALYSIS_INPUT';
  end if;

  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_user_id || ':portfolio-analysis', 0));
  select analysis.id, analysis.version_number into existing_id, existing_version
  from public.portfolio_analyses as analysis
  where analysis.user_id = p_user_id and analysis.source_fingerprint = p_source_fingerprint;
  if existing_id is not null then
    return query select existing_id, existing_version, false;
    return;
  end if;

  select coalesce(max(analysis.version_number), 0) + 1 into next_version
  from public.portfolio_analyses as analysis where analysis.user_id = p_user_id;
  insert into public.portfolio_analyses (
    user_id, version_number, portfolio_url, source_fingerprint, schema_version,
    engine_version, analysis_json, overall_score, performance_score, seo_score,
    accessibility_score, project_quality_score, lighthouse_status, generated_at
  ) values (
    p_user_id, next_version, p_portfolio_url, p_source_fingerprint, p_schema_version,
    p_engine_version, p_analysis_json, p_overall_score, p_performance_score, p_seo_score,
    p_accessibility_score, p_project_quality_score, p_lighthouse_status, p_generated_at
  ) returning id into existing_id;
  return query select existing_id, next_version, true;
end;
$function$;

revoke all on function public.save_portfolio_analysis(text, text, text, text, text, jsonb, numeric, numeric, numeric, numeric, numeric, text, timestamptz) from public, anon, authenticated;
grant execute on function public.save_portfolio_analysis(text, text, text, text, text, jsonb, numeric, numeric, numeric, numeric, numeric, text, timestamptz) to service_role;

create or replace function public.review_portfolio_recommendation(
  p_user_id text,
  p_recommendation_id uuid,
  p_status text,
  p_reason text default null
)
returns text
language plpgsql
security invoker
set search_path = ''
as $function$
declare
  recommendation public.portfolio_recommendations%rowtype;
  decision_time timestamptz := pg_catalog.now();
begin
  if p_status not in ('approved', 'rejected') or (p_reason is not null and char_length(p_reason) > 500) then
    raise exception 'INVALID_PORTFOLIO_RECOMMENDATION_DECISION';
  end if;
  select * into recommendation from public.portfolio_recommendations
  where id = p_recommendation_id and user_id = p_user_id for update;
  if not found then return 'not_found'; end if;
  if recommendation.status <> 'pending' then return 'already_decided'; end if;
  update public.portfolio_recommendations
  set status = p_status,
      recommendation_json = pg_catalog.jsonb_set(recommendation_json, '{status}', pg_catalog.to_jsonb(p_status), true),
      decision_reason = p_reason,
      decided_at = decision_time,
      updated_at = decision_time
  where id = p_recommendation_id;
  insert into public.portfolio_audit_log (user_id, analysis_id, recommendation_id, action, details, created_at)
  values (p_user_id, recommendation.analysis_id, p_recommendation_id,
    case when p_status = 'approved' then 'recommendation.approved' else 'recommendation.rejected' end,
    pg_catalog.jsonb_build_object('recommendationKey', recommendation.recommendation_key, 'reason', p_reason), decision_time);
  return 'reviewed';
end;
$function$;

revoke all on function public.review_portfolio_recommendation(text, uuid, text, text) from public, anon, authenticated;
grant execute on function public.review_portfolio_recommendation(text, uuid, text, text) to service_role;

notify pgrst, 'reload schema';
