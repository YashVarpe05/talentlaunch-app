-- Keep the active application variant attached to the working draft without
-- turning the immutable Base Resume into mutable application state.

alter table public.resume_builder_drafts
  add column if not exists active_variant_id uuid;

do $block$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'resume_variants_id_user_unique'
      and conrelid = 'public.resume_variants'::regclass
  ) then
    alter table public.resume_variants
      add constraint resume_variants_id_user_unique unique (id, user_id);
  end if;

  if not exists (
    select 1 from pg_constraint
    where conname = 'resume_builder_drafts_active_variant_owner_fk'
      and conrelid = 'public.resume_builder_drafts'::regclass
  ) then
    alter table public.resume_builder_drafts
      add constraint resume_builder_drafts_active_variant_owner_fk
      foreign key (active_variant_id, user_id)
      references public.resume_variants(id, user_id)
      on delete set null (active_variant_id);
  end if;
end
$block$;

create index if not exists resume_builder_drafts_active_variant_idx
  on public.resume_builder_drafts (active_variant_id)
  where active_variant_id is not null;

notify pgrst, 'reload schema';
