-- Immutable parser artifacts for each normalized Base Resume version.

create table if not exists public.resume_parse_results (
  id uuid primary key,
  user_id text not null references public.app_users(id) on delete cascade,
  resume_id uuid not null,
  resume_version_id uuid not null,
  source_file_id uuid,
  parser_schema_version text not null,
  canonical_schema_version text not null,
  status text not null,
  file_hash text not null,
  document_hash text not null,
  content_hash text not null,
  pipeline_manifest jsonb not null,
  route_summary jsonb not null default '[]'::jsonb,
  field_provenance jsonb not null default '{}'::jsonb,
  entities jsonb not null default '[]'::jsonb,
  timeline jsonb not null default '[]'::jsonb,
  sections jsonb not null default '[]'::jsonb,
  validation jsonb not null default '{}'::jsonb,
  confidence jsonb not null default '{}'::jsonb,
  ambiguities jsonb not null default '[]'::jsonb,
  dir_json jsonb not null,
  started_at timestamptz not null,
  completed_at timestamptz not null,
  created_at timestamptz not null default now(),
  constraint resume_parse_results_version_unique unique (resume_version_id),
  constraint resume_parse_results_version_owner_fk foreign key (resume_version_id, user_id)
    references public.resume_versions(id, user_id) on delete cascade,
  constraint resume_parse_results_resume_owner_fk foreign key (resume_id, user_id)
    references public.resumes(id, user_id) on delete cascade,
  constraint resume_parse_results_source_owner_fk foreign key (source_file_id, user_id)
    references public.resume_files(id, user_id) on delete restrict,
  constraint resume_parse_results_status_check check (status in ('ready', 'needs_review', 'partial', 'failed')),
  constraint resume_parse_results_hash_check check (
    file_hash ~ '^[0-9a-f]{64}$' and
    document_hash ~ '^[0-9a-f]{64}$' and
    content_hash ~ '^[0-9a-f]{64}$'
  ),
  constraint resume_parse_results_time_check check (completed_at >= started_at)
);

create index if not exists resume_parse_results_user_created_idx
  on public.resume_parse_results (user_id, created_at desc);
create index if not exists resume_parse_results_resume_created_idx
  on public.resume_parse_results (resume_id, created_at desc);
create index if not exists resume_parse_results_status_idx
  on public.resume_parse_results (status, created_at desc);

create or replace function public.prevent_resume_parse_result_mutation()
returns trigger
language plpgsql
set search_path = ''
as $function$
begin
  raise exception 'READY_PARSE_RESULT_IMMUTABLE' using errcode = '55000';
end;
$function$;

drop trigger if exists resume_parse_results_immutable on public.resume_parse_results;
create trigger resume_parse_results_immutable
before update on public.resume_parse_results
for each row execute function public.prevent_resume_parse_result_mutation();

alter table public.resume_parse_results enable row level security;
revoke all on table public.resume_parse_results from anon, authenticated;
grant select, insert on table public.resume_parse_results to service_role;
revoke all on function public.prevent_resume_parse_result_mutation() from public, anon, authenticated;
grant execute on function public.prevent_resume_parse_result_mutation() to service_role;
