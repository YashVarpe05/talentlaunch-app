-- Append-only Career Memory and user-scoped relational knowledge graph.
-- Source modules remain authoritative; this layer stores evidence-backed projections.

create table if not exists public.career_memory_settings (
  user_id text primary key references public.app_users(id) on delete cascade,
  memory_enabled boolean not null default true,
  ai_context_enabled boolean not null default true,
  include_applications boolean not null default true,
  include_interviews boolean not null default true,
  include_learning boolean not null default true,
  updated_at timestamptz not null default now()
);

create table if not exists public.career_memory_snapshots (
  id uuid primary key default gen_random_uuid(),
  user_id text not null references public.app_users(id) on delete cascade,
  profile_version_id uuid references public.unified_career_profile_versions(id) on delete set null,
  version_number integer not null check (version_number > 0),
  schema_version text not null,
  engine_version text not null,
  source_fingerprint text not null check (source_fingerprint ~ '^[0-9a-f]{64}$'),
  memory_json jsonb not null check (jsonb_typeof(memory_json) = 'object'),
  graph_health integer not null check (graph_health between 0 and 100),
  career_growth integer not null check (career_growth between 0 and 100),
  generated_at timestamptz not null,
  created_at timestamptz not null default now(),
  unique (user_id, version_number),
  unique (user_id, source_fingerprint)
);

create table if not exists public.career_graph_nodes (
  id uuid primary key default gen_random_uuid(),
  snapshot_id uuid not null references public.career_memory_snapshots(id) on delete cascade,
  user_id text not null references public.app_users(id) on delete cascade,
  node_key text not null check (char_length(node_key) between 3 and 200),
  node_type text not null check (node_type in ('user','skill','technology','project','company','application','repository','portfolio_project','experience','interview','certification','goal','role','achievement')),
  entity_key text not null check (char_length(entity_key) between 1 and 300),
  label text not null check (char_length(label) between 1 and 300),
  confidence integer not null check (confidence between 0 and 100),
  verification_status text not null check (verification_status in ('verified','partially_verified','unverified','conflict','not_applicable')),
  metadata jsonb not null default '{}'::jsonb check (jsonb_typeof(metadata) = 'object'),
  evidence jsonb not null default '[]'::jsonb check (jsonb_typeof(evidence) = 'array'),
  unique (snapshot_id, node_key)
);

create table if not exists public.career_graph_edges (
  id uuid primary key default gen_random_uuid(),
  snapshot_id uuid not null references public.career_memory_snapshots(id) on delete cascade,
  user_id text not null references public.app_users(id) on delete cascade,
  edge_key text not null check (char_length(edge_key) between 16 and 128),
  edge_type text not null check (edge_type in ('HAS_SKILL','HAS_PROJECT','HAS_EXPERIENCE','HAS_CERTIFICATION','USES_TECHNOLOGY','EVIDENCED_BY','APPLIED_TO','TARGETS_COMPANY','TARGETS_ROLE','REQUIRES_SKILL','INTERVIEW_FOR','SUPPORTS_GOAL','LEARNED')),
  from_node_key text not null,
  to_node_key text not null,
  confidence integer not null check (confidence between 0 and 100),
  evidence jsonb not null default '[]'::jsonb check (jsonb_typeof(evidence) = 'array'),
  check (from_node_key <> to_node_key),
  unique (snapshot_id, edge_key),
  foreign key (snapshot_id, from_node_key) references public.career_graph_nodes(snapshot_id, node_key) on delete cascade,
  foreign key (snapshot_id, to_node_key) references public.career_graph_nodes(snapshot_id, node_key) on delete cascade
);

create table if not exists public.career_memory_timeline (
  id uuid primary key default gen_random_uuid(),
  snapshot_id uuid not null references public.career_memory_snapshots(id) on delete cascade,
  user_id text not null references public.app_users(id) on delete cascade,
  event_key text not null,
  event_type text not null,
  title text not null,
  summary text,
  occurred_at timestamptz not null,
  source text not null,
  source_id text,
  confidence integer not null check (confidence between 0 and 100),
  unique (snapshot_id, event_key)
);

create table if not exists public.career_goal_versions (
  id uuid primary key default gen_random_uuid(),
  goal_id uuid not null,
  user_id text not null references public.app_users(id) on delete cascade,
  version_number integer not null check (version_number > 0),
  goal_json jsonb not null check (jsonb_typeof(goal_json) = 'object'),
  is_current boolean not null default true,
  created_at timestamptz not null default now(),
  unique (goal_id, version_number)
);

create table if not exists public.career_learning_versions (
  id uuid primary key default gen_random_uuid(),
  learning_id uuid not null,
  user_id text not null references public.app_users(id) on delete cascade,
  version_number integer not null check (version_number > 0),
  learning_json jsonb not null check (jsonb_typeof(learning_json) = 'object'),
  is_current boolean not null default true,
  created_at timestamptz not null default now(),
  unique (learning_id, version_number)
);

create table if not exists public.career_recommendation_memory (
  id uuid primary key default gen_random_uuid(),
  user_id text not null references public.app_users(id) on delete cascade,
  source_type text not null check (char_length(source_type) between 2 and 80),
  source_key text not null check (char_length(source_key) between 2 and 200),
  status text not null default 'pending' check (status in ('pending','accepted','rejected','ignored','completed')),
  effectiveness integer check (effectiveness is null or effectiveness between 0 and 100),
  last_decision_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, source_type, source_key)
);

create table if not exists public.career_recommendation_events (
  id uuid primary key default gen_random_uuid(),
  user_id text not null references public.app_users(id) on delete cascade,
  recommendation_id uuid not null references public.career_recommendation_memory(id) on delete cascade,
  previous_status text,
  new_status text not null,
  effectiveness integer check (effectiveness is null or effectiveness between 0 and 100),
  reason text check (reason is null or char_length(reason) <= 500),
  created_at timestamptz not null default now()
);

create table if not exists public.career_ai_contexts (
  id uuid primary key default gen_random_uuid(),
  user_id text not null references public.app_users(id) on delete cascade,
  snapshot_id uuid not null references public.career_memory_snapshots(id) on delete cascade,
  context_fingerprint text not null check (context_fingerprint ~ '^[0-9a-f]{64}$'),
  encrypted_context text not null,
  token_estimate integer not null check (token_estimate between 0 and 100000),
  created_at timestamptz not null default now(),
  unique (user_id, context_fingerprint),
  unique (snapshot_id)
);

create table if not exists public.career_memory_audit_log (
  id uuid primary key default gen_random_uuid(),
  user_id text not null references public.app_users(id) on delete cascade,
  snapshot_id uuid references public.career_memory_snapshots(id) on delete set null,
  actor_user_id text,
  action text not null check (action in ('memory.generated','memory.exported','memory.deleted','settings.updated','goal.versioned','learning.versioned','recommendation.reviewed')),
  details jsonb not null default '{}'::jsonb check (jsonb_typeof(details) = 'object'),
  created_at timestamptz not null default now()
);

create index if not exists career_memory_snapshots_user_created_idx on public.career_memory_snapshots (user_id, created_at desc);
create index if not exists career_graph_nodes_user_type_idx on public.career_graph_nodes (user_id, node_type, confidence desc);
create index if not exists career_graph_nodes_snapshot_idx on public.career_graph_nodes (snapshot_id, node_type);
create index if not exists career_graph_edges_user_type_idx on public.career_graph_edges (user_id, edge_type);
create index if not exists career_graph_edges_from_idx on public.career_graph_edges (snapshot_id, from_node_key);
create index if not exists career_graph_edges_to_idx on public.career_graph_edges (snapshot_id, to_node_key);
create index if not exists career_memory_timeline_user_idx on public.career_memory_timeline (user_id, occurred_at desc);
create unique index if not exists career_goal_versions_current_idx on public.career_goal_versions (user_id, goal_id) where is_current;
create index if not exists career_goal_versions_user_idx on public.career_goal_versions (user_id, created_at desc);
create unique index if not exists career_learning_versions_current_idx on public.career_learning_versions (user_id, learning_id) where is_current;
create index if not exists career_learning_versions_user_idx on public.career_learning_versions (user_id, created_at desc);
create index if not exists career_recommendation_user_status_idx on public.career_recommendation_memory (user_id, status, updated_at desc);
create index if not exists career_memory_audit_user_idx on public.career_memory_audit_log (user_id, created_at desc);

alter table public.career_memory_settings enable row level security;
alter table public.career_memory_snapshots enable row level security;
alter table public.career_graph_nodes enable row level security;
alter table public.career_graph_edges enable row level security;
alter table public.career_memory_timeline enable row level security;
alter table public.career_goal_versions enable row level security;
alter table public.career_learning_versions enable row level security;
alter table public.career_recommendation_memory enable row level security;
alter table public.career_recommendation_events enable row level security;
alter table public.career_ai_contexts enable row level security;
alter table public.career_memory_audit_log enable row level security;

revoke all on table public.career_memory_settings, public.career_memory_snapshots, public.career_graph_nodes, public.career_graph_edges, public.career_memory_timeline, public.career_goal_versions, public.career_learning_versions, public.career_recommendation_memory, public.career_recommendation_events, public.career_ai_contexts, public.career_memory_audit_log from public, anon, authenticated;
grant select, insert, update, delete on table public.career_memory_settings, public.career_memory_snapshots, public.career_graph_nodes, public.career_graph_edges, public.career_memory_timeline, public.career_goal_versions, public.career_learning_versions, public.career_recommendation_memory, public.career_recommendation_events, public.career_ai_contexts to service_role;
grant select, insert on table public.career_memory_audit_log to service_role;

create or replace function public.prevent_career_memory_update()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $function$
begin
  raise exception 'CAREER_MEMORY_IS_APPEND_ONLY';
end;
$function$;

drop trigger if exists career_memory_snapshots_immutable on public.career_memory_snapshots;
create trigger career_memory_snapshots_immutable before update on public.career_memory_snapshots for each row execute function public.prevent_career_memory_update();
drop trigger if exists career_graph_nodes_immutable on public.career_graph_nodes;
create trigger career_graph_nodes_immutable before update on public.career_graph_nodes for each row execute function public.prevent_career_memory_update();
drop trigger if exists career_graph_edges_immutable on public.career_graph_edges;
create trigger career_graph_edges_immutable before update on public.career_graph_edges for each row execute function public.prevent_career_memory_update();
drop trigger if exists career_memory_timeline_immutable on public.career_memory_timeline;
create trigger career_memory_timeline_immutable before update on public.career_memory_timeline for each row execute function public.prevent_career_memory_update();
drop trigger if exists career_ai_contexts_immutable on public.career_ai_contexts;
create trigger career_ai_contexts_immutable before update on public.career_ai_contexts for each row execute function public.prevent_career_memory_update();
drop trigger if exists career_recommendation_events_immutable on public.career_recommendation_events;
create trigger career_recommendation_events_immutable before update on public.career_recommendation_events for each row execute function public.prevent_career_memory_update();

revoke all on function public.prevent_career_memory_update() from public, anon, authenticated;
grant execute on function public.prevent_career_memory_update() to service_role;

create or replace function public.save_career_memory(
  p_user_id text,
  p_profile_version_id uuid,
  p_schema_version text,
  p_engine_version text,
  p_source_fingerprint text,
  p_memory_json jsonb,
  p_nodes jsonb,
  p_edges jsonb,
  p_timeline jsonb,
  p_encrypted_context text,
  p_context_fingerprint text,
  p_context_token_estimate integer,
  p_graph_health integer,
  p_career_growth integer,
  p_generated_at timestamptz
)
returns table (snapshot_id uuid, version_number integer, was_created boolean)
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
    or p_source_fingerprint !~ '^[0-9a-f]{64}$'
    or jsonb_typeof(p_memory_json) <> 'object'
    or jsonb_typeof(p_nodes) <> 'array'
    or jsonb_typeof(p_edges) <> 'array'
    or jsonb_typeof(p_timeline) <> 'array'
    or jsonb_array_length(p_nodes) > 2000
    or jsonb_array_length(p_edges) > 5000
    or jsonb_array_length(p_timeline) > 500
    or p_encrypted_context is null
    or p_context_fingerprint !~ '^[0-9a-f]{64}$'
    or p_context_token_estimate not between 0 and 100000
    or p_graph_health not between 0 and 100
    or p_career_growth not between 0 and 100 then
    raise exception 'INVALID_CAREER_MEMORY_INPUT';
  end if;
  if p_profile_version_id is not null and not exists (
    select 1 from public.unified_career_profile_versions as profile
    where profile.id = p_profile_version_id and profile.user_id = p_user_id
  ) then raise exception 'CAREER_MEMORY_PROFILE_OWNER_MISMATCH'; end if;

  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_user_id || ':career-memory', 0));
  select item.id, item.version_number into existing_id, existing_version
  from public.career_memory_snapshots as item
  where item.user_id = p_user_id and item.source_fingerprint = p_source_fingerprint;
  if existing_id is not null then
    return query select existing_id, existing_version, false;
    return;
  end if;

  select coalesce(max(item.version_number), 0) + 1 into next_version
  from public.career_memory_snapshots as item where item.user_id = p_user_id;
  insert into public.career_memory_snapshots (
    user_id, profile_version_id, version_number, schema_version, engine_version,
    source_fingerprint, memory_json, graph_health, career_growth, generated_at
  ) values (
    p_user_id, p_profile_version_id, next_version, p_schema_version, p_engine_version,
    p_source_fingerprint, p_memory_json, p_graph_health, p_career_growth, p_generated_at
  ) returning id into existing_id;

  insert into public.career_graph_nodes (snapshot_id, user_id, node_key, node_type, entity_key, label, confidence, verification_status, metadata, evidence)
  select existing_id, p_user_id, node->>'id', node->>'type', node->>'key', node->>'label', (node->>'confidence')::integer,
    node->>'verificationStatus', coalesce(node->'metadata', '{}'::jsonb), coalesce(node->'evidence', '[]'::jsonb)
  from pg_catalog.jsonb_array_elements(p_nodes) as value(node);

  insert into public.career_graph_edges (snapshot_id, user_id, edge_key, edge_type, from_node_key, to_node_key, confidence, evidence)
  select existing_id, p_user_id, edge->>'id', edge->>'type', edge->>'from', edge->>'to', (edge->>'confidence')::integer,
    coalesce(edge->'evidence', '[]'::jsonb)
  from pg_catalog.jsonb_array_elements(p_edges) as value(edge);

  insert into public.career_memory_timeline (snapshot_id, user_id, event_key, event_type, title, summary, occurred_at, source, source_id, confidence)
  select existing_id, p_user_id, event->>'id', event->>'type', event->>'title', event->>'summary', (event->>'occurredAt')::timestamptz,
    event->>'source', event->>'sourceId', (event->>'confidence')::integer
  from pg_catalog.jsonb_array_elements(p_timeline) as value(event);

  insert into public.career_memory_audit_log (user_id, snapshot_id, actor_user_id, action, details)
  values (p_user_id, existing_id, p_user_id, 'memory.generated', pg_catalog.jsonb_build_object('version', next_version, 'sourceFingerprint', p_source_fingerprint));
  insert into public.career_ai_contexts (user_id, snapshot_id, context_fingerprint, encrypted_context, token_estimate)
  values (p_user_id, existing_id, p_context_fingerprint, p_encrypted_context, p_context_token_estimate);
  return query select existing_id, next_version, true;
end;
$function$;

revoke all on function public.save_career_memory(text, uuid, text, text, text, jsonb, jsonb, jsonb, jsonb, text, text, integer, integer, integer, timestamptz) from public, anon, authenticated;
grant execute on function public.save_career_memory(text, uuid, text, text, text, jsonb, jsonb, jsonb, jsonb, text, text, integer, integer, integer, timestamptz) to service_role;

create or replace function public.save_career_goal_version(p_user_id text, p_goal_id uuid, p_goal_json jsonb)
returns table (goal_id uuid, version_number integer)
language plpgsql
security invoker
set search_path = ''
as $function$
declare
  resolved_goal_id uuid := coalesce(p_goal_id, pg_catalog.gen_random_uuid());
  next_version integer;
begin
  if p_user_id is null or jsonb_typeof(p_goal_json) <> 'object' then raise exception 'INVALID_CAREER_GOAL_INPUT'; end if;
  if exists (select 1 from public.career_goal_versions as item where item.goal_id = resolved_goal_id and item.user_id <> p_user_id) then raise exception 'CAREER_GOAL_OWNER_MISMATCH'; end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_user_id || ':career-goal:' || resolved_goal_id::text, 0));
  update public.career_goal_versions as current_goal set is_current = false where current_goal.user_id = p_user_id and current_goal.goal_id = resolved_goal_id and current_goal.is_current;
  select coalesce(max(item.version_number), 0) + 1 into next_version from public.career_goal_versions as item where item.user_id = p_user_id and item.goal_id = resolved_goal_id;
  insert into public.career_goal_versions (goal_id, user_id, version_number, goal_json) values (resolved_goal_id, p_user_id, next_version, p_goal_json);
  insert into public.career_memory_audit_log (user_id, actor_user_id, action, details) values (p_user_id, p_user_id, 'goal.versioned', pg_catalog.jsonb_build_object('goalId', resolved_goal_id, 'version', next_version));
  return query select resolved_goal_id, next_version;
end;
$function$;

revoke all on function public.save_career_goal_version(text, uuid, jsonb) from public, anon, authenticated;
grant execute on function public.save_career_goal_version(text, uuid, jsonb) to service_role;

create or replace function public.save_career_learning_version(p_user_id text, p_learning_id uuid, p_learning_json jsonb)
returns table (learning_id uuid, version_number integer)
language plpgsql
security invoker
set search_path = ''
as $function$
declare
  resolved_learning_id uuid := coalesce(p_learning_id, pg_catalog.gen_random_uuid());
  next_version integer;
begin
  if p_user_id is null or jsonb_typeof(p_learning_json) <> 'object' then raise exception 'INVALID_CAREER_LEARNING_INPUT'; end if;
  if exists (select 1 from public.career_learning_versions as item where item.learning_id = resolved_learning_id and item.user_id <> p_user_id) then raise exception 'CAREER_LEARNING_OWNER_MISMATCH'; end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_user_id || ':career-learning:' || resolved_learning_id::text, 0));
  update public.career_learning_versions as current_learning set is_current = false where current_learning.user_id = p_user_id and current_learning.learning_id = resolved_learning_id and current_learning.is_current;
  select coalesce(max(item.version_number), 0) + 1 into next_version from public.career_learning_versions as item where item.user_id = p_user_id and item.learning_id = resolved_learning_id;
  insert into public.career_learning_versions (learning_id, user_id, version_number, learning_json) values (resolved_learning_id, p_user_id, next_version, p_learning_json);
  insert into public.career_memory_audit_log (user_id, actor_user_id, action, details) values (p_user_id, p_user_id, 'learning.versioned', pg_catalog.jsonb_build_object('learningId', resolved_learning_id, 'version', next_version));
  return query select resolved_learning_id, next_version;
end;
$function$;

revoke all on function public.save_career_learning_version(text, uuid, jsonb) from public, anon, authenticated;
grant execute on function public.save_career_learning_version(text, uuid, jsonb) to service_role;

create or replace function public.review_career_recommendation(
  p_user_id text,
  p_source_type text,
  p_source_key text,
  p_status text,
  p_effectiveness integer default null,
  p_reason text default null
)
returns uuid
language plpgsql
security invoker
set search_path = ''
as $function$
declare
  recommendation_id uuid;
  previous_status text;
begin
  if p_user_id is null or char_length(p_user_id) < 3
    or p_source_type !~ '^[a-z0-9_:-]{2,80}$'
    or char_length(p_source_key) not between 2 and 200
    or p_status not in ('pending','accepted','rejected','ignored','completed')
    or (p_effectiveness is not null and p_effectiveness not between 0 and 100)
    or (p_reason is not null and char_length(p_reason) > 500) then
    raise exception 'INVALID_CAREER_RECOMMENDATION_INPUT';
  end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_user_id || ':recommendation:' || p_source_type || ':' || p_source_key, 0));
  select item.id, item.status into recommendation_id, previous_status
  from public.career_recommendation_memory as item
  where item.user_id = p_user_id and item.source_type = p_source_type and item.source_key = p_source_key
  for update;
  if recommendation_id is null then
    insert into public.career_recommendation_memory (user_id, source_type, source_key, status, effectiveness, last_decision_at)
    values (p_user_id, p_source_type, p_source_key, p_status, p_effectiveness, pg_catalog.now())
    returning id into recommendation_id;
  else
    update public.career_recommendation_memory
    set status = p_status, effectiveness = coalesce(p_effectiveness, effectiveness), last_decision_at = pg_catalog.now(), updated_at = pg_catalog.now()
    where id = recommendation_id;
  end if;
  insert into public.career_recommendation_events (user_id, recommendation_id, previous_status, new_status, effectiveness, reason)
  values (p_user_id, recommendation_id, previous_status, p_status, p_effectiveness, p_reason);
  insert into public.career_memory_audit_log (user_id, actor_user_id, action, details)
  values (p_user_id, p_user_id, 'recommendation.reviewed', pg_catalog.jsonb_build_object('sourceType', p_source_type, 'sourceKey', p_source_key, 'status', p_status));
  return recommendation_id;
end;
$function$;

revoke all on function public.review_career_recommendation(text, text, text, text, integer, text) from public, anon, authenticated;
grant execute on function public.review_career_recommendation(text, text, text, text, integer, text) to service_role;

create or replace function public.delete_career_memory(p_user_id text)
returns integer
language plpgsql
security invoker
set search_path = ''
as $function$
declare
  deleted_snapshots integer;
begin
  delete from public.career_memory_snapshots where user_id = p_user_id;
  get diagnostics deleted_snapshots = row_count;
  delete from public.career_goal_versions where user_id = p_user_id;
  delete from public.career_learning_versions where user_id = p_user_id;
  delete from public.career_recommendation_memory where user_id = p_user_id;
  delete from public.career_memory_settings where user_id = p_user_id;
  delete from public.career_memory_audit_log where user_id = p_user_id;
  return deleted_snapshots;
end;
$function$;

revoke all on function public.delete_career_memory(text) from public, anon, authenticated;
grant execute on function public.delete_career_memory(text) to service_role;

notify pgrst, 'reload schema';
