-- Per-user and app-wide AI usage analytics. Request content is intentionally
-- excluded; only operational metadata and provider-reported token counts are aggregated.

create index if not exists ai_request_logs_provider_created_idx
  on public.ai_request_logs (provider_slug, created_at desc);
create index if not exists ai_request_logs_model_created_idx
  on public.ai_request_logs (model_name, created_at desc);
create index if not exists ai_request_logs_status_created_idx
  on public.ai_request_logs (status, created_at desc);
create index if not exists usage_events_created_idx
  on public.usage_events (created_at desc);
create index if not exists usage_events_feature_created_idx
  on public.usage_events (feature, created_at desc);

create or replace function public.get_ai_usage_analytics(
  p_window_start timestamptz,
  p_window_end timestamptz default now(),
  p_user_id text default null,
  p_user_limit integer default 100
)
returns jsonb
language sql
stable
security invoker
set search_path = public
as $function$
  with base as materialized (
    select *
    from public.ai_request_logs
    where created_at >= coalesce(p_window_start, now() - interval '24 hours')
      and created_at < coalesce(p_window_end, now())
      and (p_user_id is null or user_id = p_user_id)
  ), app_events as materialized (
    select id, user_id, feature, created_at
    from public.usage_events
    where created_at >= coalesce(p_window_start, now() - interval '24 hours')
      and created_at < coalesce(p_window_end, now())
      and (p_user_id is null or user_id = p_user_id)
  ), user_groups as (
    select
      b.user_id,
      coalesce(max(u.name), case when b.user_id is null then 'System' else 'Unknown user' end) as name,
      max(u.email) as email,
      max(u.current_plan) as current_plan,
      count(distinct b.request_id) as requests,
      count(*) as attempts,
      count(*) filter (where b.status = 'success') as successes,
      count(*) filter (where b.status = 'failed') as failures,
      coalesce(sum(b.tokens_in), 0) as tokens_in,
      coalesce(sum(b.tokens_out), 0) as tokens_out,
      coalesce(sum(b.tokens_in), 0) + coalesce(sum(b.tokens_out), 0) as total_tokens,
      coalesce(sum(b.estimated_cost), 0) as estimated_cost,
      round(avg(b.latency_ms) filter (where b.status = 'success')) as avg_latency_ms,
      count(distinct b.feature) as features_used,
      max(b.created_at) as last_request_at
    from base b
    left join public.app_users u on u.id = b.user_id
    group by b.user_id
  ), top_users as (
    select *
    from user_groups
    order by total_tokens desc, attempts desc, last_request_at desc
    limit greatest(1, least(coalesce(p_user_limit, 100), 500))
  ), feature_groups as (
    select
      feature,
      count(distinct request_id) as requests,
      count(*) as attempts,
      count(*) filter (where status = 'success') as successes,
      count(*) filter (where status = 'failed') as failures,
      coalesce(sum(tokens_in), 0) as tokens_in,
      coalesce(sum(tokens_out), 0) as tokens_out,
      coalesce(sum(estimated_cost), 0) as estimated_cost,
      round(avg(latency_ms) filter (where status = 'success')) as avg_latency_ms
    from base
    group by feature
  ), provider_groups as (
    select
      provider_slug,
      count(distinct request_id) as requests,
      count(*) as attempts,
      count(*) filter (where status = 'success') as successes,
      count(*) filter (where status = 'failed') as failures,
      coalesce(sum(tokens_in), 0) as tokens_in,
      coalesce(sum(tokens_out), 0) as tokens_out,
      coalesce(sum(estimated_cost), 0) as estimated_cost,
      round(avg(latency_ms) filter (where status = 'success')) as avg_latency_ms,
      count(*) filter (where fallback_from is not null) as fallbacks
    from base
    group by provider_slug
  ), model_groups as (
    select
      provider_slug,
      model_name,
      count(distinct request_id) as requests,
      count(*) as attempts,
      count(*) filter (where status = 'success') as successes,
      count(*) filter (where status = 'failed') as failures,
      coalesce(sum(tokens_in), 0) as tokens_in,
      coalesce(sum(tokens_out), 0) as tokens_out,
      coalesce(sum(estimated_cost), 0) as estimated_cost,
      round(avg(latency_ms) filter (where status = 'success')) as avg_latency_ms
    from base
    group by provider_slug, model_name
  ), time_groups as (
    select
      case
        when coalesce(p_window_end, now()) - coalesce(p_window_start, now() - interval '24 hours') <= interval '2 days'
          then date_trunc('hour', created_at)
        else date_trunc('day', created_at)
      end as bucket,
      count(distinct request_id) as requests,
      count(*) as attempts,
      count(*) filter (where status = 'success') as successes,
      count(*) filter (where status = 'failed') as failures,
      coalesce(sum(tokens_in), 0) as tokens_in,
      coalesce(sum(tokens_out), 0) as tokens_out,
      coalesce(sum(estimated_cost), 0) as estimated_cost
    from base
    group by 1
  ), app_user_groups as (
    select
      e.user_id,
      coalesce(max(u.name), 'Unknown user') as name,
      max(u.email) as email,
      max(u.current_plan) as current_plan,
      count(*) as events,
      count(distinct e.feature) as features_used,
      max(e.created_at) as last_event_at
    from app_events e
    left join public.app_users u on u.id = e.user_id
    group by e.user_id
  ), app_feature_groups as (
    select feature, count(*) as events, count(distinct user_id) as users
    from app_events
    group by feature
  )
  select jsonb_build_object(
    'window_start', coalesce(p_window_start, now() - interval '24 hours'),
    'window_end', coalesce(p_window_end, now()),
    'summary', jsonb_build_object(
      'requests', (select count(distinct request_id) from base),
      'attempts', (select count(*) from base),
      'successes', (select count(*) from base where status = 'success'),
      'failures', (select count(*) from base where status = 'failed'),
      'active', (select count(*) from base where status = 'running' and created_at >= now() - interval '10 minutes'),
      'active_users', (select count(distinct user_id) from base where user_id is not null),
      'product_active_users', (select count(distinct user_id) from app_events),
      'product_events', (select count(*) from app_events),
      'system_requests', (select count(distinct request_id) from base where user_id is null),
      'tokens_in', (select coalesce(sum(tokens_in), 0) from base),
      'tokens_out', (select coalesce(sum(tokens_out), 0) from base),
      'estimated_cost', (select coalesce(sum(estimated_cost), 0) from base),
      'average_latency_ms', (select round(avg(latency_ms) filter (where status = 'success')) from base),
      'fallbacks', (select count(*) from base where fallback_from is not null)
    ),
    'users', coalesce((select jsonb_agg(to_jsonb(top_users) order by total_tokens desc, attempts desc) from top_users), '[]'::jsonb),
    'features', coalesce((select jsonb_agg(to_jsonb(feature_groups) order by requests desc) from feature_groups), '[]'::jsonb),
    'providers', coalesce((select jsonb_agg(to_jsonb(provider_groups) order by requests desc) from provider_groups), '[]'::jsonb),
    'models', coalesce((select jsonb_agg(to_jsonb(model_groups) order by requests desc) from model_groups), '[]'::jsonb),
    'timeline', coalesce((select jsonb_agg(to_jsonb(time_groups) order by bucket) from time_groups), '[]'::jsonb),
    'product_users', coalesce((select jsonb_agg(to_jsonb(app_user_groups) order by events desc) from app_user_groups), '[]'::jsonb),
    'product_features', coalesce((select jsonb_agg(to_jsonb(app_feature_groups) order by events desc) from app_feature_groups), '[]'::jsonb)
  );
$function$;

revoke execute on function public.get_ai_usage_analytics(timestamptz, timestamptz, text, integer)
  from public, anon, authenticated;
grant execute on function public.get_ai_usage_analytics(timestamptz, timestamptz, text, integer)
  to service_role;

notify pgrst, 'reload schema';
