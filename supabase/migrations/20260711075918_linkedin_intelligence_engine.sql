-- Persist user-provided LinkedIn profile snapshots and deterministic
-- professional-branding intelligence without changing canonical Resume JSON.

alter table public.linkedin_audits add column if not exists profile_source text;
alter table public.linkedin_audits add column if not exists profile_url text;
alter table public.linkedin_audits add column if not exists profile_snapshot jsonb;
alter table public.linkedin_audits add column if not exists intelligence jsonb;
alter table public.linkedin_audits add column if not exists base_resume_version_id uuid;
alter table public.linkedin_audits add column if not exists branding_score integer;
alter table public.linkedin_audits add column if not exists seo_score integer;
alter table public.linkedin_audits add column if not exists consistency_score integer;
alter table public.linkedin_audits add column if not exists completeness_score integer;
alter table public.linkedin_audits add column if not exists recruiter_visibility_score integer;

do $migration$
begin
  if not exists (
    select 1 from pg_catalog.pg_constraint
    where conrelid = 'public.linkedin_audits'::regclass
      and conname = 'linkedin_audits_profile_source_check'
  ) then
    alter table public.linkedin_audits
      add constraint linkedin_audits_profile_source_check
      check (profile_source is null or profile_source in ('manual', 'data_export', 'pdf', 'official_api'));
  end if;

  if not exists (
    select 1 from pg_catalog.pg_constraint
    where conrelid = 'public.linkedin_audits'::regclass
      and conname = 'linkedin_audits_base_resume_version_fkey'
  ) then
    alter table public.linkedin_audits
      add constraint linkedin_audits_base_resume_version_fkey
      foreign key (base_resume_version_id) references public.resume_versions(id) on delete set null;
  end if;

  if not exists (
    select 1 from pg_catalog.pg_constraint
    where conrelid = 'public.linkedin_audits'::regclass
      and conname = 'linkedin_audits_scores_check'
  ) then
    alter table public.linkedin_audits
      add constraint linkedin_audits_scores_check check (
        (branding_score is null or branding_score between 0 and 100) and
        (seo_score is null or seo_score between 0 and 100) and
        (consistency_score is null or consistency_score between 0 and 100) and
        (completeness_score is null or completeness_score between 0 and 100) and
        (recruiter_visibility_score is null or recruiter_visibility_score between 0 and 100)
      );
  end if;
end
$migration$;

create index if not exists linkedin_audits_base_resume_version_idx
  on public.linkedin_audits (base_resume_version_id, created_at desc)
  where base_resume_version_id is not null;

alter table public.linkedin_audits enable row level security;
revoke all on table public.linkedin_audits from public, anon, authenticated;
grant select, insert, update, delete on table public.linkedin_audits to service_role;

notify pgrst, 'reload schema';
