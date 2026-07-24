-- Durable, service-role-only replay protection for private LinkedIn Coach staging uploads.

alter table public.app_users
  add column if not exists account_deletion_started_at timestamptz,
  add column if not exists account_deletion_previous_status text;

alter table public.resume_upload_sessions
  add column if not exists signed_upload_expires_at timestamptz;

update public.resume_upload_sessions
set signed_upload_expires_at = greatest(
  expires_at,
  created_at + interval '3 hours'
)
where signed_upload_expires_at is null;

alter table public.resume_upload_sessions
  alter column signed_upload_expires_at set default (now() + interval '3 hours'),
  alter column signed_upload_expires_at set not null;

do $$
begin
  if not exists (
    select 1
    from pg_catalog.pg_constraint
    where conname = 'resume_upload_sessions_signed_upload_expiry_check'
      and conrelid = 'public.resume_upload_sessions'::pg_catalog.regclass
  ) then
    alter table public.resume_upload_sessions
      add constraint resume_upload_sessions_signed_upload_expiry_check check (
        signed_upload_expires_at >= expires_at
        and signed_upload_expires_at > created_at
      );
  end if;
  if not exists (
    select 1
    from pg_catalog.pg_constraint
    where conname = 'resume_upload_sessions_quarantine_path_check'
      and conrelid = 'public.resume_upload_sessions'::pg_catalog.regclass
  ) then
    alter table public.resume_upload_sessions
      add constraint resume_upload_sessions_quarantine_path_check check (
        object_path ~* '^quarantine/[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}/[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}[.]upload$'
        and split_part(object_path, '/', 2) = id::text
        and split_part(split_part(object_path, '/', 3), '.', 1) = file_id::text
      );
  end if;
end
$$;

create table if not exists public.account_deletion_tombstones (
  user_id text primary key check (
    char_length(user_id) between 1 and 256
    and user_id = btrim(user_id)
    and user_id !~ '[[:cntrl:]]'
  ),
  status text not null default 'cleanup_pending' check (
    status in ('cleanup_pending', 'identity_pending', 'identity_deleted')
  ),
  identity_deleted_at timestamptz,
  expires_at timestamptz not null default (now() + interval '30 days'),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint account_deletion_tombstones_time_check check (
    expires_at > created_at
    and updated_at >= created_at
    and (identity_deleted_at is null or identity_deleted_at >= created_at)
    and (status <> 'identity_deleted' or identity_deleted_at is not null)
  )
);

create table if not exists public.completed_account_deletion_markers (
  identity_hash text primary key check (identity_hash ~ '^[0-9a-f]{64}$'),
  completed_at timestamptz not null default now(),
  expires_at timestamptz not null default (now() + interval '30 days'),
  constraint completed_account_deletion_markers_time_check check (
    expires_at > completed_at
  )
);

-- Migrate markers created by the earlier draft without retaining the raw
-- Clerk identity once durable cleanup has completed.
insert into public.completed_account_deletion_markers (
  identity_hash,
  completed_at,
  expires_at
)
select
  pg_catalog.encode(
    pg_catalog.sha256(pg_catalog.convert_to(user_id, 'UTF8')),
    'hex'
  ),
  coalesce(identity_deleted_at, updated_at),
  greatest(expires_at, coalesce(identity_deleted_at, updated_at) + interval '1 second')
from public.account_deletion_tombstones
where status = 'completed'
on conflict (identity_hash) do update
set completed_at = least(
      public.completed_account_deletion_markers.completed_at,
      excluded.completed_at
    ),
    expires_at = greatest(
      public.completed_account_deletion_markers.expires_at,
      excluded.expires_at
    );

delete from public.account_deletion_tombstones
where status = 'completed';

alter table public.account_deletion_tombstones
  drop constraint if exists account_deletion_tombstones_status_check,
  drop constraint if exists account_deletion_tombstones_time_check;

alter table public.account_deletion_tombstones
  add constraint account_deletion_tombstones_status_check check (
    status in ('cleanup_pending', 'identity_pending', 'identity_deleted')
  ),
  add constraint account_deletion_tombstones_time_check check (
    expires_at > created_at
    and updated_at >= created_at
    and (identity_deleted_at is null or identity_deleted_at >= created_at)
    and (status <> 'identity_deleted' or identity_deleted_at is not null)
  );

create index if not exists account_deletion_tombstones_status_idx
  on public.account_deletion_tombstones (status, updated_at, user_id);
create index if not exists completed_account_deletion_markers_expiry_idx
  on public.completed_account_deletion_markers (expires_at, identity_hash);

alter table public.account_deletion_tombstones enable row level security;
alter table public.completed_account_deletion_markers enable row level security;
revoke all on table public.account_deletion_tombstones from public, anon, authenticated;
revoke all on table public.completed_account_deletion_markers from public, anon, authenticated;
grant select, insert, update, delete on table public.account_deletion_tombstones to service_role;
grant select, insert, update, delete on table public.completed_account_deletion_markers to service_role;

create or replace function public.guard_app_user_deletion_tombstone()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  protected_state_change boolean := tg_op = 'INSERT';
begin
  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended(new.id, 20260723)
  );
  if tg_op = 'UPDATE' then
    protected_state_change :=
      new.account_status is distinct from old.account_status
      or new.account_deletion_started_at
        is distinct from old.account_deletion_started_at;
  end if;
  if new.account_deletion_started_at is not null and new.account_status <> 'deactivated' then
    raise exception 'ACCOUNT_DELETION_LOCK_REQUIRES_DEACTIVATION'
      using errcode = '23514';
  end if;
  if protected_state_change
    and not (
      tg_op = 'UPDATE'
      and new.account_status = 'deactivated'
      and new.account_deletion_started_at is not null
    )
    and exists (
    select 1
    from public.account_deletion_tombstones
    where user_id = new.id
  ) then
    raise exception 'ACCOUNT_DELETION_IN_PROGRESS'
      using errcode = '23514';
  end if;
  if protected_state_change and exists (
    select 1
    from public.completed_account_deletion_markers
    where identity_hash = pg_catalog.encode(
        pg_catalog.sha256(pg_catalog.convert_to(new.id, 'UTF8')),
        'hex'
      )
      and expires_at > statement_timestamp()
  ) then
    raise exception 'ACCOUNT_DELETION_IN_PROGRESS'
      using errcode = '23514';
  end if;
  return new;
end;
$$;

revoke all on function public.guard_app_user_deletion_tombstone()
  from public, anon, authenticated;
grant execute on function public.guard_app_user_deletion_tombstone()
  to service_role;

drop trigger if exists app_users_deletion_tombstone_guard on public.app_users;
create trigger app_users_deletion_tombstone_guard
before insert or update of account_status, account_deletion_started_at
on public.app_users
for each row execute function public.guard_app_user_deletion_tombstone();

-- Repair rows produced by the earlier non-atomic draft before the finalizer
-- sees them. The trigger allows only this move toward the deletion state.
update public.app_users as app_user
   set account_status = 'deactivated',
       account_deletion_started_at = coalesce(
         app_user.account_deletion_started_at,
         statement_timestamp()
       ),
       account_deletion_previous_status = coalesce(
         app_user.account_deletion_previous_status,
         app_user.account_status
       ),
       updated_at = statement_timestamp()
  from public.account_deletion_tombstones as tombstone
 where tombstone.user_id = app_user.id
   and (
     app_user.account_status <> 'deactivated'
     or app_user.account_deletion_started_at is null
   );

create or replace function public.reserve_account_deletion(p_user_id text)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  deletion_status text;
  existing_status text;
  existing_previous_status text;
  computed_identity_hash text;
begin
  if p_user_id is null
    or char_length(p_user_id) not between 1 and 256
    or p_user_id <> btrim(p_user_id)
    or p_user_id ~ '[[:cntrl:]]' then
    raise exception 'INVALID_ACCOUNT_DELETION_IDENTITY'
      using errcode = '22023';
  end if;

  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended(p_user_id, 20260723)
  );
  computed_identity_hash := pg_catalog.encode(
    pg_catalog.sha256(pg_catalog.convert_to(p_user_id, 'UTF8')),
    'hex'
  );

  if exists (
    select 1
    from public.completed_account_deletion_markers
    where identity_hash = computed_identity_hash
      and expires_at > statement_timestamp()
  ) then
    return 'completed';
  end if;

  select account_status, account_deletion_previous_status
    into existing_status, existing_previous_status
    from public.app_users
    where id = p_user_id
    for update;
  if found then
    update public.app_users
       set account_status = 'deactivated',
           account_deletion_started_at = coalesce(
             account_deletion_started_at,
             statement_timestamp()
           ),
           account_deletion_previous_status = coalesce(
             account_deletion_previous_status,
             existing_previous_status,
             existing_status
           ),
           updated_at = statement_timestamp()
     where id = p_user_id;
  end if;

  select status
    into deletion_status
    from public.account_deletion_tombstones
    where user_id = p_user_id
    for update;
  if found then
    return deletion_status;
  end if;

  insert into public.account_deletion_tombstones (
    user_id,
    status,
    identity_deleted_at,
    expires_at,
    updated_at
  )
  values (
    p_user_id,
    'cleanup_pending',
    null,
    statement_timestamp() + interval '30 days',
    statement_timestamp()
  );
  return 'cleanup_pending';
end;
$$;

revoke all on function public.reserve_account_deletion(text)
  from public, anon, authenticated;
grant execute on function public.reserve_account_deletion(text)
  to service_role;

create or replace function public._redact_account_deletion_audit_jsonb(
  p_value jsonb,
  p_user_id text
)
returns jsonb
language plpgsql
immutable
strict
parallel safe
security invoker
set search_path = ''
as $$
declare
  redacted_value jsonb;
begin
  case pg_catalog.jsonb_typeof(p_value)
    when 'string' then
      return pg_catalog.to_jsonb(
        pg_catalog.replace(p_value #>> '{}', p_user_id, '[deleted-account]')
      );
    when 'array' then
      select coalesce(
        pg_catalog.jsonb_agg(
          public._redact_account_deletion_audit_jsonb(item.value, p_user_id)
          order by item.ordinality
        ),
        '[]'::jsonb
      )
        into redacted_value
        from pg_catalog.jsonb_array_elements(p_value)
          with ordinality as item(value, ordinality);
    when 'object' then
      select coalesce(
        pg_catalog.jsonb_object_agg(
          pg_catalog.replace(entry.key, p_user_id, '[deleted-account]'),
          public._redact_account_deletion_audit_jsonb(entry.value, p_user_id)
        ),
        '{}'::jsonb
      )
        into redacted_value
        from pg_catalog.jsonb_each(p_value) as entry(key, value);
    else
      return p_value;
  end case;
  return redacted_value;
end;
$$;

revoke all on function public._redact_account_deletion_audit_jsonb(jsonb, text)
  from public, anon, authenticated, service_role;

create or replace function public._redact_admin_audit_archive_jsonb(
  p_value jsonb
)
returns jsonb
language plpgsql
immutable
strict
parallel safe
security invoker
set search_path = ''
as $$
declare
  redacted_value jsonb;
begin
  case pg_catalog.jsonb_typeof(p_value)
    when 'array' then
      select coalesce(
        pg_catalog.jsonb_agg(
          public._redact_admin_audit_archive_jsonb(item.value)
          order by item.ordinality
        ),
        '[]'::jsonb
      )
        into redacted_value
        from pg_catalog.jsonb_array_elements(p_value)
          with ordinality as item(value, ordinality);
    when 'object' then
      select coalesce(
        pg_catalog.jsonb_object_agg(
          entry.key,
          case
            when entry.key ~*
              '(secret|password|token|authorization|signature|api[_-]?key|private[_-]?key)'
              then pg_catalog.to_jsonb('[REDACTED]'::text)
            else public._redact_admin_audit_archive_jsonb(entry.value)
          end
        ),
        '{}'::jsonb
      )
        into redacted_value
        from pg_catalog.jsonb_each(p_value) as entry(key, value);
    else
      return p_value;
  end case;
  return redacted_value;
end;
$$;

revoke all on function public._redact_admin_audit_archive_jsonb(jsonb)
  from public, anon, authenticated, service_role;

create or replace function public.archive_expired_admin_audit_logs(
  p_archived_by text,
  p_cutoff timestamptz,
  p_limit integer default 1000
)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  candidate_log_ids uuid[];
  locked_log_ids uuid[];
  identity_value text;
  effective_archived_by text;
  archived_count integer := 0;
begin
  if p_archived_by is null
    or char_length(p_archived_by) not between 1 and 256
    or p_archived_by <> btrim(p_archived_by)
    or p_archived_by ~ '[[:cntrl:]]' then
    raise exception 'INVALID_AUDIT_ARCHIVE_ACTOR'
      using errcode = '22023';
  end if;
  if p_cutoff is null or p_cutoff >= statement_timestamp() then
    raise exception 'INVALID_AUDIT_ARCHIVE_CUTOFF'
      using errcode = '22023';
  end if;
  if p_limit is null or p_limit not between 1 and 1000 then
    raise exception 'INVALID_AUDIT_ARCHIVE_LIMIT'
      using errcode = '22023';
  end if;

  -- Account deletion and archive movement must never observe each other's
  -- half-finished state. This global lock is always acquired before user and
  -- row locks, preventing global/row lock inversion.
  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended(
      'talentlaunch.admin_audit_archive',
      20260723
    )
  );

  select coalesce(
    pg_catalog.array_agg(
      candidate.id
      order by candidate.created_at, candidate.id
    ),
    array[]::uuid[]
  )
    into candidate_log_ids
    from (
      select audit_log.id, audit_log.created_at
        from public.admin_audit_logs as audit_log
       where audit_log.created_at < p_cutoff
       order by audit_log.created_at, audit_log.id
       limit p_limit
    ) as candidate;
  if pg_catalog.cardinality(candidate_log_ids) = 0 then
    return 0;
  end if;

  -- Match account deletion's per-user lock and acquire every identity in a
  -- stable order before taking audit-row locks.
  for identity_value in
    select distinct identities.user_id collate "C" as user_id
      from (
        select p_archived_by as user_id
        union all
        select audit_log.admin_user_id
          from public.admin_audit_logs as audit_log
         where audit_log.id = any(candidate_log_ids)
        union all
        select audit_log.affected_user_id
          from public.admin_audit_logs as audit_log
         where audit_log.id = any(candidate_log_ids)
        union all
        select audit_log.target_id
          from public.admin_audit_logs as audit_log
         where audit_log.id = any(candidate_log_ids)
           and (
             exists (
               select 1
                 from public.app_users as app_user
                where app_user.id = audit_log.target_id
             )
             or exists (
               select 1
                 from public.account_deletion_tombstones as tombstone
                where tombstone.user_id = audit_log.target_id
             )
           )
      ) as identities
     where identities.user_id is not null
     order by user_id
  loop
    perform pg_catalog.pg_advisory_xact_lock(
      pg_catalog.hashtextextended(identity_value, 20260723)
    );
  end loop;

  select coalesce(
    pg_catalog.array_agg(
      locked_log.id
      order by locked_log.created_at, locked_log.id
    ),
    array[]::uuid[]
  )
    into locked_log_ids
    from (
      select audit_log.id, audit_log.created_at
        from public.admin_audit_logs as audit_log
       where audit_log.id = any(candidate_log_ids)
         and audit_log.created_at < p_cutoff
       order by audit_log.created_at, audit_log.id
       for update skip locked
    ) as locked_log;
  if pg_catalog.cardinality(locked_log_ids) = 0 then
    return 0;
  end if;

  select case
      when exists (
        select 1
          from public.app_users as app_user
         where app_user.id = p_archived_by
           and app_user.account_status = 'active'
           and app_user.account_deletion_started_at is null
           and not exists (
             select 1
               from public.account_deletion_tombstones as tombstone
              where tombstone.user_id = p_archived_by
           )
      ) then p_archived_by
      else null
    end
    into effective_archived_by;

  insert into public.admin_audit_archives (
    original_log_id,
    payload,
    original_created_at,
    archived_by
  )
  select audit_log.id,
         public._redact_admin_audit_archive_jsonb(
           pg_catalog.to_jsonb(audit_log)
         ),
         audit_log.created_at,
         effective_archived_by
    from public.admin_audit_logs as audit_log
   where audit_log.id = any(locked_log_ids)
  on conflict (original_log_id) do nothing;

  with deleted as (
    delete from public.admin_audit_logs as audit_log
     where audit_log.id = any(locked_log_ids)
       and exists (
         select 1
           from public.admin_audit_archives as archive
          where archive.original_log_id = audit_log.id
       )
    returning audit_log.id
  )
  select pg_catalog.count(*)::integer
    into archived_count
    from deleted;
  return archived_count;
end;
$$;

revoke all on function public.archive_expired_admin_audit_logs(
  text,
  timestamptz,
  integer
)
  from public, anon, authenticated, service_role;
grant execute on function public.archive_expired_admin_audit_logs(
  text,
  timestamptz,
  integer
)
  to service_role;

-- Older AI orchestration tables stored Clerk identities as unconstrained text.
-- Install FK serialization for delayed attempts and configuration writes,
-- repair legacy orphans, and then validate the new constraints.
do $$
declare
  target record;
  relation_oid oid;
begin
  for target in
    select *
      from (
        values
          (
            'ai_request_logs',
            'user_id',
            'ai_request_logs_user_id_app_users_fk'
          ),
          (
            'ai_providers',
            'updated_by',
            'ai_providers_updated_by_app_users_fk'
          ),
          (
            'ai_provider_keys',
            'updated_by',
            'ai_provider_keys_updated_by_app_users_fk'
          ),
          (
            'ai_models',
            'updated_by',
            'ai_models_updated_by_app_users_fk'
          ),
          (
            'ai_feature_routes',
            'updated_by',
            'ai_feature_routes_updated_by_app_users_fk'
          )
      ) as targets(table_name, column_name, constraint_name)
  loop
    relation_oid := pg_catalog.to_regclass(
      pg_catalog.format('public.%I', target.table_name)
    );
    if relation_oid is null then
      continue;
    end if;

    if not exists (
      select 1
        from pg_catalog.pg_constraint as constraint_row
       where constraint_row.conrelid = relation_oid
         and constraint_row.conname = target.constraint_name
    ) then
      execute pg_catalog.format(
        'alter table public.%I '
        || 'add constraint %I '
        || 'foreign key (%I) references public.app_users(id) '
        || 'on delete set null not valid',
        target.table_name,
        target.constraint_name,
        target.column_name
      );
    end if;

    -- NOT VALID still enforces all new writes. Install it before repairing
    -- legacy rows so concurrent attempts cannot create another orphan.
    execute pg_catalog.format(
      'update public.%I as source '
      || 'set %I = null '
      || 'where source.%I is not null '
      || 'and not exists ('
      || 'select 1 from public.app_users as app_user '
      || 'where app_user.id = source.%I'
      || ')',
      target.table_name,
      target.column_name,
      target.column_name,
      target.column_name
    );

    execute pg_catalog.format(
      'alter table public.%I validate constraint %I',
      target.table_name,
      target.constraint_name
    );
  end loop;
end
$$;

create or replace function public.guard_admin_audit_log_update()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
declare
  deletion_user_id text := nullif(
    pg_catalog.current_setting(
      'talentlaunch.account_deletion_audit_user',
      true
    ),
    ''
  );
  anonymizer_owner text;
  expected_row jsonb;
begin
  select pg_catalog.pg_get_userbyid(routine.proowner)
    into anonymizer_owner
    from pg_catalog.pg_proc as routine
    where routine.oid = pg_catalog.to_regprocedure(
      'public.anonymize_account_deletion_audit_ledgers(text)'
    );

  if deletion_user_id is not null
    and current_user = anonymizer_owner then
    expected_row := pg_catalog.to_jsonb(old) || pg_catalog.jsonb_build_object(
      'admin_user_id',
        case when old.admin_user_id = deletion_user_id then null else old.admin_user_id end,
      'affected_user_id',
        case when old.affected_user_id = deletion_user_id then null else old.affected_user_id end,
      'action',
        pg_catalog.replace(old.action, deletion_user_id, '[deleted-account]'),
      'target_type',
        pg_catalog.replace(old.target_type, deletion_user_id, '[deleted-account]'),
      'target_id',
        case
          when old.target_id = deletion_user_id then null
          else pg_catalog.replace(old.target_id, deletion_user_id, '[deleted-account]')
        end,
      'module',
        pg_catalog.replace(old.module, deletion_user_id, '[deleted-account]'),
      'reason',
        pg_catalog.replace(old.reason, deletion_user_id, '[deleted-account]'),
      'previous_value',
        public._redact_account_deletion_audit_jsonb(old.previous_value, deletion_user_id),
      'new_value',
        public._redact_account_deletion_audit_jsonb(old.new_value, deletion_user_id),
      'ip_address',
        pg_catalog.replace(old.ip_address, deletion_user_id, '[deleted-account]'),
      'user_agent',
        pg_catalog.replace(old.user_agent, deletion_user_id, '[deleted-account]'),
      'browser',
        pg_catalog.replace(old.browser, deletion_user_id, '[deleted-account]'),
      'device',
        pg_catalog.replace(old.device, deletion_user_id, '[deleted-account]'),
      'session_id',
        pg_catalog.replace(old.session_id, deletion_user_id, '[deleted-account]'),
      'request_id',
        pg_catalog.replace(old.request_id, deletion_user_id, '[deleted-account]'),
      'feature',
        pg_catalog.replace(old.feature, deletion_user_id, '[deleted-account]'),
      'metadata',
        public._redact_account_deletion_audit_jsonb(old.metadata, deletion_user_id)
    );
    if pg_catalog.to_jsonb(new) = expected_row
      and pg_catalog.to_jsonb(new) is distinct from pg_catalog.to_jsonb(old) then
      return new;
    end if;
  end if;

  raise exception 'AUDIT_LOG_IMMUTABLE' using errcode = '55000';
end;
$$;

revoke all on function public.guard_admin_audit_log_update()
  from public, anon, authenticated, service_role;

create or replace function public.guard_admin_audit_archive_update()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
declare
  deletion_user_id text := nullif(
    pg_catalog.current_setting(
      'talentlaunch.account_deletion_audit_user',
      true
    ),
    ''
  );
  anonymizer_owner text;
  old_row jsonb := pg_catalog.to_jsonb(old);
  expected_row jsonb;
begin
  select pg_catalog.pg_get_userbyid(routine.proowner)
    into anonymizer_owner
    from pg_catalog.pg_proc as routine
    where routine.oid = pg_catalog.to_regprocedure(
      'public.anonymize_account_deletion_audit_ledgers(text)'
    );

  if deletion_user_id is not null
    and current_user = anonymizer_owner then
    expected_row := old_row || pg_catalog.jsonb_build_object(
      'archived_by',
        case
          when old_row->>'archived_by' = deletion_user_id then null
          else old_row->'archived_by'
        end,
      'payload',
        public._redact_account_deletion_audit_jsonb(
          old_row->'payload',
          deletion_user_id
        )
    );
    if pg_catalog.to_jsonb(new) = expected_row
      and pg_catalog.to_jsonb(new) is distinct from old_row then
      return new;
    end if;
  end if;

  raise exception 'AUDIT_ARCHIVE_IMMUTABLE' using errcode = '55000';
end;
$$;

revoke all on function public.guard_admin_audit_archive_update()
  from public, anon, authenticated, service_role;

create or replace function public.guard_recruiter_decision_log_update()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
declare
  deletion_user_id text := nullif(
    pg_catalog.current_setting(
      'talentlaunch.account_deletion_audit_user',
      true
    ),
    ''
  );
  anonymizer_owner text;
  old_row jsonb := pg_catalog.to_jsonb(old);
  expected_row jsonb;
  candidate_belongs_to_user boolean := false;
begin
  select pg_catalog.pg_get_userbyid(routine.proowner)
    into anonymizer_owner
    from pg_catalog.pg_proc as routine
    where routine.oid = pg_catalog.to_regprocedure(
      'public.anonymize_account_deletion_audit_ledgers(text)'
    );

  if deletion_user_id is not null
    and current_user = anonymizer_owner then
    if old_row->>'candidate_id' is not null
      and pg_catalog.to_regclass('public.recruiter_candidates') is not null then
      select exists (
        select 1
          from public.recruiter_candidates as candidate
         where candidate.id = (old_row->>'candidate_id')::uuid
           and candidate.candidate_user_id = deletion_user_id
      )
        into candidate_belongs_to_user;
    end if;

    expected_row := old_row || pg_catalog.jsonb_build_object(
      'candidate_id',
        case
          when candidate_belongs_to_user then null
          else old_row->'candidate_id'
        end,
      'actor_user_id',
        case
          when old_row->>'actor_user_id' = deletion_user_id then null
          else old_row->'actor_user_id'
        end,
      'action',
        pg_catalog.replace(
          old_row->>'action',
          deletion_user_id,
          '[deleted-account]'
        ),
      'previous_value',
        public._redact_account_deletion_audit_jsonb(
          old_row->'previous_value',
          deletion_user_id
        ),
      'new_value',
        public._redact_account_deletion_audit_jsonb(
          old_row->'new_value',
          deletion_user_id
        ),
      'reason',
        pg_catalog.replace(
          old_row->>'reason',
          deletion_user_id,
          '[deleted-account]'
        )
    );
    if pg_catalog.to_jsonb(new) = expected_row
      and pg_catalog.to_jsonb(new) is distinct from old_row then
      return new;
    end if;
  end if;

  raise exception 'RECRUITER_LEDGER_IMMUTABLE' using errcode = '55000';
end;
$$;

revoke all on function public.guard_recruiter_decision_log_update()
  from public, anon, authenticated, service_role;

create or replace function public.guard_recruiter_access_audit_update()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
declare
  deletion_user_id text := nullif(
    pg_catalog.current_setting(
      'talentlaunch.account_deletion_audit_user',
      true
    ),
    ''
  );
  anonymizer_owner text;
  old_row jsonb := pg_catalog.to_jsonb(old);
  expected_row jsonb;
begin
  select pg_catalog.pg_get_userbyid(routine.proowner)
    into anonymizer_owner
    from pg_catalog.pg_proc as routine
    where routine.oid = pg_catalog.to_regprocedure(
      'public.anonymize_account_deletion_audit_ledgers(text)'
    );

  if deletion_user_id is not null
    and current_user = anonymizer_owner then
    expected_row := old_row || pg_catalog.jsonb_build_object(
      'candidate_user_id',
        case
          when old_row->>'candidate_user_id' = deletion_user_id then null
          else old_row->'candidate_user_id'
        end,
      'actor_user_id',
        case
          when old_row->>'actor_user_id' = deletion_user_id then null
          else old_row->'actor_user_id'
        end,
      'action',
        pg_catalog.replace(
          old_row->>'action',
          deletion_user_id,
          '[deleted-account]'
        ),
      'resource_type',
        pg_catalog.replace(
          old_row->>'resource_type',
          deletion_user_id,
          '[deleted-account]'
        ),
      'resource_id',
        case
          when old_row->>'resource_id' = deletion_user_id then null
          else pg_catalog.replace(
            old_row->>'resource_id',
            deletion_user_id,
            '[deleted-account]'
          )
        end,
      'scopes',
        public._redact_account_deletion_audit_jsonb(
          old_row->'scopes',
          deletion_user_id
        ),
      'metadata',
        public._redact_account_deletion_audit_jsonb(
          old_row->'metadata',
          deletion_user_id
        )
    );
    if pg_catalog.to_jsonb(new) = expected_row
      and pg_catalog.to_jsonb(new) is distinct from old_row then
      return new;
    end if;
  end if;

  raise exception 'RECRUITER_LEDGER_IMMUTABLE' using errcode = '55000';
end;
$$;

revoke all on function public.guard_recruiter_access_audit_update()
  from public, anon, authenticated, service_role;

create or replace function public.guard_enterprise_audit_log_update()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
declare
  deletion_user_id text := nullif(
    pg_catalog.current_setting(
      'talentlaunch.account_deletion_audit_user',
      true
    ),
    ''
  );
  anonymizer_owner text;
  old_row jsonb := pg_catalog.to_jsonb(old);
  expected_row jsonb;
begin
  select pg_catalog.pg_get_userbyid(routine.proowner)
    into anonymizer_owner
    from pg_catalog.pg_proc as routine
    where routine.oid = pg_catalog.to_regprocedure(
      'public.anonymize_account_deletion_audit_ledgers(text)'
    );

  if deletion_user_id is not null
    and current_user = anonymizer_owner then
    expected_row := old_row || pg_catalog.jsonb_build_object(
      'actor_user_id',
        case
          when old_row->>'actor_user_id' = deletion_user_id then null
          else old_row->'actor_user_id'
        end,
      'action',
        pg_catalog.replace(
          old_row->>'action',
          deletion_user_id,
          '[deleted-account]'
        ),
      'resource_type',
        pg_catalog.replace(
          old_row->>'resource_type',
          deletion_user_id,
          '[deleted-account]'
        ),
      'resource_id',
        case
          when old_row->>'resource_id' = deletion_user_id then null
          else pg_catalog.replace(
            old_row->>'resource_id',
            deletion_user_id,
            '[deleted-account]'
          )
        end,
      'previous_value',
        public._redact_account_deletion_audit_jsonb(
          old_row->'previous_value',
          deletion_user_id
        ),
      'new_value',
        public._redact_account_deletion_audit_jsonb(
          old_row->'new_value',
          deletion_user_id
        ),
      'metadata',
        public._redact_account_deletion_audit_jsonb(
          old_row->'metadata',
          deletion_user_id
        )
    );
    if pg_catalog.to_jsonb(new) = expected_row
      and pg_catalog.to_jsonb(new) is distinct from old_row then
      return new;
    end if;
  end if;

  raise exception 'ENTERPRISE_AUDIT_LOG_IMMUTABLE'
    using errcode = '55000';
end;
$$;

revoke all on function public.guard_enterprise_audit_log_update()
  from public, anon, authenticated, service_role;

drop trigger if exists admin_audit_logs_immutable on public.admin_audit_logs;
create trigger admin_audit_logs_immutable
before update on public.admin_audit_logs
for each row execute function public.guard_admin_audit_log_update();

do $$
begin
  if pg_catalog.to_regclass('public.admin_audit_archives') is not null then
    execute 'drop trigger if exists admin_audit_archives_immutable '
      || 'on public.admin_audit_archives';
    execute 'create trigger admin_audit_archives_immutable '
      || 'before update on public.admin_audit_archives '
      || 'for each row execute function '
      || 'public.guard_admin_audit_archive_update()';
    execute 'revoke insert, update, delete '
      || 'on table public.admin_audit_archives from service_role';
    execute 'grant select '
      || 'on table public.admin_audit_archives to service_role';
  end if;
  if pg_catalog.to_regclass('public.recruiter_decision_logs') is not null then
    execute 'drop trigger if exists recruiter_decision_immutable '
      || 'on public.recruiter_decision_logs';
    execute 'create trigger recruiter_decision_immutable '
      || 'before update on public.recruiter_decision_logs '
      || 'for each row execute function '
      || 'public.guard_recruiter_decision_log_update()';
  end if;
  if pg_catalog.to_regclass('public.recruiter_access_audit') is not null then
    execute 'drop trigger if exists recruiter_access_immutable '
      || 'on public.recruiter_access_audit';
    execute 'create trigger recruiter_access_immutable '
      || 'before update on public.recruiter_access_audit '
      || 'for each row execute function '
      || 'public.guard_recruiter_access_audit_update()';
  end if;
  if pg_catalog.to_regclass('public.enterprise_audit_logs') is not null then
    execute 'drop trigger if exists enterprise_audit_log_immutable '
      || 'on public.enterprise_audit_logs';
    execute 'create trigger enterprise_audit_log_immutable '
      || 'before update on public.enterprise_audit_logs '
      || 'for each row execute function '
      || 'public.guard_enterprise_audit_log_update()';
  end if;
end
$$;

create or replace function public.anonymize_account_deletion_audit_ledgers(
  p_user_id text
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if p_user_id is null
    or char_length(p_user_id) not between 1 and 256
    or p_user_id <> btrim(p_user_id)
    or p_user_id ~ '[[:cntrl:]]' then
    raise exception 'INVALID_ACCOUNT_DELETION_IDENTITY'
      using errcode = '22023';
  end if;

  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended(
      'talentlaunch.admin_audit_archive',
      20260723
    )
  );
  perform pg_catalog.set_config(
    'talentlaunch.account_deletion_audit_user',
    p_user_id,
    true
  );
  update public.admin_audit_logs
     set admin_user_id = case
           when admin_user_id = p_user_id then null
           else admin_user_id
         end,
         affected_user_id = case
           when affected_user_id = p_user_id then null
           else affected_user_id
         end,
         action = pg_catalog.replace(action, p_user_id, '[deleted-account]'),
         target_type = pg_catalog.replace(
           target_type,
           p_user_id,
           '[deleted-account]'
         ),
         target_id = case
           when target_id = p_user_id then null
           else pg_catalog.replace(target_id, p_user_id, '[deleted-account]')
         end,
         module = pg_catalog.replace(module, p_user_id, '[deleted-account]'),
         reason = pg_catalog.replace(reason, p_user_id, '[deleted-account]'),
         previous_value = public._redact_account_deletion_audit_jsonb(
           previous_value,
           p_user_id
         ),
         new_value = public._redact_account_deletion_audit_jsonb(
           new_value,
           p_user_id
         ),
         ip_address = pg_catalog.replace(
           ip_address,
           p_user_id,
           '[deleted-account]'
         ),
         user_agent = pg_catalog.replace(
           user_agent,
           p_user_id,
           '[deleted-account]'
         ),
         browser = pg_catalog.replace(browser, p_user_id, '[deleted-account]'),
         device = pg_catalog.replace(device, p_user_id, '[deleted-account]'),
         session_id = pg_catalog.replace(
           session_id,
           p_user_id,
           '[deleted-account]'
         ),
         request_id = pg_catalog.replace(
           request_id,
           p_user_id,
           '[deleted-account]'
         ),
         feature = pg_catalog.replace(feature, p_user_id, '[deleted-account]'),
         metadata = public._redact_account_deletion_audit_jsonb(
           metadata,
           p_user_id
         )
   where admin_user_id = p_user_id
      or affected_user_id = p_user_id
      or pg_catalog.strpos(coalesce(action, ''), p_user_id) > 0
      or pg_catalog.strpos(coalesce(target_type, ''), p_user_id) > 0
      or pg_catalog.strpos(coalesce(target_id, ''), p_user_id) > 0
      or pg_catalog.strpos(coalesce(module, ''), p_user_id) > 0
      or pg_catalog.strpos(coalesce(reason, ''), p_user_id) > 0
      or pg_catalog.strpos(coalesce(previous_value::text, ''), p_user_id) > 0
      or pg_catalog.strpos(coalesce(new_value::text, ''), p_user_id) > 0
      or pg_catalog.strpos(coalesce(ip_address, ''), p_user_id) > 0
      or pg_catalog.strpos(coalesce(user_agent, ''), p_user_id) > 0
      or pg_catalog.strpos(coalesce(browser, ''), p_user_id) > 0
      or pg_catalog.strpos(coalesce(device, ''), p_user_id) > 0
      or pg_catalog.strpos(coalesce(session_id, ''), p_user_id) > 0
      or pg_catalog.strpos(coalesce(request_id, ''), p_user_id) > 0
      or pg_catalog.strpos(coalesce(feature, ''), p_user_id) > 0
      or pg_catalog.strpos(metadata::text, p_user_id) > 0;

  if pg_catalog.to_regclass('public.admin_audit_archives') is not null then
    execute $redact_admin_audit_archives$
      update public.admin_audit_archives as archive
         set archived_by = case
               when archive.archived_by = $1 then null
               else archive.archived_by
             end,
             payload = public._redact_account_deletion_audit_jsonb(
               archive.payload,
               $1
             )
       where archive.archived_by = $1
          or pg_catalog.strpos(archive.payload::text, $1) > 0
    $redact_admin_audit_archives$ using p_user_id;
  end if;

  if pg_catalog.to_regclass('public.recruiter_decision_logs') is not null
    and pg_catalog.to_regclass('public.recruiter_candidates') is not null then
    execute $redact_recruiter_decisions$
      update public.recruiter_decision_logs as decision
         set candidate_id = case
               when exists (
                 select 1
                   from public.recruiter_candidates as candidate
                  where candidate.id = decision.candidate_id
                    and candidate.candidate_user_id = $1
               ) then null
               else decision.candidate_id
             end,
             actor_user_id = case
               when decision.actor_user_id = $1 then null
               else decision.actor_user_id
             end,
             action = pg_catalog.replace(
               decision.action,
               $1,
               '[deleted-account]'
             ),
             previous_value =
               public._redact_account_deletion_audit_jsonb(
                 decision.previous_value,
                 $1
               ),
             new_value = public._redact_account_deletion_audit_jsonb(
               decision.new_value,
               $1
             ),
             reason = pg_catalog.replace(
               decision.reason,
               $1,
               '[deleted-account]'
             )
       where decision.actor_user_id = $1
          or exists (
            select 1
              from public.recruiter_candidates as candidate
             where candidate.id = decision.candidate_id
               and candidate.candidate_user_id = $1
          )
          or pg_catalog.strpos(coalesce(decision.action, ''), $1) > 0
          or pg_catalog.strpos(
            coalesce(decision.previous_value::text, ''),
            $1
          ) > 0
          or pg_catalog.strpos(
            coalesce(decision.new_value::text, ''),
            $1
          ) > 0
          or pg_catalog.strpos(coalesce(decision.reason, ''), $1) > 0
    $redact_recruiter_decisions$ using p_user_id;
  end if;

  if pg_catalog.to_regclass('public.recruiter_access_audit') is not null then
    execute $redact_recruiter_access$
      update public.recruiter_access_audit as access_log
         set candidate_user_id = case
               when access_log.candidate_user_id = $1 then null
               else access_log.candidate_user_id
             end,
             actor_user_id = case
               when access_log.actor_user_id = $1 then null
               else access_log.actor_user_id
             end,
             action = pg_catalog.replace(
               access_log.action,
               $1,
               '[deleted-account]'
             ),
             resource_type = pg_catalog.replace(
               access_log.resource_type,
               $1,
               '[deleted-account]'
             ),
             resource_id = case
               when access_log.resource_id = $1 then null
               else pg_catalog.replace(
                 access_log.resource_id,
                 $1,
                 '[deleted-account]'
               )
             end,
             scopes = public._redact_account_deletion_audit_jsonb(
               access_log.scopes,
               $1
             ),
             metadata = public._redact_account_deletion_audit_jsonb(
               access_log.metadata,
               $1
             )
       where access_log.candidate_user_id = $1
          or access_log.actor_user_id = $1
          or pg_catalog.strpos(coalesce(access_log.action, ''), $1) > 0
          or pg_catalog.strpos(
            coalesce(access_log.resource_type, ''),
            $1
          ) > 0
          or pg_catalog.strpos(coalesce(access_log.resource_id, ''), $1) > 0
          or pg_catalog.strpos(access_log.scopes::text, $1) > 0
          or pg_catalog.strpos(access_log.metadata::text, $1) > 0
    $redact_recruiter_access$ using p_user_id;
  end if;

  if pg_catalog.to_regclass('public.enterprise_audit_logs') is not null then
    execute $redact_enterprise_audit_logs$
      update public.enterprise_audit_logs as audit_log
         set actor_user_id = case
               when audit_log.actor_user_id = $1 then null
               else audit_log.actor_user_id
             end,
             action = pg_catalog.replace(
               audit_log.action,
               $1,
               '[deleted-account]'
             ),
             resource_type = pg_catalog.replace(
               audit_log.resource_type,
               $1,
               '[deleted-account]'
             ),
             resource_id = case
               when audit_log.resource_id = $1 then null
               else pg_catalog.replace(
                 audit_log.resource_id,
                 $1,
                 '[deleted-account]'
               )
             end,
             previous_value =
               public._redact_account_deletion_audit_jsonb(
                 audit_log.previous_value,
                 $1
               ),
             new_value = public._redact_account_deletion_audit_jsonb(
               audit_log.new_value,
               $1
             ),
             metadata = public._redact_account_deletion_audit_jsonb(
               audit_log.metadata,
               $1
             )
       where audit_log.actor_user_id = $1
          or pg_catalog.strpos(coalesce(audit_log.action, ''), $1) > 0
          or pg_catalog.strpos(
            coalesce(audit_log.resource_type, ''),
            $1
          ) > 0
          or pg_catalog.strpos(coalesce(audit_log.resource_id, ''), $1) > 0
          or pg_catalog.strpos(
            coalesce(audit_log.previous_value::text, ''),
            $1
          ) > 0
          or pg_catalog.strpos(
            coalesce(audit_log.new_value::text, ''),
            $1
          ) > 0
          or pg_catalog.strpos(
            coalesce(audit_log.metadata::text, ''),
            $1
          ) > 0
    $redact_enterprise_audit_logs$ using p_user_id;
  end if;

  if pg_catalog.to_regclass('public.ai_request_logs') is not null then
    execute $redact_ai_request_logs$
      update public.ai_request_logs
         set user_id = null
       where user_id = $1
    $redact_ai_request_logs$ using p_user_id;
  end if;
  if pg_catalog.to_regclass('public.ai_providers') is not null then
    execute $redact_ai_providers$
      update public.ai_providers
         set updated_by = null
       where updated_by = $1
    $redact_ai_providers$ using p_user_id;
  end if;
  if pg_catalog.to_regclass('public.ai_provider_keys') is not null then
    execute $redact_ai_provider_keys$
      update public.ai_provider_keys
         set updated_by = null
       where updated_by = $1
    $redact_ai_provider_keys$ using p_user_id;
  end if;
  if pg_catalog.to_regclass('public.ai_models') is not null then
    execute $redact_ai_models$
      update public.ai_models
         set updated_by = null
       where updated_by = $1
    $redact_ai_models$ using p_user_id;
  end if;
  if pg_catalog.to_regclass('public.ai_feature_routes') is not null then
    execute $redact_ai_feature_routes$
      update public.ai_feature_routes
         set updated_by = null
       where updated_by = $1
    $redact_ai_feature_routes$ using p_user_id;
  end if;

  perform pg_catalog.set_config(
    'talentlaunch.account_deletion_audit_user',
    '',
    true
  );
end;
$$;

revoke all on function public.anonymize_account_deletion_audit_ledgers(text)
  from public, anon, authenticated, service_role;

create or replace function public.finalize_account_deletion(p_user_id text)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  deletion_status text;
  deleted_at_value timestamptz;
  computed_identity_hash text;
  locked_candidate_id text;
  locked_app_user_id text;
begin
  if p_user_id is null
    or char_length(p_user_id) not between 1 and 256
    or p_user_id <> btrim(p_user_id)
    or p_user_id ~ '[[:cntrl:]]' then
    raise exception 'INVALID_ACCOUNT_DELETION_IDENTITY'
      using errcode = '22023';
  end if;

  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended(
      'talentlaunch.admin_audit_archive',
      20260723
    )
  );
  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended(p_user_id, 20260723)
  );
  computed_identity_hash := pg_catalog.encode(
    pg_catalog.sha256(pg_catalog.convert_to(p_user_id, 'UTF8')),
    'hex'
  );

  select status, identity_deleted_at
    into deletion_status, deleted_at_value
    from public.account_deletion_tombstones
    where user_id = p_user_id
    for update;
  if not found then
    return exists (
      select 1
      from public.completed_account_deletion_markers
      where identity_hash = computed_identity_hash
        and expires_at > statement_timestamp()
    );
  end if;
  if deletion_status <> 'identity_deleted' then
    raise exception 'ACCOUNT_DELETION_IDENTITY_NOT_DELETED'
      using errcode = '55000';
  end if;

  -- Scheduled finalization may encounter a tombstone written by an older
  -- draft. Reassert the deletion lock before the quiescence/deletion gates.
  update public.app_users
     set account_deletion_previous_status = coalesce(
           account_deletion_previous_status,
           account_status
         ),
         account_status = 'deactivated',
         account_deletion_started_at = coalesce(
           account_deletion_started_at,
           statement_timestamp()
         ),
         updated_at = statement_timestamp()
   where id = p_user_id;

  if deleted_at_value is null
    or deleted_at_value > statement_timestamp() - interval '15 minutes' then
    return false;
  end if;

  -- Drain decision-ledger inserts that reference the user through candidate_id
  -- alone before the candidate cascade can remove their immutable history.
  if pg_catalog.to_regclass('public.recruiter_candidates') is not null then
    for locked_candidate_id in
      execute
        'select candidate.id::text '
        || 'from public.recruiter_candidates as candidate '
        || 'where candidate.candidate_user_id = $1 '
        || 'order by candidate.id '
        || 'for update'
      using p_user_id
    loop
      null;
    end loop;
  end if;

  -- FOR UPDATE conflicts with the KEY SHARE lock taken by FK inserts. It makes
  -- pre-existing audit/AI writes finish before the recursive scrub and forces
  -- later writes to observe the deleted principal instead of committing raw IDs.
  select app_user.id
    into locked_app_user_id
    from public.app_users as app_user
   where app_user.id = p_user_id
   for update;

  perform public.anonymize_account_deletion_audit_ledgers(p_user_id);

  delete from public.app_users
   where id = p_user_id
     and account_status = 'deactivated';
  if exists (select 1 from public.app_users where id = p_user_id) then
    raise exception 'ACCOUNT_DELETION_ACTIVE_ACCOUNT_BLOCKED'
      using errcode = '55000';
  end if;

  insert into public.completed_account_deletion_markers (
    identity_hash,
    completed_at,
    expires_at
  )
  values (
    computed_identity_hash,
    statement_timestamp(),
    statement_timestamp() + interval '30 days'
  )
  on conflict (identity_hash) do update
  set completed_at = excluded.completed_at,
      expires_at = excluded.expires_at;

  delete from public.account_deletion_tombstones
   where user_id = p_user_id
     and status = 'identity_deleted';
  return true;
end;
$$;

revoke all on function public.finalize_account_deletion(text)
  from public, anon, authenticated;
grant execute on function public.finalize_account_deletion(text)
  to service_role;

create or replace function public.guard_resume_upload_session_owner()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  owner_is_active boolean;
begin
  -- The row lock serializes session reservation with account deletion.
  select account_status = 'active'
      and account_deletion_started_at is null
      and not exists (
        select 1
        from public.account_deletion_tombstones
        where user_id = new.user_id
      )
      and not exists (
        select 1
        from public.completed_account_deletion_markers
        where identity_hash = pg_catalog.encode(
            pg_catalog.sha256(pg_catalog.convert_to(new.user_id, 'UTF8')),
            'hex'
          )
          and expires_at > statement_timestamp()
      )
    into owner_is_active
    from public.app_users
    where id = new.user_id
    for update;
  if owner_is_active is distinct from true then
    raise exception 'RESUME_UPLOAD_OWNER_UNAVAILABLE'
      using errcode = '23514';
  end if;
  return new;
end;
$$;

revoke all on function public.guard_resume_upload_session_owner()
  from public, anon, authenticated;
grant execute on function public.guard_resume_upload_session_owner()
  to service_role;

drop trigger if exists resume_upload_sessions_active_owner on public.resume_upload_sessions;
create trigger resume_upload_sessions_active_owner
before insert on public.resume_upload_sessions
for each row execute function public.guard_resume_upload_session_owner();

create table if not exists public.linkedin_upload_manifests (
  id uuid primary key default gen_random_uuid(),
  user_id text references public.app_users(id) on delete set null,
  owner_key text not null check (owner_key ~ '^[A-Za-z0-9_-]{43}$'),
  kind text not null check (kind in ('profile', 'profile_photo', 'banner')),
  bucket text not null check (
    bucket in (
      'linkedin-coach-archive-staging',
      'linkedin-coach-document-staging',
      'linkedin-coach-media-staging'
    )
  ),
  object_path text not null unique check (
    char_length(object_path) between 1 and 320
    and object_path !~ '[[:cntrl:]\\]'
    and object_path !~ '^/'
    and object_path ~ '^users/[A-Za-z0-9_-]{43}/(profile|profile_photo|banner)/[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}-upload\.(pdf|zip|png|jpg)$'
    and split_part(object_path, '/', 2) = owner_key
    and split_part(object_path, '/', 3) = kind
  ),
  original_filename text not null check (char_length(original_filename) between 1 and 180),
  safe_filename text not null check (
    char_length(safe_filename) between 1 and 120
    and safe_filename ~ '^[A-Za-z0-9][A-Za-z0-9._-]{0,119}$'
  ),
  expected_mime text not null,
  expected_bytes integer not null check (expected_bytes between 1 and 20971520),
  status text not null default 'pending' check (status in ('pending', 'consumed', 'cleanup_pending')),
  expires_at timestamptz not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  consumed_at timestamptz,
  constraint linkedin_upload_manifests_bucket_kind_mime_check check (
    (
      kind = 'profile'
      and (
        (
          bucket = 'linkedin-coach-document-staging'
          and expected_mime = 'application/pdf'
          and object_path ~ '\.pdf$'
        )
        or (
          bucket = 'linkedin-coach-archive-staging'
          and expected_mime in ('application/zip', 'application/x-zip-compressed')
          and object_path ~ '\.zip$'
        )
      )
    )
    or (
      kind in ('profile_photo', 'banner')
      and bucket = 'linkedin-coach-media-staging'
      and expected_mime in ('image/jpeg', 'image/png')
      and (
        (expected_mime = 'image/jpeg' and object_path ~ '\.jpg$')
        or (expected_mime = 'image/png' and object_path ~ '\.png$')
      )
    )
  ),
  constraint linkedin_upload_manifests_time_check check (
    expires_at > created_at
    and updated_at >= created_at
    and (consumed_at is null or consumed_at >= created_at)
    and (status <> 'consumed' or consumed_at is not null)
  )
);

create index if not exists linkedin_upload_manifests_user_idx
  on public.linkedin_upload_manifests (user_id, created_at desc, id desc);
create index if not exists linkedin_upload_manifests_status_idx
  on public.linkedin_upload_manifests (status, expires_at, id);
create index if not exists linkedin_upload_manifests_expiry_idx
  on public.linkedin_upload_manifests (expires_at, id);

alter table public.linkedin_upload_manifests enable row level security;
revoke all on table public.linkedin_upload_manifests from public, anon, authenticated;
grant select, insert, update, delete on table public.linkedin_upload_manifests to service_role;

create or replace function public.guard_linkedin_upload_manifest_owner()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  owner_is_active boolean;
begin
  -- The row lock serializes target issuance with account deactivation/deletion.
  select account_status = 'active'
      and account_deletion_started_at is null
      and not exists (
        select 1
        from public.account_deletion_tombstones
        where user_id = new.user_id
      )
      and not exists (
        select 1
        from public.completed_account_deletion_markers
        where identity_hash = pg_catalog.encode(
            pg_catalog.sha256(pg_catalog.convert_to(new.user_id, 'UTF8')),
            'hex'
          )
          and expires_at > statement_timestamp()
      )
    into owner_is_active
    from public.app_users
    where id = new.user_id
    for update;
  if owner_is_active is distinct from true then
    raise exception 'LinkedIn uploads are unavailable while the account is inactive'
      using errcode = '23514';
  end if;
  return new;
end;
$$;

revoke all on function public.guard_linkedin_upload_manifest_owner() from public, anon, authenticated;
grant execute on function public.guard_linkedin_upload_manifest_owner() to service_role;

drop trigger if exists linkedin_upload_manifests_active_owner on public.linkedin_upload_manifests;
create trigger linkedin_upload_manifests_active_owner
before insert on public.linkedin_upload_manifests
for each row execute function public.guard_linkedin_upload_manifest_owner();

create or replace function public.reserve_linkedin_upload_manifests(
  p_user_id text,
  p_owner_key text,
  p_manifests jsonb
)
returns setof public.linkedin_upload_manifests
language plpgsql
security definer
set search_path = ''
as $$
declare
  owner_is_active boolean;
  requested_count integer;
  requested_bytes bigint;
  active_count integer;
  active_bytes bigint;
begin
  if p_user_id is null
    or char_length(p_user_id) not between 1 and 256
    or p_user_id <> btrim(p_user_id)
    or p_user_id ~ '[[:cntrl:]]'
    or p_owner_key is null
    or p_owner_key !~ '^[A-Za-z0-9_-]{43}$'
    or jsonb_typeof(p_manifests) <> 'array' then
    raise exception 'INVALID_LINKEDIN_UPLOAD_RESERVATION'
      using errcode = '22023';
  end if;

  select count(*)::integer, coalesce(sum((item ->> 'expected_bytes')::bigint), 0)
    into requested_count, requested_bytes
    from jsonb_array_elements(p_manifests) as requested(item);
  if requested_count not between 1 and 3
    or requested_bytes not between 1 and 536870912 then
    raise exception 'INVALID_LINKEDIN_UPLOAD_RESERVATION'
      using errcode = '22023';
  end if;

  -- This lock is shared with account deletion and serializes concurrent
  -- reservations for the same account before capacity is calculated.
  select account_status = 'active'
      and account_deletion_started_at is null
      and not exists (
        select 1
        from public.account_deletion_tombstones
        where user_id = p_user_id
      )
      and not exists (
        select 1
        from public.completed_account_deletion_markers
        where identity_hash = pg_catalog.encode(
            pg_catalog.sha256(pg_catalog.convert_to(p_user_id, 'UTF8')),
            'hex'
          )
          and expires_at > statement_timestamp()
      )
    into owner_is_active
    from public.app_users
    where id = p_user_id
    for update;
  if owner_is_active is distinct from true then
    raise exception 'LINKEDIN_UPLOAD_OWNER_UNAVAILABLE'
      using errcode = '23514';
  end if;

  select count(*)::integer, coalesce(sum(expected_bytes)::bigint, 0)
    into active_count, active_bytes
    from public.linkedin_upload_manifests
    where user_id = p_user_id
      and expires_at > statement_timestamp();
  if active_count + requested_count > 72
    or active_bytes + requested_bytes > 536870912 then
    raise exception 'LINKEDIN_UPLOAD_CAPACITY_REACHED'
      using errcode = 'P0001';
  end if;

  return query
    insert into public.linkedin_upload_manifests (
      user_id,
      owner_key,
      kind,
      bucket,
      object_path,
      original_filename,
      safe_filename,
      expected_mime,
      expected_bytes,
      expires_at
    )
    select
      p_user_id,
      p_owner_key,
      manifest.kind,
      manifest.bucket,
      manifest.object_path,
      manifest.original_filename,
      manifest.safe_filename,
      manifest.expected_mime,
      manifest.expected_bytes,
      manifest.expires_at
    from jsonb_to_recordset(p_manifests) as manifest(
      kind text,
      bucket text,
      object_path text,
      original_filename text,
      safe_filename text,
      expected_mime text,
      expected_bytes integer,
      expires_at timestamptz
    )
    returning *;
end;
$$;

revoke all on function public.reserve_linkedin_upload_manifests(text, text, jsonb)
  from public, anon, authenticated;
grant execute on function public.reserve_linkedin_upload_manifests(text, text, jsonb)
  to service_role;

notify pgrst, 'reload schema';
