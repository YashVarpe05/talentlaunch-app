-- Evidence-grounded Career Intelligence snapshots. All access is server-side.

alter table public.app_users add column if not exists career_target_role text;

do $block$
begin
  if not exists (select 1 from pg_constraint where conname = 'app_users_career_target_role_check') then
    alter table public.app_users add constraint app_users_career_target_role_check
      check (career_target_role is null or char_length(career_target_role) between 2 and 80);
  end if;
end
$block$;

create table if not exists public.career_intelligence_snapshots (
  snapshot_id text primary key,
  user_id text not null references public.app_users(id) on delete cascade,
  resume_id uuid not null,
  resume_version_id uuid not null,
  engine_version text not null,
  source_fingerprint text not null,
  target_role text not null,
  career_stage text not null,
  career_score numeric not null,
  technical_depth numeric not null,
  industry_readiness numeric not null,
  recruiter_readiness numeric not null,
  skill_gaps jsonb not null default '[]'::jsonb,
  recommended_skills jsonb not null default '[]'::jsonb,
  project_recommendations jsonb not null default '[]'::jsonb,
  report_json jsonb not null,
  generated_at timestamptz not null,
  created_at timestamptz not null default now(),
  constraint career_intelligence_resume_owner_fk foreign key (resume_id, user_id)
    references public.resumes(id, user_id) on delete cascade,
  constraint career_intelligence_version_owner_fk foreign key (resume_version_id, user_id)
    references public.resume_versions(id, user_id) on delete cascade,
  constraint career_intelligence_snapshot_id_check check (snapshot_id ~ '^career-[0-9a-f]{20}$'),
  constraint career_intelligence_source_hash_check check (source_fingerprint ~ '^[0-9a-f]{64}$'),
  constraint career_intelligence_target_role_check check (char_length(target_role) between 2 and 80),
  constraint career_intelligence_stage_check check (career_stage in ('student', 'graduate', 'intern', 'junior', 'mid_level', 'senior', 'lead', 'manager', 'architect', 'researcher')),
  constraint career_intelligence_scores_check check (
    career_score between 0 and 100 and technical_depth between 0 and 100 and
    industry_readiness between 0 and 100 and recruiter_readiness between 0 and 100
  ),
  constraint career_intelligence_report_check check (jsonb_typeof(report_json) = 'object'),
  constraint career_intelligence_snapshot_unique unique (user_id, resume_version_id, engine_version, source_fingerprint)
);

create index if not exists career_intelligence_user_created_idx
  on public.career_intelligence_snapshots (user_id, created_at desc);
create index if not exists career_intelligence_role_created_idx
  on public.career_intelligence_snapshots (target_role, created_at desc);
create index if not exists career_intelligence_score_created_idx
  on public.career_intelligence_snapshots (career_score, created_at desc);

alter table public.career_intelligence_snapshots enable row level security;
revoke all on table public.career_intelligence_snapshots from anon, authenticated;
grant select, insert, delete on table public.career_intelligence_snapshots to service_role;

notify pgrst, 'reload schema';
