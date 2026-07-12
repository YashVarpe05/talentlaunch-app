-- TalentLaunch enterprise workspace extension. Existing recruiter organizations
-- remain the tenant root so hiring and career intelligence share one boundary.

alter table public.recruiter_organizations add column if not exists organization_type text not null default 'company';
alter table public.recruiter_organizations add column if not exists logo_url text;
alter table public.recruiter_organizations add column if not exists custom_domain text;
alter table public.recruiter_organizations add column if not exists plan text not null default 'enterprise';
alter table public.recruiter_workspaces add column if not exists workspace_type text not null default 'hiring';
alter table public.recruiter_workspaces add column if not exists feature_flags jsonb not null default '{}'::jsonb;
alter table public.recruiter_workspaces add column if not exists security_policies jsonb not null default '{}'::jsonb;
alter table public.recruiter_members add column if not exists department_id uuid references public.recruiter_departments(id) on delete set null;
alter table public.recruiter_members add column if not exists branch_id uuid;
alter table public.recruiter_members add column if not exists custom_role_id uuid;
alter table public.recruiter_members add column if not exists enrollment_id text;
alter table public.recruiter_members add column if not exists graduation_year integer;
alter table public.recruiter_members add column if not exists cohort text;
alter table public.recruiter_members add column if not exists metadata jsonb not null default '{}'::jsonb;

do $migration$
begin
  alter table public.recruiter_organizations drop constraint if exists recruiter_organizations_organization_type_check;
  alter table public.recruiter_organizations add constraint recruiter_organizations_organization_type_check check (organization_type in ('company','university','placement_cell','bootcamp','training_institute','hiring_partner','internal_hr'));
  alter table public.recruiter_workspaces drop constraint if exists recruiter_workspaces_workspace_type_check;
  alter table public.recruiter_workspaces add constraint recruiter_workspaces_workspace_type_check check (workspace_type in ('enterprise','university','placement','hiring','training'));
  alter table public.recruiter_members drop constraint if exists recruiter_members_role_check;
  alter table public.recruiter_members add constraint recruiter_members_role_check check (role in ('owner','workspace_admin','manager','recruiter','hiring_manager','placement_officer','faculty','interviewer','student','viewer','custom'));
  alter table public.recruiter_members drop constraint if exists recruiter_members_graduation_year_check;
  alter table public.recruiter_members add constraint recruiter_members_graduation_year_check check (graduation_year is null or graduation_year between 1950 and 2200);
  alter table public.recruiter_members drop constraint if exists recruiter_members_metadata_check;
  alter table public.recruiter_members add constraint recruiter_members_metadata_check check (jsonb_typeof(metadata) = 'object' and octet_length(metadata::text) <= 32768);
end
$migration$;

create table if not exists public.enterprise_branches (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.recruiter_workspaces(id) on delete cascade,
  department_id uuid references public.recruiter_departments(id) on delete set null,
  name text not null check (char_length(name) between 2 and 120),
  code text check (code is null or code ~ '^[A-Z0-9_-]{2,24}$'),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (workspace_id, name),
  unique (id, workspace_id)
);

create table if not exists public.enterprise_custom_roles (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.recruiter_workspaces(id) on delete cascade,
  name text not null check (char_length(name) between 2 and 80),
  permissions jsonb not null default '[]'::jsonb check (jsonb_typeof(permissions) = 'array' and jsonb_array_length(permissions) <= 50),
  created_by text references public.app_users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (workspace_id, name),
  unique (id, workspace_id)
);

create table if not exists public.enterprise_teams (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.recruiter_workspaces(id) on delete cascade,
  department_id uuid references public.recruiter_departments(id) on delete set null,
  branch_id uuid references public.enterprise_branches(id) on delete set null,
  name text not null check (char_length(name) between 2 and 120),
  description text check (description is null or char_length(description) <= 1000),
  created_by text references public.app_users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (workspace_id, name),
  unique (id, workspace_id)
);

create table if not exists public.enterprise_team_members (
  workspace_id uuid not null references public.recruiter_workspaces(id) on delete cascade,
  team_id uuid not null,
  member_id uuid not null,
  created_at timestamptz not null default now(),
  primary key (team_id, member_id),
  foreign key (team_id, workspace_id) references public.enterprise_teams(id, workspace_id) on delete cascade,
  foreign key (member_id) references public.recruiter_members(id) on delete cascade
);

create table if not exists public.enterprise_invitations (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.recruiter_workspaces(id) on delete cascade,
  email text not null check (char_length(email) between 3 and 254),
  role text not null check (role in ('workspace_admin','manager','recruiter','hiring_manager','placement_officer','faculty','interviewer','student','viewer','custom')),
  custom_role_id uuid references public.enterprise_custom_roles(id) on delete set null,
  department_id uuid references public.recruiter_departments(id) on delete set null,
  branch_id uuid references public.enterprise_branches(id) on delete set null,
  enrollment_id text check (enrollment_id is null or char_length(enrollment_id) <= 100),
  graduation_year integer check (graduation_year is null or graduation_year between 1950 and 2200),
  cohort text check (cohort is null or char_length(cohort) <= 100),
  invited_by text references public.app_users(id) on delete set null,
  status text not null default 'pending' check (status in ('pending','accepted','revoked','expired')),
  expires_at timestamptz not null default (now() + interval '30 days'),
  accepted_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index if not exists enterprise_invitations_pending_idx on public.enterprise_invitations(workspace_id, lower(email)) where status = 'pending';

create table if not exists public.enterprise_placement_drives (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.recruiter_workspaces(id) on delete cascade,
  department_id uuid references public.recruiter_departments(id) on delete set null,
  company_name text not null check (char_length(company_name) between 2 and 160),
  title text not null check (char_length(title) between 2 and 200),
  description text check (description is null or char_length(description) <= 10000),
  location text check (location is null or char_length(location) <= 200),
  eligibility jsonb not null default '{}'::jsonb check (jsonb_typeof(eligibility) = 'object' and octet_length(eligibility::text) <= 32768),
  status text not null default 'draft' check (status in ('draft','announced','registration','assessment','interview','offer','completed','cancelled')),
  registration_deadline timestamptz,
  starts_at timestamptz,
  ends_at timestamptz,
  created_by text references public.app_users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (starts_at is null or ends_at is null or ends_at >= starts_at),
  unique (id, workspace_id)
);

create table if not exists public.enterprise_drive_participants (
  workspace_id uuid not null references public.recruiter_workspaces(id) on delete cascade,
  drive_id uuid not null,
  member_id uuid not null references public.recruiter_members(id) on delete cascade,
  status text not null default 'registered' check (status in ('eligible','invited','registered','assessment','interview','offer','placed','rejected','withdrawn')),
  notes text check (notes is null or char_length(notes) <= 2000),
  updated_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  primary key (drive_id, member_id),
  foreign key (drive_id, workspace_id) references public.enterprise_placement_drives(id, workspace_id) on delete cascade
);

create table if not exists public.enterprise_announcements (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.recruiter_workspaces(id) on delete cascade,
  title text not null check (char_length(title) between 2 and 200),
  body text not null check (char_length(body) between 2 and 8000),
  audience jsonb not null default '{}'::jsonb check (jsonb_typeof(audience) = 'object' and octet_length(audience::text) <= 8192),
  priority text not null default 'normal' check (priority in ('normal','important','urgent')),
  published_at timestamptz not null default now(),
  expires_at timestamptz,
  created_by text references public.app_users(id) on delete set null,
  created_at timestamptz not null default now()
);

create table if not exists public.enterprise_api_keys (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.recruiter_workspaces(id) on delete cascade,
  label text not null check (char_length(label) between 2 and 100),
  key_prefix text not null check (char_length(key_prefix) between 8 and 24),
  key_hash text not null check (key_hash ~ '^[0-9a-f]{64}$'),
  permissions jsonb not null default '[]'::jsonb check (jsonb_typeof(permissions) = 'array'),
  status text not null default 'active' check (status in ('active','revoked')),
  last_used_at timestamptz,
  expires_at timestamptz,
  created_by text references public.app_users(id) on delete set null,
  created_at timestamptz not null default now(),
  revoked_at timestamptz,
  unique (workspace_id, key_hash)
);

create table if not exists public.enterprise_backups (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.recruiter_workspaces(id) on delete cascade,
  schema_version text not null default '1.0',
  label text not null check (char_length(label) between 2 and 160),
  snapshot jsonb not null check (jsonb_typeof(snapshot) = 'object' and octet_length(snapshot::text) <= 10485760),
  created_by text references public.app_users(id) on delete set null,
  restored_at timestamptz,
  restored_by text references public.app_users(id) on delete set null,
  created_at timestamptz not null default now()
);

create table if not exists public.enterprise_audit_logs (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.recruiter_workspaces(id) on delete cascade,
  actor_user_id text references public.app_users(id) on delete set null,
  action text not null check (char_length(action) between 2 and 120),
  resource_type text not null check (char_length(resource_type) between 2 and 80),
  resource_id text,
  previous_value jsonb,
  new_value jsonb,
  metadata jsonb not null default '{}'::jsonb check (jsonb_typeof(metadata) = 'object' and octet_length(metadata::text) <= 32768),
  created_at timestamptz not null default now()
);

alter table public.recruiter_members drop constraint if exists recruiter_members_branch_id_fkey;
alter table public.recruiter_members add constraint recruiter_members_branch_id_fkey foreign key (branch_id) references public.enterprise_branches(id) on delete set null;
alter table public.recruiter_members drop constraint if exists recruiter_members_custom_role_id_fkey;
alter table public.recruiter_members add constraint recruiter_members_custom_role_id_fkey foreign key (custom_role_id) references public.enterprise_custom_roles(id) on delete set null;

do $tenant_constraints$
begin
  if not exists (select 1 from pg_catalog.pg_constraint where conname = 'recruiter_members_id_workspace_key') then alter table public.recruiter_members add constraint recruiter_members_id_workspace_key unique (id, workspace_id); end if;
  if not exists (select 1 from pg_catalog.pg_constraint where conname = 'recruiter_departments_id_workspace_key') then alter table public.recruiter_departments add constraint recruiter_departments_id_workspace_key unique (id, workspace_id); end if;
  if not exists (select 1 from pg_catalog.pg_constraint where conname = 'recruiter_members_branch_workspace_fkey') then alter table public.recruiter_members add constraint recruiter_members_branch_workspace_fkey foreign key (branch_id, workspace_id) references public.enterprise_branches(id, workspace_id); end if;
  if not exists (select 1 from pg_catalog.pg_constraint where conname = 'recruiter_members_custom_role_workspace_fkey') then alter table public.recruiter_members add constraint recruiter_members_custom_role_workspace_fkey foreign key (custom_role_id, workspace_id) references public.enterprise_custom_roles(id, workspace_id); end if;
  if not exists (select 1 from pg_catalog.pg_constraint where conname = 'recruiter_members_department_workspace_fkey') then alter table public.recruiter_members add constraint recruiter_members_department_workspace_fkey foreign key (department_id, workspace_id) references public.recruiter_departments(id, workspace_id); end if;
  if not exists (select 1 from pg_catalog.pg_constraint where conname = 'enterprise_team_members_member_workspace_fkey') then alter table public.enterprise_team_members add constraint enterprise_team_members_member_workspace_fkey foreign key (member_id, workspace_id) references public.recruiter_members(id, workspace_id) on delete cascade; end if;
  if not exists (select 1 from pg_catalog.pg_constraint where conname = 'enterprise_drive_participants_member_workspace_fkey') then alter table public.enterprise_drive_participants add constraint enterprise_drive_participants_member_workspace_fkey foreign key (member_id, workspace_id) references public.recruiter_members(id, workspace_id) on delete cascade; end if;
  if not exists (select 1 from pg_catalog.pg_constraint where conname = 'enterprise_teams_department_workspace_fkey') then alter table public.enterprise_teams add constraint enterprise_teams_department_workspace_fkey foreign key (department_id, workspace_id) references public.recruiter_departments(id, workspace_id); end if;
  if not exists (select 1 from pg_catalog.pg_constraint where conname = 'enterprise_teams_branch_workspace_fkey') then alter table public.enterprise_teams add constraint enterprise_teams_branch_workspace_fkey foreign key (branch_id, workspace_id) references public.enterprise_branches(id, workspace_id); end if;
  if not exists (select 1 from pg_catalog.pg_constraint where conname = 'enterprise_invitations_department_workspace_fkey') then alter table public.enterprise_invitations add constraint enterprise_invitations_department_workspace_fkey foreign key (department_id, workspace_id) references public.recruiter_departments(id, workspace_id); end if;
  if not exists (select 1 from pg_catalog.pg_constraint where conname = 'enterprise_invitations_branch_workspace_fkey') then alter table public.enterprise_invitations add constraint enterprise_invitations_branch_workspace_fkey foreign key (branch_id, workspace_id) references public.enterprise_branches(id, workspace_id); end if;
  if not exists (select 1 from pg_catalog.pg_constraint where conname = 'enterprise_invitations_role_workspace_fkey') then alter table public.enterprise_invitations add constraint enterprise_invitations_role_workspace_fkey foreign key (custom_role_id, workspace_id) references public.enterprise_custom_roles(id, workspace_id); end if;
  if not exists (select 1 from pg_catalog.pg_constraint where conname = 'enterprise_drives_department_workspace_fkey') then alter table public.enterprise_placement_drives add constraint enterprise_drives_department_workspace_fkey foreign key (department_id, workspace_id) references public.recruiter_departments(id, workspace_id); end if;
end
$tenant_constraints$;

create index if not exists enterprise_branches_workspace_idx on public.enterprise_branches(workspace_id, department_id, name);
create index if not exists enterprise_roles_workspace_idx on public.enterprise_custom_roles(workspace_id, name);
create index if not exists enterprise_teams_workspace_idx on public.enterprise_teams(workspace_id, department_id, branch_id);
create index if not exists enterprise_team_members_workspace_idx on public.enterprise_team_members(workspace_id, member_id);
create index if not exists enterprise_invitations_email_idx on public.enterprise_invitations(lower(email), status, expires_at);
create index if not exists enterprise_drives_workspace_idx on public.enterprise_placement_drives(workspace_id, status, starts_at desc);
create index if not exists enterprise_participants_workspace_idx on public.enterprise_drive_participants(workspace_id, status, updated_at desc);
create index if not exists enterprise_announcements_workspace_idx on public.enterprise_announcements(workspace_id, published_at desc);
create index if not exists enterprise_api_keys_workspace_idx on public.enterprise_api_keys(workspace_id, status);
create index if not exists enterprise_backups_workspace_idx on public.enterprise_backups(workspace_id, created_at desc);
create index if not exists enterprise_audit_workspace_idx on public.enterprise_audit_logs(workspace_id, created_at desc);
create index if not exists recruiter_members_student_idx on public.recruiter_members(workspace_id, role, status, graduation_year, branch_id);

alter table public.enterprise_branches enable row level security;
alter table public.enterprise_custom_roles enable row level security;
alter table public.enterprise_teams enable row level security;
alter table public.enterprise_team_members enable row level security;
alter table public.enterprise_invitations enable row level security;
alter table public.enterprise_placement_drives enable row level security;
alter table public.enterprise_drive_participants enable row level security;
alter table public.enterprise_announcements enable row level security;
alter table public.enterprise_api_keys enable row level security;
alter table public.enterprise_backups enable row level security;
alter table public.enterprise_audit_logs enable row level security;

revoke all on table public.enterprise_branches, public.enterprise_custom_roles, public.enterprise_teams, public.enterprise_team_members, public.enterprise_invitations, public.enterprise_placement_drives, public.enterprise_drive_participants, public.enterprise_announcements, public.enterprise_api_keys, public.enterprise_backups, public.enterprise_audit_logs from public, anon, authenticated;
grant select, insert, update, delete on table public.enterprise_branches, public.enterprise_custom_roles, public.enterprise_teams, public.enterprise_team_members, public.enterprise_invitations, public.enterprise_placement_drives, public.enterprise_drive_participants, public.enterprise_announcements, public.enterprise_api_keys to service_role;
grant select, insert, update on table public.enterprise_backups to service_role;
grant select, insert on table public.enterprise_audit_logs to service_role;

create or replace function public.create_enterprise_workspace(p_user_id text, p_organization_name text, p_slug text, p_workspace_name text, p_organization_type text, p_workspace_type text)
returns table(organization_id uuid, workspace_id uuid)
language plpgsql security invoker set search_path = ''
as $function$
begin
  if char_length(trim(p_organization_name)) not between 2 and 160 or p_slug !~ '^[a-z0-9][a-z0-9-]{1,62}$' or char_length(trim(p_workspace_name)) not between 2 and 160 then raise exception 'INVALID_ENTERPRISE_WORKSPACE_INPUT'; end if;
  if p_organization_type not in ('company','university','placement_cell','bootcamp','training_institute','hiring_partner','internal_hr') or p_workspace_type not in ('enterprise','university','placement','hiring','training') then raise exception 'INVALID_ENTERPRISE_WORKSPACE_TYPE'; end if;
  if not exists (select 1 from public.app_users where id = p_user_id and account_status = 'active') then raise exception 'USER_NOT_FOUND'; end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('enterprise-workspace:' || p_user_id, 0));
  insert into public.recruiter_organizations (name, slug, organization_type, created_by) values (trim(p_organization_name), p_slug, p_organization_type, p_user_id) returning id into organization_id;
  insert into public.recruiter_workspaces (organization_id, name, workspace_type, created_by) values (organization_id, trim(p_workspace_name), p_workspace_type, p_user_id) returning id into workspace_id;
  insert into public.recruiter_members (workspace_id, user_id, role, status, invited_by) values (workspace_id, p_user_id, 'owner', 'active', p_user_id);
  insert into public.enterprise_audit_logs (workspace_id, actor_user_id, action, resource_type, resource_id, new_value) values (workspace_id, p_user_id, 'workspace.created', 'workspace', workspace_id::text, pg_catalog.jsonb_build_object('organizationType', p_organization_type, 'workspaceType', p_workspace_type));
  return next;
end
$function$;

create or replace function public.accept_enterprise_invitation(p_user_id text, p_invitation_id uuid)
returns uuid language plpgsql security invoker set search_path = ''
as $function$
declare invitation public.enterprise_invitations%rowtype; user_email text; member_id uuid;
begin
  select lower(email) into user_email from public.app_users where id = p_user_id and account_status = 'active' and email_verified is true;
  if user_email is null then raise exception 'USER_NOT_FOUND'; end if;
  select * into invitation from public.enterprise_invitations where id = p_invitation_id for update;
  if not found or invitation.status <> 'pending' or invitation.expires_at <= now() then raise exception 'INVITATION_NOT_PENDING'; end if;
  if lower(invitation.email) <> user_email then raise exception 'INVITATION_EMAIL_MISMATCH'; end if;
  insert into public.recruiter_members (workspace_id, user_id, role, status, invited_by, department_id, branch_id, custom_role_id, enrollment_id, graduation_year, cohort)
  values (invitation.workspace_id, p_user_id, invitation.role, 'active', invitation.invited_by, invitation.department_id, invitation.branch_id, invitation.custom_role_id, invitation.enrollment_id, invitation.graduation_year, invitation.cohort)
  on conflict (workspace_id, user_id) do update set role = excluded.role, status = 'active', department_id = excluded.department_id, branch_id = excluded.branch_id, custom_role_id = excluded.custom_role_id, enrollment_id = excluded.enrollment_id, graduation_year = excluded.graduation_year, cohort = excluded.cohort, updated_at = now()
  returning id into member_id;
  update public.enterprise_invitations set status = 'accepted', accepted_at = now(), updated_at = now() where id = p_invitation_id;
  insert into public.enterprise_audit_logs (workspace_id, actor_user_id, action, resource_type, resource_id, new_value) values (invitation.workspace_id, p_user_id, 'invitation.accepted', 'member', member_id::text, pg_catalog.jsonb_build_object('role', invitation.role));
  return member_id;
end
$function$;

revoke all on function public.create_enterprise_workspace(text, text, text, text, text, text), public.accept_enterprise_invitation(text, uuid) from public, anon, authenticated;
grant execute on function public.create_enterprise_workspace(text, text, text, text, text, text), public.accept_enterprise_invitation(text, uuid) to service_role;

notify pgrst, 'reload schema';
