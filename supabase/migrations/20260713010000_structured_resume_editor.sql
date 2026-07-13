-- Canonical structured drafts and optimistic concurrency for Resume Builder.

alter table public.resume_builder_drafts
  add column if not exists document_json jsonb,
  add column if not exists revision bigint not null default 0,
  add column if not exists target_role text;

do $block$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'resume_builder_draft_document_check'
      and conrelid = 'public.resume_builder_drafts'::regclass
  ) then
    alter table public.resume_builder_drafts
      add constraint resume_builder_draft_document_check
      check (document_json is null or jsonb_typeof(document_json) = 'object');
  end if;

  if not exists (
    select 1 from pg_constraint
    where conname = 'resume_builder_draft_revision_check'
      and conrelid = 'public.resume_builder_drafts'::regclass
  ) then
    alter table public.resume_builder_drafts
      add constraint resume_builder_draft_revision_check
      check (revision >= 0);
  end if;

  if not exists (
    select 1 from pg_constraint
    where conname = 'resume_builder_draft_target_role_check'
      and conrelid = 'public.resume_builder_drafts'::regclass
  ) then
    alter table public.resume_builder_drafts
      add constraint resume_builder_draft_target_role_check
      check (target_role is null or char_length(target_role) between 2 and 160);
  end if;
end
$block$;

notify pgrst, 'reload schema';
