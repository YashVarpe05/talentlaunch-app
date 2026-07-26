-- Preserve the exact OAuth grant so identity/photo access cannot be mistaken
-- for member-authorized publishing access.
-- Deployment order: deploy the scope-aware application first, then apply this
-- migration. The new application safely supports the old schema during that
-- window; the old callback cannot write after granted_scopes becomes NOT NULL.

alter table public.linkedin_integrations
  add column if not exists granted_scopes text[];

-- Every token issued by TalentLaunch before this migration requested this
-- exact legacy scope set. This is a one-time compatibility backfill, not a
-- default for future grants.
update public.linkedin_integrations
set granted_scopes = array['openid', 'profile', 'w_member_social']::text[]
where granted_scopes is null;

alter table public.linkedin_integrations
  alter column granted_scopes set not null;

do $$
begin
  if not exists (
    select 1
    from pg_catalog.pg_constraint
    where conname = 'linkedin_integrations_granted_scopes_check'
      and conrelid = 'public.linkedin_integrations'::regclass
  ) then
    alter table public.linkedin_integrations
      add constraint linkedin_integrations_granted_scopes_check check (
        granted_scopes @> array['openid', 'profile']::text[]
        and granted_scopes <@ array['openid', 'profile', 'w_member_social']::text[]
      );
  end if;
end
$$;

notify pgrst, 'reload schema';
