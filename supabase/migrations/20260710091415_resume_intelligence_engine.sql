-- Immutable, reproducible Resume Intelligence assessments.

create table if not exists public.resume_intelligence_analyses (
  analysis_id text primary key,
  user_id text not null references public.app_users(id) on delete cascade,
  resume_id uuid not null,
  resume_version_id uuid not null,
  parser_result_id uuid not null references public.resume_parse_results(id) on delete cascade,
  analysis_type text not null default 'resume_quality',
  assessment_profile_id text not null,
  methodology_id text not null,
  methodology_version text not null,
  document_hash text not null,
  content_hash text not null,
  context_hash text not null,
  target_role text,
  job_description_hash text,
  status text not null,
  overall_score numeric,
  overall_confidence numeric not null,
  evidence_coverage numeric not null,
  score_interval jsonb,
  category_scores jsonb not null,
  section_scores jsonb not null,
  keyword_score jsonb,
  engine_results jsonb not null,
  factor_results jsonb not null,
  findings jsonb not null,
  recommendations jsonb not null,
  report_json jsonb not null,
  created_at timestamptz not null default now(),
  constraint resume_intelligence_analysis_key_unique unique (
    resume_version_id, methodology_id, methodology_version, context_hash
  ),
  constraint resume_intelligence_version_owner_fk foreign key (resume_version_id, user_id)
    references public.resume_versions(id, user_id) on delete cascade,
  constraint resume_intelligence_resume_owner_fk foreign key (resume_id, user_id)
    references public.resumes(id, user_id) on delete cascade,
  constraint resume_intelligence_analysis_id_check check (analysis_id ~ '^analysis-[0-9a-f]{20}$'),
  constraint resume_intelligence_type_check check (analysis_type = 'resume_quality'),
  constraint resume_intelligence_status_check check (status in ('final', 'provisional', 'withheld')),
  constraint resume_intelligence_hash_check check (
    document_hash ~ '^[0-9a-f]{64}$' and
    content_hash ~ '^[0-9a-f]{64}$' and
    context_hash ~ '^[0-9a-f]{64}$' and
    (job_description_hash is null or job_description_hash ~ '^[0-9a-f]{64}$')
  ),
  constraint resume_intelligence_score_check check (overall_score is null or overall_score between 0 and 100),
  constraint resume_intelligence_confidence_check check (overall_confidence between 0 and 1),
  constraint resume_intelligence_coverage_check check (evidence_coverage between 0 and 1)
);

create index if not exists resume_intelligence_user_created_idx
  on public.resume_intelligence_analyses (user_id, created_at desc);
create index if not exists resume_intelligence_version_created_idx
  on public.resume_intelligence_analyses (resume_version_id, created_at desc);
create index if not exists resume_intelligence_methodology_idx
  on public.resume_intelligence_analyses (methodology_id, methodology_version, created_at desc);

create or replace function public.prevent_resume_intelligence_analysis_update()
returns trigger
language plpgsql
set search_path = ''
as $function$
begin
  raise exception 'RESUME_INTELLIGENCE_ANALYSIS_IMMUTABLE' using errcode = '55000';
end;
$function$;

drop trigger if exists resume_intelligence_analyses_immutable on public.resume_intelligence_analyses;
create trigger resume_intelligence_analyses_immutable
before update on public.resume_intelligence_analyses
for each row execute function public.prevent_resume_intelligence_analysis_update();

alter table public.resume_intelligence_analyses enable row level security;
revoke all on table public.resume_intelligence_analyses from anon, authenticated;
grant select, insert on table public.resume_intelligence_analyses to service_role;
revoke all on function public.prevent_resume_intelligence_analysis_update() from public, anon, authenticated;
grant execute on function public.prevent_resume_intelligence_analysis_update() to service_role;
