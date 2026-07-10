-- Base Resume builder drafts and sparse, reversible variants.

create table if not exists public.resume_builder_drafts (
  id uuid primary key default gen_random_uuid(),
  user_id text not null references public.app_users(id) on delete cascade,
  base_resume_id uuid not null,
  base_version_id uuid not null,
  title text not null default 'Resume Draft',
  builder_markdown text not null,
  builder_settings jsonb not null default '{}'::jsonb,
  hidden_sections jsonb not null default '{}'::jsonb,
  status text not null default 'active',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint resume_builder_draft_resume_owner_fk foreign key (base_resume_id, user_id)
    references public.resumes(id, user_id) on delete cascade,
  constraint resume_builder_draft_version_owner_fk foreign key (base_version_id, user_id)
    references public.resume_versions(id, user_id) on delete cascade,
  constraint resume_builder_draft_user_resume_unique unique (user_id, base_resume_id),
  constraint resume_builder_draft_status_check check (status in ('active', 'discarded')),
  constraint resume_builder_draft_markdown_check check (char_length(builder_markdown) between 1 and 120000),
  constraint resume_builder_draft_settings_check check (jsonb_typeof(builder_settings) = 'object' and jsonb_typeof(hidden_sections) = 'object')
);

create table if not exists public.resume_variants (
  id uuid primary key default gen_random_uuid(),
  user_id text not null references public.app_users(id) on delete cascade,
  base_resume_id uuid not null,
  base_version_id uuid not null,
  application_id uuid references public.applications(id) on delete set null,
  source_job_description_id uuid references public.job_descriptions(id) on delete set null,
  name text not null,
  variant_type text not null default 'custom',
  target_role text,
  company text,
  content_patch jsonb not null,
  presentation_patch jsonb not null default '{}'::jsonb,
  tailoring_report jsonb,
  status text not null default 'ready',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint resume_variant_resume_owner_fk foreign key (base_resume_id, user_id)
    references public.resumes(id, user_id) on delete cascade,
  constraint resume_variant_version_owner_fk foreign key (base_version_id, user_id)
    references public.resume_versions(id, user_id) on delete cascade,
  constraint resume_variant_name_check check (char_length(name) between 2 and 100),
  constraint resume_variant_type_check check (variant_type in ('master', 'frontend', 'backend', 'ai', 'internship', 'research', 'company', 'role', 'custom')),
  constraint resume_variant_status_check check (status in ('draft', 'ready', 'archived')),
  constraint resume_variant_patch_check check (jsonb_typeof(content_patch) = 'object' and jsonb_typeof(presentation_patch) = 'object')
);

alter table public.applications add column if not exists resume_variant_id uuid;
alter table public.applications add column if not exists tailoring_report jsonb;

do $block$
begin
  if not exists (select 1 from pg_constraint where conname = 'applications_resume_variant_fk') then
    alter table public.applications add constraint applications_resume_variant_fk
      foreign key (resume_variant_id) references public.resume_variants(id) on delete set null;
  end if;
end
$block$;

create index if not exists resume_builder_drafts_user_updated_idx
  on public.resume_builder_drafts (user_id, updated_at desc);
create index if not exists resume_variants_user_updated_idx
  on public.resume_variants (user_id, updated_at desc);
create index if not exists resume_variants_application_idx
  on public.resume_variants (application_id, updated_at desc) where application_id is not null;

alter table public.resume_builder_drafts enable row level security;
alter table public.resume_variants enable row level security;
revoke all on table public.resume_builder_drafts from anon, authenticated;
revoke all on table public.resume_variants from anon, authenticated;
grant select, insert, update, delete on table public.resume_builder_drafts to service_role;
grant select, insert, update, delete on table public.resume_variants to service_role;

notify pgrst, 'reload schema';
