-- TalentLaunch recruiter workspace. Candidate data remains authoritative in candidate-owned tables.
-- Recruiter access is granted only through explicit, revocable consent records.

create table if not exists public.recruiter_organizations (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 2 and 160),
  slug text not null unique check (slug ~ '^[a-z0-9][a-z0-9-]{1,62}$'),
  created_by text references public.app_users(id) on delete set null,
  settings jsonb not null default '{}'::jsonb check (jsonb_typeof(settings) = 'object' and octet_length(settings::text) <= 32768),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.recruiter_workspaces (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.recruiter_organizations(id) on delete cascade,
  name text not null check (char_length(name) between 2 and 160),
  status text not null default 'active' check (status in ('active','suspended','archived')),
  created_by text references public.app_users(id) on delete set null,
  settings jsonb not null default '{}'::jsonb check (jsonb_typeof(settings) = 'object' and octet_length(settings::text) <= 32768),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (organization_id, name)
);

create table if not exists public.recruiter_departments (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.recruiter_workspaces(id) on delete cascade,
  name text not null check (char_length(name) between 2 and 100),
  created_at timestamptz not null default now(),
  unique (workspace_id, name)
);

create table if not exists public.recruiter_members (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.recruiter_workspaces(id) on delete cascade,
  user_id text not null references public.app_users(id) on delete cascade,
  role text not null check (role in ('owner','workspace_admin','recruiter','hiring_manager','interviewer','viewer')),
  status text not null default 'active' check (status in ('active','invited','suspended','removed')),
  invited_by text references public.app_users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (workspace_id, user_id)
);

create table if not exists public.recruiter_jobs (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.recruiter_workspaces(id) on delete cascade,
  department_id uuid references public.recruiter_departments(id) on delete set null,
  created_by text references public.app_users(id) on delete set null,
  hiring_manager_member_id uuid references public.recruiter_members(id) on delete set null,
  title text not null check (char_length(title) between 2 and 160),
  employment_type text,
  location text,
  salary_min bigint check (salary_min is null or salary_min >= 0),
  salary_max bigint check (salary_max is null or salary_max >= 0),
  salary_currency text check (salary_currency is null or salary_currency ~ '^[A-Z]{3}$'),
  experience_min integer check (experience_min is null or experience_min between 0 and 50),
  experience_max integer check (experience_max is null or experience_max between 0 and 50),
  skills jsonb not null default '[]'::jsonb check (jsonb_typeof(skills) = 'array' and jsonb_array_length(skills) <= 100),
  responsibilities jsonb not null default '[]'::jsonb check (jsonb_typeof(responsibilities) = 'array' and jsonb_array_length(responsibilities) <= 100),
  benefits jsonb not null default '[]'::jsonb check (jsonb_typeof(benefits) = 'array' and jsonb_array_length(benefits) <= 100),
  interview_process jsonb not null default '[]'::jsonb check (jsonb_typeof(interview_process) = 'array' and jsonb_array_length(interview_process) <= 30),
  description text not null check (char_length(description) between 40 and 50000),
  generated_requirements jsonb not null default '{}'::jsonb check (jsonb_typeof(generated_requirements) = 'object' and octet_length(generated_requirements::text) <= 65536),
  status text not null default 'draft' check (status in ('draft','open','paused','closed','archived')),
  opened_at timestamptz,
  closed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (salary_min is null or salary_max is null or salary_max >= salary_min),
  check (experience_min is null or experience_max is null or experience_max >= experience_min)
);

create table if not exists public.recruiter_share_requests (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.recruiter_workspaces(id) on delete cascade,
  job_id uuid not null references public.recruiter_jobs(id) on delete cascade,
  candidate_user_id text not null references public.app_users(id) on delete cascade,
  requested_by text references public.app_users(id) on delete set null,
  requested_scopes jsonb not null check (jsonb_typeof(requested_scopes) = 'object'),
  message text check (message is null or char_length(message) <= 1000),
  status text not null default 'pending' check (status in ('pending','accepted','declined','cancelled','expired')),
  decided_at timestamptz,
  expires_at timestamptz not null default (now() + interval '30 days'),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create unique index if not exists recruiter_share_requests_pending_idx on public.recruiter_share_requests (job_id, candidate_user_id) where status = 'pending';

create table if not exists public.candidate_sharing_grants (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.recruiter_workspaces(id) on delete cascade,
  candidate_user_id text not null references public.app_users(id) on delete cascade,
  request_id uuid references public.recruiter_share_requests(id) on delete set null,
  scopes jsonb not null check (jsonb_typeof(scopes) = 'object'),
  status text not null default 'active' check (status in ('active','revoked','expired')),
  consent_version text not null default '1.0',
  granted_at timestamptz not null default now(),
  revoked_at timestamptz,
  expires_at timestamptz,
  updated_at timestamptz not null default now(),
  unique (workspace_id, candidate_user_id)
);

create table if not exists public.recruiter_candidates (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.recruiter_workspaces(id) on delete cascade,
  job_id uuid not null references public.recruiter_jobs(id) on delete cascade,
  candidate_user_id text not null references public.app_users(id) on delete cascade,
  grant_id uuid not null references public.candidate_sharing_grants(id) on delete cascade,
  stage text not null default 'reviewing' check (stage in ('consent_requested','reviewing','shortlisted','interview','offer','hired','rejected','withdrawn')),
  source text not null default 'talentlaunch_consent' check (char_length(source) between 2 and 80),
  tags jsonb not null default '[]'::jsonb check (jsonb_typeof(tags) = 'array' and jsonb_array_length(tags) <= 50),
  match_snapshot jsonb,
  match_score integer check (match_score is null or match_score between 0 and 100),
  match_confidence integer check (match_confidence is null or match_confidence between 0 and 100),
  matched_at timestamptz,
  added_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (job_id, candidate_user_id)
);

create table if not exists public.recruiter_comments (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.recruiter_workspaces(id) on delete cascade,
  candidate_id uuid not null references public.recruiter_candidates(id) on delete cascade,
  author_user_id text references public.app_users(id) on delete set null,
  body text not null check (char_length(body) between 1 and 4000),
  mentions jsonb not null default '[]'::jsonb check (jsonb_typeof(mentions) = 'array' and jsonb_array_length(mentions) <= 20),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);

create table if not exists public.recruiter_interview_reviews (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.recruiter_workspaces(id) on delete cascade,
  candidate_id uuid not null references public.recruiter_candidates(id) on delete cascade,
  interviewer_user_id text references public.app_users(id) on delete set null,
  stage text not null check (char_length(stage) between 2 and 100),
  review_type text not null check (review_type in ('technical','behavioral','managerial','hr','portfolio','general')),
  score integer not null check (score between 0 and 100),
  scorecard jsonb not null default '{}'::jsonb check (jsonb_typeof(scorecard) = 'object' and octet_length(scorecard::text) <= 32768),
  feedback text not null check (char_length(feedback) between 2 and 8000),
  recommendation text not null check (recommendation in ('strong_yes','yes','mixed','no','strong_no','no_decision')),
  created_at timestamptz not null default now()
);

create table if not exists public.recruiter_decision_logs (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.recruiter_workspaces(id) on delete cascade,
  candidate_id uuid references public.recruiter_candidates(id) on delete cascade,
  actor_user_id text references public.app_users(id) on delete set null,
  action text not null check (char_length(action) between 2 and 100),
  previous_value jsonb,
  new_value jsonb,
  reason text check (reason is null or char_length(reason) <= 2000),
  created_at timestamptz not null default now()
);

create table if not exists public.recruiter_access_audit (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.recruiter_workspaces(id) on delete cascade,
  candidate_user_id text references public.app_users(id) on delete set null,
  actor_user_id text references public.app_users(id) on delete set null,
  action text not null check (char_length(action) between 2 and 100),
  resource_type text not null check (char_length(resource_type) between 2 and 80),
  resource_id text,
  scopes jsonb not null default '{}'::jsonb,
  metadata jsonb not null default '{}'::jsonb check (jsonb_typeof(metadata) = 'object' and octet_length(metadata::text) <= 32768),
  created_at timestamptz not null default now()
);

create index if not exists recruiter_members_user_idx on public.recruiter_members (user_id, status, workspace_id);
create index if not exists recruiter_jobs_workspace_status_idx on public.recruiter_jobs (workspace_id, status, updated_at desc);
create index if not exists recruiter_share_candidate_idx on public.recruiter_share_requests (candidate_user_id, status, created_at desc);
create index if not exists recruiter_grants_candidate_idx on public.candidate_sharing_grants (candidate_user_id, status, updated_at desc);
create index if not exists recruiter_candidates_pipeline_idx on public.recruiter_candidates (workspace_id, job_id, stage, updated_at desc);
create index if not exists recruiter_candidates_match_idx on public.recruiter_candidates (job_id, match_score desc nulls last) where match_snapshot is not null;
create index if not exists recruiter_comments_candidate_idx on public.recruiter_comments (candidate_id, created_at desc) where deleted_at is null;
create index if not exists recruiter_reviews_candidate_idx on public.recruiter_interview_reviews (candidate_id, created_at desc);
create index if not exists recruiter_decisions_candidate_idx on public.recruiter_decision_logs (candidate_id, created_at desc);
create index if not exists recruiter_access_candidate_idx on public.recruiter_access_audit (candidate_user_id, created_at desc);

alter table public.recruiter_organizations enable row level security;
alter table public.recruiter_workspaces enable row level security;
alter table public.recruiter_departments enable row level security;
alter table public.recruiter_members enable row level security;
alter table public.recruiter_jobs enable row level security;
alter table public.recruiter_share_requests enable row level security;
alter table public.candidate_sharing_grants enable row level security;
alter table public.recruiter_candidates enable row level security;
alter table public.recruiter_comments enable row level security;
alter table public.recruiter_interview_reviews enable row level security;
alter table public.recruiter_decision_logs enable row level security;
alter table public.recruiter_access_audit enable row level security;

revoke all on table public.recruiter_organizations, public.recruiter_workspaces, public.recruiter_departments, public.recruiter_members, public.recruiter_jobs, public.recruiter_share_requests, public.candidate_sharing_grants, public.recruiter_candidates, public.recruiter_comments, public.recruiter_interview_reviews, public.recruiter_decision_logs, public.recruiter_access_audit from public, anon, authenticated;
grant select, insert, update, delete on table public.recruiter_organizations, public.recruiter_workspaces, public.recruiter_departments, public.recruiter_members, public.recruiter_jobs, public.recruiter_share_requests, public.candidate_sharing_grants, public.recruiter_candidates, public.recruiter_comments, public.recruiter_interview_reviews to service_role;
grant select, insert on table public.recruiter_decision_logs, public.recruiter_access_audit to service_role;

create or replace function public.create_recruiter_workspace(p_user_id text, p_organization_name text, p_slug text, p_workspace_name text)
returns table(organization_id uuid, workspace_id uuid)
language plpgsql security invoker set search_path = ''
as $function$
begin
  if char_length(trim(p_organization_name)) not between 2 and 160 or p_slug !~ '^[a-z0-9][a-z0-9-]{1,62}$' or char_length(trim(p_workspace_name)) not between 2 and 160 then raise exception 'INVALID_RECRUITER_WORKSPACE_INPUT'; end if;
  if not exists (select 1 from public.app_users where id = p_user_id and account_status = 'active') then raise exception 'USER_NOT_FOUND'; end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('recruiter-workspace:' || p_user_id, 0));
  insert into public.recruiter_organizations (name, slug, created_by) values (trim(p_organization_name), p_slug, p_user_id) returning id into organization_id;
  insert into public.recruiter_workspaces (organization_id, name, created_by) values (organization_id, trim(p_workspace_name), p_user_id) returning id into workspace_id;
  insert into public.recruiter_members (workspace_id, user_id, role, status, invited_by) values (workspace_id, p_user_id, 'owner', 'active', p_user_id);
  insert into public.recruiter_decision_logs (workspace_id, actor_user_id, action, new_value) values (workspace_id, p_user_id, 'workspace.created', pg_catalog.jsonb_build_object('organizationId', organization_id, 'workspaceId', workspace_id));
  return next;
end
$function$;

create or replace function public.review_recruiter_share_request(p_candidate_user_id text, p_request_id uuid, p_decision text, p_scopes jsonb)
returns table(grant_id uuid, candidate_id uuid, result text)
language plpgsql security invoker set search_path = ''
as $function$
declare request_row public.recruiter_share_requests%rowtype; scope_key text;
begin
  if p_decision not in ('accepted','declined') or jsonb_typeof(p_scopes) <> 'object' then raise exception 'INVALID_SHARE_DECISION'; end if;
  select * into request_row from public.recruiter_share_requests where id = p_request_id and candidate_user_id = p_candidate_user_id for update;
  if not found then raise exception 'SHARE_REQUEST_NOT_FOUND'; end if;
  if request_row.status <> 'pending' or request_row.expires_at <= now() then raise exception 'SHARE_REQUEST_NOT_PENDING'; end if;
  for scope_key in select pg_catalog.jsonb_object_keys(p_scopes) loop
    if scope_key not in ('resume','github','portfolio','linkedin','interviews','applications') then raise exception 'INVALID_SHARE_SCOPE'; end if;
    if p_scopes->>scope_key = 'true' and request_row.requested_scopes->>scope_key <> 'true' then raise exception 'UNREQUESTED_SHARE_SCOPE'; end if;
  end loop;
  update public.recruiter_share_requests set status = p_decision, decided_at = now(), updated_at = now() where id = p_request_id;
  if p_decision = 'declined' then result := 'declined'; return next; return; end if;
  insert into public.candidate_sharing_grants (workspace_id, candidate_user_id, request_id, scopes, status, granted_at, revoked_at, updated_at)
  values (request_row.workspace_id, p_candidate_user_id, request_row.id, p_scopes, 'active', now(), null, now())
  on conflict (workspace_id, candidate_user_id) do update set request_id = excluded.request_id, scopes = excluded.scopes, status = 'active', granted_at = now(), revoked_at = null, updated_at = now()
  returning id into grant_id;
  insert into public.recruiter_candidates (workspace_id, job_id, candidate_user_id, grant_id, stage)
  values (request_row.workspace_id, request_row.job_id, p_candidate_user_id, grant_id, 'reviewing')
  on conflict (job_id, candidate_user_id) do update set grant_id = excluded.grant_id, stage = case when public.recruiter_candidates.stage = 'withdrawn' then 'reviewing' else public.recruiter_candidates.stage end, updated_at = now()
  returning id into candidate_id;
  insert into public.recruiter_access_audit (workspace_id, candidate_user_id, actor_user_id, action, resource_type, resource_id, scopes)
  values (request_row.workspace_id, p_candidate_user_id, p_candidate_user_id, 'consent.granted', 'candidate_grant', grant_id::text, p_scopes);
  result := 'accepted'; return next;
end
$function$;

create or replace function public.revoke_candidate_sharing(p_candidate_user_id text, p_grant_id uuid)
returns boolean language plpgsql security invoker set search_path = ''
as $function$
declare grant_row public.candidate_sharing_grants%rowtype;
begin
  select * into grant_row from public.candidate_sharing_grants where id = p_grant_id and candidate_user_id = p_candidate_user_id for update;
  if not found then return false; end if;
  if grant_row.status = 'revoked' then return true; end if;
  update public.candidate_sharing_grants set status = 'revoked', revoked_at = now(), updated_at = now() where id = p_grant_id;
  update public.recruiter_candidates set match_snapshot = null, match_score = null, match_confidence = null, matched_at = null, stage = case when stage in ('hired','rejected','withdrawn') then stage else 'withdrawn' end, updated_at = now() where grant_id = p_grant_id;
  insert into public.recruiter_access_audit (workspace_id, candidate_user_id, actor_user_id, action, resource_type, resource_id, scopes)
  values (grant_row.workspace_id, p_candidate_user_id, p_candidate_user_id, 'consent.revoked', 'candidate_grant', p_grant_id::text, grant_row.scopes);
  return true;
end
$function$;

revoke all on function public.create_recruiter_workspace(text, text, text, text), public.review_recruiter_share_request(text, uuid, text, jsonb), public.revoke_candidate_sharing(text, uuid) from public, anon, authenticated;
grant execute on function public.create_recruiter_workspace(text, text, text, text), public.review_recruiter_share_request(text, uuid, text, jsonb), public.revoke_candidate_sharing(text, uuid) to service_role;

create or replace function public.prevent_recruiter_ledger_update()
returns trigger language plpgsql security invoker set search_path = '' as $function$ begin raise exception 'RECRUITER_LEDGER_IMMUTABLE'; end $function$;
drop trigger if exists recruiter_decision_immutable on public.recruiter_decision_logs;
create trigger recruiter_decision_immutable before update on public.recruiter_decision_logs for each row execute function public.prevent_recruiter_ledger_update();
drop trigger if exists recruiter_access_immutable on public.recruiter_access_audit;
create trigger recruiter_access_immutable before update on public.recruiter_access_audit for each row execute function public.prevent_recruiter_ledger_update();
revoke all on function public.prevent_recruiter_ledger_update() from public, anon, authenticated;
grant execute on function public.prevent_recruiter_ledger_update() to service_role;

notify pgrst, 'reload schema';
