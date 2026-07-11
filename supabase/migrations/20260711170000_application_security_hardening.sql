-- Cross-cutting security hardening for webhook replay protection, atomic
-- usage limits, and privileged function search paths.

create table if not exists public.payment_webhook_events (
  event_id text primary key check (length(event_id) between 8 and 200),
  event_type text not null,
  payload_sha256 text not null check (payload_sha256 ~ '^[0-9a-f]{64}$'),
  status text not null default 'processing' check (status in ('processing', 'processed')),
  created_at timestamptz not null default now(),
  processed_at timestamptz
);

create index if not exists payment_webhook_events_created_idx
  on public.payment_webhook_events (created_at desc);

alter table public.payment_webhook_events enable row level security;
revoke all on table public.payment_webhook_events from public, anon, authenticated;
grant select, insert, update, delete on table public.payment_webhook_events to service_role;

create or replace function public.consume_usage_event(
  p_user_id text,
  p_feature text,
  p_limit integer,
  p_window_start timestamptz
)
returns boolean
language plpgsql
security invoker
set search_path = ''
as $function$
begin
  if p_user_id is null or length(p_user_id) < 3
    or p_feature is null or p_feature !~ '^[a-z0-9_:-]{2,80}$'
    or p_limit < 1 or p_limit > 100000
    or p_window_start is null then
    raise exception 'INVALID_USAGE_LIMIT_INPUT';
  end if;

  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended(p_user_id || ':' || p_feature || ':' || p_window_start::text, 0)
  );

  if (
    select count(*)
    from public.usage_events
    where user_id = p_user_id
      and feature = p_feature
      and created_at >= p_window_start
  ) >= p_limit then
    return false;
  end if;

  insert into public.usage_events (user_id, feature)
  values (p_user_id, p_feature);
  return true;
end;
$function$;

revoke all on function public.consume_usage_event(text, text, integer, timestamptz)
  from public, anon, authenticated;
grant execute on function public.consume_usage_event(text, text, integer, timestamptz)
  to service_role;

-- These functions already qualify application tables. An empty search path
-- prevents object shadowing if their definer privileges are ever expanded.
do $block$
begin
  if pg_catalog.to_regprocedure('public.record_ai_attempt_result(uuid,uuid,boolean,text)') is not null then
    execute $sql$alter function public.record_ai_attempt_result(uuid, uuid, boolean, text) set search_path = ''$sql$;
  end if;
  if pg_catalog.to_regprocedure('public.get_ai_admin_metrics(timestamp with time zone)') is not null then
    execute $sql$alter function public.get_ai_admin_metrics(timestamptz) set search_path = ''$sql$;
  end if;
end
$block$;

notify pgrst, 'reload schema';
