-- Resume Foundation: additive lineage, immutable versions, file metadata,
-- upload sessions, timeline, audit, and transactional domain events.
-- The legacy public.resumes and public.base_resumes tables remain readable.

alter table public.resumes add column if not exists kind text;
alter table public.resumes add column if not exists title text;
alter table public.resumes add column if not exists status text not null default 'active';
alter table public.resumes add column if not exists current_version_id uuid;
alter table public.resumes add column if not exists derived_from_resume_id uuid;
alter table public.resumes add column if not exists opportunity_id uuid;
alter table public.resumes add column if not exists created_by_actor_id text;
alter table public.resumes add column if not exists updated_at timestamptz not null default now();
alter table public.resumes add column if not exists archived_at timestamptz;
alter table public.resumes add column if not exists deleted_at timestamptz;

do $block$
begin
  if not exists (select 1 from pg_constraint where conname = 'resumes_foundation_kind_check') then
    alter table public.resumes add constraint resumes_foundation_kind_check
      check (kind is null or kind in ('base', 'tailored'));
  end if;
  if not exists (select 1 from pg_constraint where conname = 'resumes_foundation_status_check') then
    alter table public.resumes add constraint resumes_foundation_status_check
      check (status in ('active', 'archived', 'deleted'));
  end if;
  if not exists (select 1 from pg_constraint where conname = 'resumes_foundation_id_user_unique') then
    alter table public.resumes add constraint resumes_foundation_id_user_unique unique (id, user_id);
  end if;
end
$block$;

create unique index if not exists resumes_one_base_per_user_idx
  on public.resumes (user_id)
  where kind = 'base' and deleted_at is null;
create index if not exists resumes_foundation_user_status_idx
  on public.resumes (user_id, status, updated_at desc)
  where kind is not null;

create table if not exists public.resume_files (
  id uuid primary key,
  user_id text not null references public.app_users(id) on delete cascade,
  purpose text not null default 'source',
  bucket text not null default 'resumes',
  object_path text not null unique,
  original_name text,
  safe_name text not null,
  declared_mime text,
  detected_mime text not null,
  extension text not null,
  byte_size integer,
  sha256 text,
  security_status text not null default 'quarantined',
  scan_engine text,
  scan_version text,
  scan_result jsonb not null default '{}'::jsonb,
  retention_class text not null default 'resume_source',
  created_at timestamptz not null default now(),
  verified_at timestamptz,
  deleted_at timestamptz,
  constraint resume_files_id_user_unique unique (id, user_id),
  constraint resume_files_purpose_check check (purpose in ('source', 'artifact', 'asset', 'report', 'temporary')),
  constraint resume_files_security_check check (security_status in ('quarantined', 'scanning', 'clean', 'rejected', 'deleted')),
  constraint resume_files_size_check check (byte_size is null or byte_size between 1 and 5242880),
  constraint resume_files_sha_check check (sha256 is null or sha256 ~ '^[0-9a-f]{64}$')
);

create index if not exists resume_files_user_security_idx
  on public.resume_files (user_id, security_status, created_at desc);
create index if not exists resume_files_user_hash_idx
  on public.resume_files (user_id, sha256, byte_size)
  where sha256 is not null and deleted_at is null;

create table if not exists public.resume_versions (
  id uuid primary key,
  user_id text not null references public.app_users(id) on delete cascade,
  resume_id uuid not null,
  version_number integer not null,
  status text not null default 'processing',
  document_schema_version text not null,
  document_json jsonb not null,
  document_text text not null,
  document_hash text not null,
  content_hash text not null,
  source_file_id uuid,
  parent_version_id uuid,
  derived_from_version_id uuid,
  restored_from_version_id uuid,
  creation_reason text not null,
  parser_name text,
  parser_version text,
  normalizer_version text not null,
  validation_summary jsonb not null default '{}'::jsonb,
  created_by_actor_id text not null,
  created_at timestamptz not null default now(),
  ready_at timestamptz,
  tombstoned_at timestamptz,
  constraint resume_versions_id_user_unique unique (id, user_id),
  constraint resume_versions_resume_number_unique unique (resume_id, version_number),
  constraint resume_versions_resume_owner_fk foreign key (resume_id, user_id)
    references public.resumes(id, user_id) on delete cascade,
  constraint resume_versions_source_owner_fk foreign key (source_file_id, user_id)
    references public.resume_files(id, user_id) on delete restrict,
  constraint resume_versions_status_check check (status in ('processing', 'needs_review', 'ready', 'failed', 'tombstoned')),
  constraint resume_versions_reason_check check (creation_reason in ('initial_upload', 'resume_update', 'builder_publish', 'tailoring', 'restore', 'migration')),
  constraint resume_versions_number_check check (version_number > 0),
  constraint resume_versions_hash_check check (document_hash ~ '^[0-9a-f]{64}$' and content_hash ~ '^[0-9a-f]{64}$'),
  constraint resume_versions_document_check check (jsonb_typeof(document_json) = 'object' and document_json ? 'schemaVersion')
);

create index if not exists resume_versions_user_history_idx
  on public.resume_versions (user_id, resume_id, version_number desc);
create index if not exists resume_versions_user_content_idx
  on public.resume_versions (user_id, content_hash);

do $block$
begin
  if not exists (select 1 from pg_constraint where conname = 'resumes_foundation_current_version_fk') then
    alter table public.resumes add constraint resumes_foundation_current_version_fk
      foreign key (current_version_id) references public.resume_versions(id) on delete set null not valid;
  end if;
  if not exists (select 1 from pg_constraint where conname = 'resumes_foundation_derived_fk') then
    alter table public.resumes add constraint resumes_foundation_derived_fk
      foreign key (derived_from_resume_id) references public.resumes(id) on delete set null not valid;
  end if;
end
$block$;

create table if not exists public.resume_upload_sessions (
  id uuid primary key,
  user_id text not null references public.app_users(id) on delete cascade,
  resume_id uuid not null,
  file_id uuid not null,
  version_id uuid not null,
  intent text not null,
  expected_name text not null,
  safe_name text not null,
  expected_mime text not null,
  expected_bytes integer not null,
  expected_hash text,
  bucket text not null default 'resumes',
  object_path text not null unique,
  status text not null default 'pending',
  completion_idempotency_key text,
  error_code text,
  error_summary text,
  expires_at timestamptz not null,
  completed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint resume_upload_sessions_owner_fk foreign key (resume_id, user_id)
    references public.resumes(id, user_id) on delete cascade,
  constraint resume_upload_sessions_intent_check check (intent in ('create_base', 'update_base')),
  constraint resume_upload_sessions_status_check check (status in ('pending', 'processing', 'completed', 'rejected', 'expired')),
  constraint resume_upload_sessions_size_check check (expected_bytes between 1 and 5242880),
  constraint resume_upload_sessions_hash_check check (expected_hash is null or expected_hash ~ '^[0-9a-f]{64}$')
);

create unique index if not exists resume_upload_sessions_completion_key_idx
  on public.resume_upload_sessions (user_id, completion_idempotency_key)
  where completion_idempotency_key is not null;
create index if not exists resume_upload_sessions_user_status_idx
  on public.resume_upload_sessions (user_id, status, created_at desc);
create index if not exists resume_upload_sessions_expiry_idx
  on public.resume_upload_sessions (status, expires_at)
  where status = 'pending';

create table if not exists public.career_timeline_events (
  id uuid primary key default gen_random_uuid(),
  user_id text not null references public.app_users(id) on delete cascade,
  event_type text not null,
  occurred_at timestamptz not null default now(),
  effective_at timestamptz,
  source_type text not null,
  source_id uuid,
  title text not null,
  summary text,
  visibility text not null default 'private',
  metadata jsonb not null default '{}'::jsonb,
  correction_of_event_id uuid references public.career_timeline_events(id) on delete set null,
  created_at timestamptz not null default now(),
  deleted_at timestamptz,
  constraint career_timeline_visibility_check check (visibility = 'private')
);

create index if not exists career_timeline_user_idx
  on public.career_timeline_events (user_id, occurred_at desc, id desc)
  where deleted_at is null;

create table if not exists public.domain_event_outbox (
  id uuid primary key default gen_random_uuid(),
  event_type text not null,
  event_version integer not null default 1,
  source text not null default 'talentlaunch.resume',
  occurred_at timestamptz not null default now(),
  aggregate_type text not null,
  aggregate_id uuid not null,
  aggregate_version integer,
  user_id text not null references public.app_users(id) on delete cascade,
  actor jsonb not null default '{}'::jsonb,
  correlation_id text,
  causation_id text,
  trace_id text,
  payload jsonb not null default '{}'::jsonb,
  delivery_status text not null default 'pending',
  attempt_count integer not null default 0,
  available_at timestamptz not null default now(),
  delivered_at timestamptz,
  last_error_code text,
  created_at timestamptz not null default now(),
  constraint domain_event_status_check check (delivery_status in ('pending', 'delivering', 'delivered', 'failed')),
  constraint domain_event_attempt_check check (attempt_count >= 0)
);

create index if not exists domain_event_outbox_delivery_idx
  on public.domain_event_outbox (delivery_status, available_at, created_at)
  where delivery_status in ('pending', 'failed');
create index if not exists domain_event_outbox_aggregate_idx
  on public.domain_event_outbox (aggregate_type, aggregate_id, aggregate_version);

create table if not exists public.api_idempotency_keys (
  id uuid primary key default gen_random_uuid(),
  user_id text not null references public.app_users(id) on delete cascade,
  route_key text not null,
  idempotency_key text not null,
  request_hash text not null,
  response_status integer not null,
  response_reference uuid,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null,
  constraint api_idempotency_scope_unique unique (user_id, route_key, idempotency_key),
  constraint api_idempotency_status_check check (response_status between 100 and 599),
  constraint api_idempotency_hash_check check (request_hash ~ '^[0-9a-f]{64}$')
);

create index if not exists api_idempotency_expiry_idx
  on public.api_idempotency_keys (expires_at);

create table if not exists public.resume_audit_log (
  id uuid primary key default gen_random_uuid(),
  user_id text not null references public.app_users(id) on delete cascade,
  actor_type text not null,
  actor_id text not null,
  action text not null,
  target_type text not null,
  target_id uuid,
  purpose text,
  reason text,
  before_summary jsonb,
  after_summary jsonb,
  request_id text,
  trace_id text,
  result text not null,
  error_code text,
  created_at timestamptz not null default now(),
  constraint resume_audit_actor_check check (actor_type in ('user', 'admin', 'worker', 'system')),
  constraint resume_audit_result_check check (result in ('succeeded', 'failed'))
);

create index if not exists resume_audit_user_idx
  on public.resume_audit_log (user_id, created_at desc);

alter table public.base_resumes add column if not exists resume_id uuid;
alter table public.base_resumes add column if not exists resume_version_id uuid;
alter table public.base_resumes add column if not exists source_file_id uuid;
alter table public.resume_checker_reports add column if not exists resume_version_id uuid;
alter table public.resume_checker_reports add column if not exists document_hash text;
alter table public.resume_checker_reports add column if not exists schema_version text not null default 'legacy-checker-v1';

-- Backfill one canonical Base Resume lineage per user without changing legacy rows.
insert into public.resumes (user_id, kind, title, status, created_by_actor_id, created_at, updated_at)
select distinct on (base.user_id)
  base.user_id,
  'base',
  'Base Resume',
  'active',
  base.user_id,
  base.created_at,
  base.updated_at
from public.base_resumes as base
where not exists (
  select 1 from public.resumes as existing
  where existing.user_id = base.user_id and existing.kind = 'base' and existing.deleted_at is null
)
order by base.user_id, base.version asc
on conflict do nothing;

insert into public.resume_files (
  id, user_id, purpose, bucket, object_path, original_name, safe_name,
  declared_mime, detected_mime, extension, byte_size, security_status,
  scan_engine, scan_version, scan_result, retention_class, created_at, verified_at
)
select
  base.id,
  base.user_id,
  'source',
  'resumes',
  base.file_path,
  base.original_name,
  coalesce(nullif(regexp_replace(base.original_name, '[^A-Za-z0-9._-]+', '_', 'g'), ''), 'resume'),
  base.file_mime,
  coalesce(base.file_mime, 'application/octet-stream'),
  case when lower(coalesce(base.original_name, '')) like '%.docx' then 'docx' else 'pdf' end,
  case when base.file_size between 1 and 5242880 then base.file_size else null end,
  'clean',
  'legacy-migration',
  '1',
  jsonb_build_object('migrated', true, 'malwareScanAvailable', false),
  'resume_source',
  base.created_at,
  base.created_at
from public.base_resumes as base
where base.file_path is not null
on conflict do nothing;

insert into public.resume_versions (
  id, user_id, resume_id, version_number, status, document_schema_version,
  document_json, document_text, document_hash, content_hash, source_file_id,
  creation_reason, parser_name, parser_version, normalizer_version,
  validation_summary, created_by_actor_id, created_at, ready_at
)
select
  base.id,
  base.user_id,
  lineage.id,
  base.version,
  'ready',
  '1.0',
  jsonb_build_object(
    'schemaVersion', '1.0',
    'metadata', jsonb_build_object('source', 'migration', 'legacyBaseResumeId', base.id),
    'basics', coalesce(base.parsed_data #> '{parsed,contact}', '{}'::jsonb),
    'sections', coalesce(base.parsed_data #> '{parsed,sections}', '[]'::jsonb),
    'extensions', jsonb_build_object('talentlaunch:legacyParsedData', base.parsed_data)
  ),
  base.resume_text,
  pg_catalog.encode(pg_catalog.sha256(pg_catalog.convert_to(base.resume_text || base.parsed_data::text, 'UTF8')), 'hex'),
  pg_catalog.encode(pg_catalog.sha256(pg_catalog.convert_to(base.resume_text, 'UTF8')), 'hex'),
  case when base.file_path is null then null else base.id end,
  'migration',
  'talentlaunch-legacy-migration',
  '1',
  '1.0',
  jsonb_build_object('status', 'migrated', 'confidence', 'legacy'),
  base.user_id,
  base.created_at,
  base.uploaded_at
from public.base_resumes as base
join public.resumes as lineage
  on lineage.user_id = base.user_id and lineage.kind = 'base' and lineage.deleted_at is null
on conflict do nothing;

with latest as (
  select distinct on (version.resume_id)
    version.resume_id, version.id, version.ready_at
  from public.resume_versions as version
  where version.status = 'ready'
  order by version.resume_id, version.version_number desc
)
update public.resumes as lineage
set current_version_id = latest.id,
    updated_at = greatest(lineage.updated_at, latest.ready_at)
from latest
where lineage.id = latest.resume_id
  and lineage.kind = 'base'
  and lineage.current_version_id is null;

update public.base_resumes as base
set resume_id = version.resume_id,
    resume_version_id = version.id,
    source_file_id = version.source_file_id
from public.resume_versions as version
where version.id = base.id
  and (base.resume_version_id is null or base.resume_id is null);

update public.resume_checker_reports as report
set resume_version_id = (report.metadata #>> '{baseResume,id}')::uuid,
    document_hash = version.document_hash,
    schema_version = 'checker-v1'
from public.resume_versions as version
where report.resume_version_id is null
  and report.metadata #>> '{baseResume,id}' ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$'
  and version.id = (report.metadata #>> '{baseResume,id}')::uuid;

do $block$
begin
  if not exists (select 1 from pg_constraint where conname = 'base_resumes_foundation_resume_fk') then
    alter table public.base_resumes add constraint base_resumes_foundation_resume_fk
      foreign key (resume_id) references public.resumes(id) on delete set null not valid;
  end if;
  if not exists (select 1 from pg_constraint where conname = 'base_resumes_foundation_version_fk') then
    alter table public.base_resumes add constraint base_resumes_foundation_version_fk
      foreign key (resume_version_id) references public.resume_versions(id) on delete set null not valid;
  end if;
  if not exists (select 1 from pg_constraint where conname = 'base_resumes_foundation_file_fk') then
    alter table public.base_resumes add constraint base_resumes_foundation_file_fk
      foreign key (source_file_id) references public.resume_files(id) on delete set null not valid;
  end if;
  if not exists (select 1 from pg_constraint where conname = 'checker_reports_foundation_version_fk') then
    alter table public.resume_checker_reports add constraint checker_reports_foundation_version_fk
      foreign key (resume_version_id) references public.resume_versions(id) on delete set null not valid;
  end if;
end
$block$;

create or replace function public.enforce_resume_version_immutability()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $function$
begin
  if old.status = 'ready' and (
    new.resume_id is distinct from old.resume_id or
    new.version_number is distinct from old.version_number or
    new.document_schema_version is distinct from old.document_schema_version or
    new.document_json is distinct from old.document_json or
    new.document_text is distinct from old.document_text or
    new.document_hash is distinct from old.document_hash or
    new.content_hash is distinct from old.content_hash or
    new.source_file_id is distinct from old.source_file_id or
    new.parent_version_id is distinct from old.parent_version_id or
    new.derived_from_version_id is distinct from old.derived_from_version_id or
    new.restored_from_version_id is distinct from old.restored_from_version_id or
    new.creation_reason is distinct from old.creation_reason or
    new.parser_name is distinct from old.parser_name or
    new.parser_version is distinct from old.parser_version or
    new.normalizer_version is distinct from old.normalizer_version
  ) then
    raise exception 'READY_RESUME_VERSION_IMMUTABLE' using errcode = '23514';
  end if;
  return new;
end
$function$;

drop trigger if exists resume_versions_immutable_ready on public.resume_versions;
create trigger resume_versions_immutable_ready
before update on public.resume_versions
for each row execute function public.enforce_resume_version_immutability();

create or replace function public.publish_base_resume_version(
  p_user_id text,
  p_actor_id text,
  p_resume_id uuid,
  p_version_id uuid,
  p_file_id uuid,
  p_file_path text,
  p_original_name text,
  p_safe_name text,
  p_declared_mime text,
  p_detected_mime text,
  p_extension text,
  p_file_size integer,
  p_file_sha256 text,
  p_document_schema_version text,
  p_document_json jsonb,
  p_document_text text,
  p_document_hash text,
  p_content_hash text,
  p_creation_reason text,
  p_parser_name text,
  p_parser_version text,
  p_normalizer_version text,
  p_validation_summary jsonb,
  p_legacy_parsed_data jsonb,
  p_legacy_report jsonb,
  p_overall_score numeric,
  p_target_role text,
  p_links jsonb,
  p_github_scan jsonb,
  p_linkedin_scan jsonb,
  p_upload_session_id uuid default null,
  p_request_id text default null
)
returns table (
  resume_id uuid,
  version_id uuid,
  version_number integer,
  file_id uuid,
  uploaded_at timestamptz,
  timeline_event_id uuid,
  document_hash text,
  content_hash text
)
language plpgsql
security invoker
set search_path = ''
as $function$
declare
  current_resume_id uuid;
  parent_id uuid;
  next_version integer;
  occurred timestamptz := now();
  timeline_id uuid := gen_random_uuid();
begin
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_user_id, 0));

  insert into public.resumes (
    id, user_id, kind, title, status, created_by_actor_id, created_at, updated_at
  ) values (
    p_resume_id, p_user_id, 'base', 'Base Resume', 'active', p_actor_id, occurred, occurred
  ) on conflict (id) do nothing;

  select resume.id, resume.current_version_id
    into current_resume_id, parent_id
    from public.resumes as resume
   where resume.user_id = p_user_id
     and resume.kind = 'base'
     and resume.deleted_at is null
   for update;

  if current_resume_id is null or current_resume_id <> p_resume_id then
    raise exception 'BASE_RESUME_LINEAGE_CONFLICT' using errcode = '23505';
  end if;

  select coalesce(max(version.version_number), 0) + 1
    into next_version
    from public.resume_versions as version
   where version.resume_id = p_resume_id;

  if p_file_id is not null then
    insert into public.resume_files (
      id, user_id, purpose, bucket, object_path, original_name, safe_name,
      declared_mime, detected_mime, extension, byte_size, sha256,
      security_status, scan_engine, scan_version, scan_result,
      retention_class, created_at, verified_at
    ) values (
      p_file_id, p_user_id, 'source', 'resumes', p_file_path, p_original_name, p_safe_name,
      p_declared_mime, p_detected_mime, p_extension, p_file_size, p_file_sha256,
      'clean', 'talentlaunch-file-policy', '1.0',
      jsonb_build_object('signatureValid', true, 'activeContentRejected', true, 'malwareScanAvailable', false),
      'resume_source', occurred, occurred
    );
  end if;

  insert into public.resume_versions (
    id, user_id, resume_id, version_number, status, document_schema_version,
    document_json, document_text, document_hash, content_hash, source_file_id,
    parent_version_id, creation_reason, parser_name, parser_version,
    normalizer_version, validation_summary, created_by_actor_id, created_at, ready_at
  ) values (
    p_version_id, p_user_id, p_resume_id, next_version, 'ready', p_document_schema_version,
    p_document_json, p_document_text, p_document_hash, p_content_hash, p_file_id,
    parent_id, p_creation_reason, p_parser_name, p_parser_version,
    p_normalizer_version, p_validation_summary, p_actor_id, occurred, occurred
  );

  update public.resumes
     set current_version_id = p_version_id,
         status = 'active',
         updated_at = occurred,
         archived_at = null,
         deleted_at = null
   where id = p_resume_id and user_id = p_user_id;

  update public.base_resumes
     set is_current = false, updated_at = occurred
   where user_id = p_user_id and is_current = true;

  insert into public.base_resumes (
    id, user_id, version, original_name, file_path, file_mime, file_size,
    resume_text, parsed_data, report, overall_score, target_role, links,
    github_scan, linkedin_scan, is_current, uploaded_at, created_at, updated_at,
    resume_id, resume_version_id, source_file_id
  ) values (
    p_version_id, p_user_id, next_version, p_original_name, p_file_path,
    p_detected_mime, p_file_size, p_document_text, p_legacy_parsed_data,
    coalesce(p_legacy_report, '{}'::jsonb), p_overall_score, p_target_role,
    coalesce(p_links, '{}'::jsonb), p_github_scan, p_linkedin_scan, true,
    occurred, occurred, occurred, p_resume_id, p_version_id, p_file_id
  );

  update public.app_users
     set linkedin_url = nullif(p_links #>> '{linkedin,url}', ''),
         github_url = nullif(p_links #>> '{github,url}', ''),
         github_username = nullif(p_links #>> '{github,username}', ''),
         base_resume_version = next_version,
         resume_status = 'current',
         updated_at = occurred
   where id = p_user_id;

  insert into public.career_timeline_events (
    id, user_id, event_type, occurred_at, source_type, source_id, title, summary, metadata
  ) values (
    timeline_id, p_user_id,
    case when next_version = 1 then 'resume.created' else 'resume.updated' end,
    occurred, 'resume_version', p_version_id,
    case when next_version = 1 then 'Base Resume created' else 'Base Resume updated' end,
    'Version ' || next_version || ' is ready.',
    jsonb_build_object('resumeId', p_resume_id, 'resumeVersionId', p_version_id, 'versionNumber', next_version, 'creationReason', p_creation_reason)
  );

  insert into public.domain_event_outbox (
    event_type, aggregate_type, aggregate_id, aggregate_version, user_id,
    actor, correlation_id, payload
  ) values (
    'resume.version.activated', 'resume', p_resume_id, next_version, p_user_id,
    jsonb_build_object('type', 'user', 'id', p_actor_id), p_request_id,
    jsonb_build_object('resumeId', p_resume_id, 'resumeVersionId', p_version_id, 'versionNumber', next_version, 'contentHash', p_content_hash)
  );

  insert into public.resume_audit_log (
    user_id, actor_type, actor_id, action, target_type, target_id,
    purpose, after_summary, request_id, result
  ) values (
    p_user_id, 'user', p_actor_id, 'resume.version.published', 'resume_version', p_version_id,
    'base_resume_update',
    jsonb_build_object('resumeId', p_resume_id, 'versionNumber', next_version, 'creationReason', p_creation_reason),
    p_request_id, 'succeeded'
  );

  if p_upload_session_id is not null then
    update public.resume_upload_sessions
       set status = 'completed', completed_at = occurred, updated_at = occurred,
           error_code = null, error_summary = null
     where id = p_upload_session_id and user_id = p_user_id;
  end if;

  return query select p_resume_id, p_version_id, next_version, p_file_id,
    occurred, timeline_id, p_document_hash, p_content_hash;
end
$function$;

create or replace function public.restore_resume_version(
  p_user_id text,
  p_actor_id text,
  p_source_version_id uuid,
  p_new_version_id uuid,
  p_request_id text default null,
  p_idempotency_key text default null
)
returns table (
  resume_id uuid,
  version_id uuid,
  version_number integer,
  uploaded_at timestamptz,
  timeline_event_id uuid,
  document_hash text,
  content_hash text
)
language plpgsql
security invoker
set search_path = ''
as $function$
declare
  source_row public.resume_versions%rowtype;
  parent_id uuid;
  next_version integer;
  occurred timestamptz := now();
  timeline_id uuid := gen_random_uuid();
  existing_version_id uuid;
  existing_request_hash text;
  restore_request_hash text := pg_catalog.encode(pg_catalog.sha256(pg_catalog.convert_to(p_source_version_id::text, 'UTF8')), 'hex');
begin
  select * into source_row
  from public.resume_versions
  where id = p_source_version_id and user_id = p_user_id and status = 'ready';
  if not found then
    raise exception 'RESUME_VERSION_NOT_READY' using errcode = 'P0002';
  end if;

  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(source_row.resume_id::text, 0));
  select current_version_id into parent_id
  from public.resumes
  where id = source_row.resume_id and user_id = p_user_id and deleted_at is null
  for update;
  if not found then
    raise exception 'RESUME_NOT_FOUND' using errcode = 'P0002';
  end if;

  if p_idempotency_key is not null then
    select key.response_reference, key.request_hash
      into existing_version_id, existing_request_hash
      from public.api_idempotency_keys as key
     where key.user_id = p_user_id
       and key.route_key = 'resume.restore'
       and key.idempotency_key = p_idempotency_key
       and key.expires_at > now();
    if existing_version_id is not null then
      if existing_request_hash <> restore_request_hash then
        raise exception 'IDEMPOTENCY_KEY_REUSED' using errcode = '23505';
      end if;
      return query
      select version.resume_id, version.id, version.version_number, version.ready_at,
             null::uuid, version.document_hash, version.content_hash
        from public.resume_versions as version
       where version.id = existing_version_id and version.user_id = p_user_id;
      return;
    end if;
  end if;

  select coalesce(max(version_number), 0) + 1 into next_version
  from public.resume_versions where resume_id = source_row.resume_id;

  insert into public.resume_versions (
    id, user_id, resume_id, version_number, status, document_schema_version,
    document_json, document_text, document_hash, content_hash, source_file_id,
    parent_version_id, restored_from_version_id, creation_reason, parser_name,
    parser_version, normalizer_version, validation_summary,
    created_by_actor_id, created_at, ready_at
  ) values (
    p_new_version_id, p_user_id, source_row.resume_id, next_version, 'ready',
    source_row.document_schema_version, source_row.document_json, source_row.document_text,
    source_row.document_hash, source_row.content_hash, source_row.source_file_id,
    parent_id, source_row.id, 'restore', source_row.parser_name, source_row.parser_version,
    source_row.normalizer_version, source_row.validation_summary,
    p_actor_id, occurred, occurred
  );

  update public.resumes set current_version_id = p_new_version_id, updated_at = occurred
  where id = source_row.resume_id and user_id = p_user_id;

  update public.base_resumes set is_current = false, updated_at = occurred
  where user_id = p_user_id and is_current = true;

  insert into public.base_resumes (
    id, user_id, version, original_name, file_path, file_mime, file_size,
    resume_text, parsed_data, report, overall_score, target_role, links,
    github_scan, linkedin_scan, is_current, uploaded_at, created_at, updated_at,
    resume_id, resume_version_id, source_file_id
  )
  select
    p_new_version_id, p_user_id, next_version, legacy.original_name, legacy.file_path,
    legacy.file_mime, legacy.file_size, source_row.document_text, legacy.parsed_data,
    legacy.report, legacy.overall_score, legacy.target_role, legacy.links,
    legacy.github_scan, legacy.linkedin_scan, true, occurred, occurred, occurred,
    source_row.resume_id, p_new_version_id, source_row.source_file_id
  from public.base_resumes as legacy
  where legacy.resume_version_id = p_source_version_id or legacy.id = p_source_version_id
  order by legacy.created_at desc
  limit 1;

  update public.app_users
  set base_resume_version = next_version, resume_status = 'current', updated_at = occurred
  where id = p_user_id;

  insert into public.career_timeline_events (
    id, user_id, event_type, occurred_at, source_type, source_id, title, summary, metadata
  ) values (
    timeline_id, p_user_id, 'resume.version.restored', occurred, 'resume_version', p_new_version_id,
    'Resume version restored', 'Version ' || source_row.version_number || ' was restored as version ' || next_version || '.',
    jsonb_build_object('resumeId', source_row.resume_id, 'resumeVersionId', p_new_version_id, 'restoredFromVersionId', source_row.id, 'versionNumber', next_version)
  );

  insert into public.domain_event_outbox (
    event_type, aggregate_type, aggregate_id, aggregate_version, user_id, actor, correlation_id, payload
  ) values (
    'resume.version.restored', 'resume', source_row.resume_id, next_version, p_user_id,
    jsonb_build_object('type', 'user', 'id', p_actor_id), p_request_id,
    jsonb_build_object('resumeId', source_row.resume_id, 'resumeVersionId', p_new_version_id, 'restoredFromVersionId', source_row.id, 'versionNumber', next_version)
  );

  insert into public.resume_audit_log (
    user_id, actor_type, actor_id, action, target_type, target_id, purpose,
    after_summary, request_id, result
  ) values (
    p_user_id, 'user', p_actor_id, 'resume.version.restored', 'resume_version', p_new_version_id,
    'resume_history_restore',
    jsonb_build_object('restoredFromVersionId', source_row.id, 'versionNumber', next_version),
    p_request_id, 'succeeded'
  );

  if p_idempotency_key is not null then
    insert into public.api_idempotency_keys (
      user_id, route_key, idempotency_key, request_hash,
      response_status, response_reference, expires_at
    ) values (
      p_user_id, 'resume.restore', p_idempotency_key, restore_request_hash,
      201, p_new_version_id, occurred + interval '24 hours'
    );
  end if;

  return query select source_row.resume_id, p_new_version_id, next_version, occurred,
    timeline_id, source_row.document_hash, source_row.content_hash;
end
$function$;

create or replace function public.tombstone_resume_version(
  p_user_id text,
  p_actor_id text,
  p_version_id uuid,
  p_request_id text default null
)
returns table (
  resume_id uuid,
  source_file_id uuid,
  object_path text,
  next_version_number integer,
  was_current boolean
)
language plpgsql
security invoker
set search_path = ''
as $function$
declare
  target public.resume_versions%rowtype;
  next_version_id uuid;
  next_number integer;
  current_id uuid;
  removable_file_id uuid;
  removable_path text;
  occurred timestamptz := now();
begin
  select * into target
  from public.resume_versions
  where id = p_version_id and user_id = p_user_id;
  if not found then
    raise exception 'RESUME_NOT_FOUND' using errcode = 'P0002';
  end if;

  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(target.resume_id::text, 0));
  select current_version_id into current_id
  from public.resumes
  where id = target.resume_id and user_id = p_user_id
  for update;

  if target.status <> 'tombstoned' then
    update public.resume_versions
    set status = 'tombstoned', tombstoned_at = occurred
    where id = target.id and user_id = p_user_id;
  end if;

  select version.id, version.version_number
    into next_version_id, next_number
    from public.resume_versions as version
   where version.resume_id = target.resume_id
     and version.user_id = p_user_id
     and version.status = 'ready'
   order by version.version_number desc
   limit 1;

  if current_id = target.id then
    update public.resumes
       set current_version_id = next_version_id,
           updated_at = occurred
     where id = target.resume_id and user_id = p_user_id;
  end if;

  delete from public.base_resumes
  where user_id = p_user_id
    and (resume_version_id = target.id or id = target.id);

  update public.base_resumes set is_current = false, updated_at = occurred
  where user_id = p_user_id and is_current = true;
  if next_version_id is not null then
    update public.base_resumes set is_current = true, updated_at = occurred
    where user_id = p_user_id and resume_version_id = next_version_id;
  end if;

  update public.app_users
     set base_resume_version = coalesce(next_number, 0),
         resume_status = case when next_version_id is null then 'missing' else 'current' end,
         updated_at = occurred
   where id = p_user_id;

  if target.source_file_id is not null and not exists (
    select 1 from public.resume_versions as remaining
    where remaining.source_file_id = target.source_file_id
      and remaining.status <> 'tombstoned'
  ) then
    select file.id, file.object_path into removable_file_id, removable_path
    from public.resume_files as file
    where file.id = target.source_file_id and file.user_id = p_user_id and file.deleted_at is null;
  end if;

  insert into public.career_timeline_events (
    user_id, event_type, occurred_at, source_type, source_id, title, summary, metadata
  ) values (
    p_user_id, 'resume.version.tombstoned', occurred, 'resume_version', target.id,
    'Resume version removed', 'Version ' || target.version_number || ' was removed from active history.',
    jsonb_build_object('resumeId', target.resume_id, 'resumeVersionId', target.id, 'versionNumber', target.version_number)
  );

  insert into public.domain_event_outbox (
    event_type, aggregate_type, aggregate_id, aggregate_version, user_id, actor, correlation_id, payload
  ) values (
    'resume.version.tombstoned', 'resume', target.resume_id, target.version_number, p_user_id,
    jsonb_build_object('type', 'admin', 'id', p_actor_id), p_request_id,
    jsonb_build_object('resumeId', target.resume_id, 'resumeVersionId', target.id, 'versionNumber', target.version_number)
  );

  insert into public.resume_audit_log (
    user_id, actor_type, actor_id, action, target_type, target_id, purpose,
    before_summary, after_summary, request_id, result
  ) values (
    p_user_id, 'admin', p_actor_id, 'resume.version.tombstoned', 'resume_version', target.id,
    'admin_user_support',
    jsonb_build_object('status', target.status, 'versionNumber', target.version_number),
    jsonb_build_object('status', 'tombstoned', 'nextVersionNumber', next_number),
    p_request_id, 'succeeded'
  );

  return query select target.resume_id, removable_file_id, removable_path,
    next_number, current_id = target.id;
end
$function$;

alter table public.resume_files enable row level security;
alter table public.resume_versions enable row level security;
alter table public.resume_upload_sessions enable row level security;
alter table public.career_timeline_events enable row level security;
alter table public.domain_event_outbox enable row level security;
alter table public.api_idempotency_keys enable row level security;
alter table public.resume_audit_log enable row level security;

revoke all on table public.resume_files from anon, authenticated;
revoke all on table public.resume_versions from anon, authenticated;
revoke all on table public.resume_upload_sessions from anon, authenticated;
revoke all on table public.career_timeline_events from anon, authenticated;
revoke all on table public.domain_event_outbox from anon, authenticated;
revoke all on table public.api_idempotency_keys from anon, authenticated;
revoke all on table public.resume_audit_log from anon, authenticated;
grant select, insert, update, delete on table public.resume_files to service_role;
grant select, insert, update, delete on table public.resume_versions to service_role;
grant select, insert, update, delete on table public.resume_upload_sessions to service_role;
grant select, insert, update, delete on table public.career_timeline_events to service_role;
grant select, insert, update, delete on table public.domain_event_outbox to service_role;
grant select, insert, update, delete on table public.api_idempotency_keys to service_role;
grant select, insert, update, delete on table public.resume_audit_log to service_role;

revoke all on function public.enforce_resume_version_immutability() from public, anon, authenticated;
grant execute on function public.enforce_resume_version_immutability() to service_role;
revoke all on function public.publish_base_resume_version(
  text, text, uuid, uuid, uuid, text, text, text, text, text, text, integer, text,
  text, jsonb, text, text, text, text, text, text, text, jsonb, jsonb, jsonb,
  numeric, text, jsonb, jsonb, jsonb, uuid, text
) from public, anon, authenticated;
grant execute on function public.publish_base_resume_version(
  text, text, uuid, uuid, uuid, text, text, text, text, text, text, integer, text,
  text, jsonb, text, text, text, text, text, text, text, jsonb, jsonb, jsonb,
  numeric, text, jsonb, jsonb, jsonb, uuid, text
) to service_role;
revoke all on function public.restore_resume_version(text, text, uuid, uuid, text, text)
  from public, anon, authenticated;
grant execute on function public.restore_resume_version(text, text, uuid, uuid, text, text)
  to service_role;
revoke all on function public.tombstone_resume_version(text, text, uuid, text)
  from public, anon, authenticated;
grant execute on function public.tombstone_resume_version(text, text, uuid, text)
  to service_role;

notify pgrst, 'reload schema';
