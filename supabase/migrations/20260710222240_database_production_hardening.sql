-- Production database hardening for the server-only Talent Launch data model.
-- Safe to run repeatedly after all earlier migrations.

create schema if not exists extensions;
create extension if not exists pg_trgm with schema extensions;

-- Preserve project history and attribution instead of breaking links on delete.
alter table public.admin_project_templates add column if not exists deleted_at timestamptz;
alter table public.admin_project_templates add column if not exists deleted_by text;

do $block$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'admin_project_templates_deleted_by_fkey'
      and conrelid = 'public.admin_project_templates'::regclass
  ) then
    alter table public.admin_project_templates
      add constraint admin_project_templates_deleted_by_fkey
      foreign key (deleted_by) references public.app_users(id) on delete set null not valid;
  end if;

  if not exists (
    select 1 from pg_constraint
    where conname = 'admin_project_templates_deleted_state_check'
      and conrelid = 'public.admin_project_templates'::regclass
  ) then
    alter table public.admin_project_templates
      add constraint admin_project_templates_deleted_state_check
      check (deleted_at is null or is_active = false) not valid;
  end if;

  if not exists (
    select 1 from pg_constraint
    where conname = 'admin_project_templates_price_check'
      and conrelid = 'public.admin_project_templates'::regclass
  ) then
    alter table public.admin_project_templates
      add constraint admin_project_templates_price_check
      check (
        (price_amount is null or price_amount >= 0) and
        (price_currency is null or price_currency ~ '^[A-Z]{3}$')
      ) not valid;
  end if;

  if not exists (
    select 1 from pg_constraint
    where conname = 'payments_status_check'
      and conrelid = 'public.payments'::regclass
  ) then
    alter table public.payments
      add constraint payments_status_check
      check (lower(status) in (
        'created', 'pending', 'authorized', 'attempted',
        'paid', 'captured', 'completed', 'success', 'successful',
        'failed', 'expired', 'cancelled', 'canceled', 'refunded'
      )) not valid;
  end if;

  if not exists (
    select 1 from pg_constraint
    where conname = 'payments_amount_currency_check'
      and conrelid = 'public.payments'::regclass
  ) then
    alter table public.payments
      add constraint payments_amount_currency_check
      check (
        (amount is null or amount >= 0) and
        (final_amount is null or final_amount >= 0) and
        currency ~ '^[A-Z]{3}$'
      ) not valid;
  end if;

  if not exists (
    select 1 from pg_constraint
    where conname = 'project_unlocks_values_check'
      and conrelid = 'public.project_unlocks'::regclass
  ) then
    alter table public.project_unlocks
      add constraint project_unlocks_values_check
      check (
        amount >= 0 and currency ~ '^[A-Z]{3}$' and
        source in ('free', 'payment', 'admin', 'legacy')
      ) not valid;
  end if;

  if not exists (
    select 1 from pg_constraint
    where conname = 'applications_status_check'
      and conrelid = 'public.applications'::regclass
  ) then
    alter table public.applications
      add constraint applications_status_check
      check (status in ('saved', 'applied', 'interviewing', 'offer', 'rejected')) not valid;
  end if;

  if not exists (
    select 1 from pg_constraint
    where conname = 'user_project_assignments_note_check'
      and conrelid = 'public.user_project_assignments'::regclass
  ) then
    alter table public.user_project_assignments
      add constraint user_project_assignments_note_check
      check (note is null or char_length(note) <= 500) not valid;
  end if;

  if not exists (
    select 1 from pg_constraint
    where conname = 'ai_request_logs_metrics_check'
      and conrelid = 'public.ai_request_logs'::regclass
  ) then
    alter table public.ai_request_logs
      add constraint ai_request_logs_metrics_check
      check (
        (latency_ms is null or latency_ms >= 0) and
        (tokens_in is null or tokens_in >= 0) and
        (tokens_out is null or tokens_out >= 0) and
        (estimated_cost is null or estimated_cost >= 0) and
        attempt_number > 0 and retry_count >= 0
      ) not valid;
  end if;

  if not exists (
    select 1 from pg_constraint
    where conname = 'resume_versions_parent_fkey'
      and conrelid = 'public.resume_versions'::regclass
  ) then
    alter table public.resume_versions
      add constraint resume_versions_parent_fkey
      foreign key (parent_version_id) references public.resume_versions(id) on delete set null not valid;
  end if;

  if not exists (
    select 1 from pg_constraint
    where conname = 'resume_versions_derived_fkey'
      and conrelid = 'public.resume_versions'::regclass
  ) then
    alter table public.resume_versions
      add constraint resume_versions_derived_fkey
      foreign key (derived_from_version_id) references public.resume_versions(id) on delete set null not valid;
  end if;

  if not exists (
    select 1 from pg_constraint
    where conname = 'resume_versions_restored_fkey'
      and conrelid = 'public.resume_versions'::regclass
  ) then
    alter table public.resume_versions
      add constraint resume_versions_restored_fkey
      foreign key (restored_from_version_id) references public.resume_versions(id) on delete set null not valid;
  end if;
end
$block$;

-- Remove indexes duplicated by equivalent UNIQUE constraints. PostgreSQL can
-- scan the unique (user_id, version) index backwards for version history.
drop index if exists public.payments_razorpay_order_id_unique_idx;
drop index if exists public.base_resumes_user_version_idx;

comment on table public.base_resumes is
  'Compatibility projection for legacy checker/admin flows. resume_versions.document_json is the canonical Resume JSON.';
comment on column public.base_resumes.parsed_data is
  'Synchronized compatibility copy of resume_versions.document_json; do not treat as an independent schema.';
comment on column public.resumes.parsed_data is
  'Legacy compatibility projection. New modules read the canonical document from resume_versions.document_json.';
comment on column public.payments.plan_id is
  'Legacy plan-payment reference retained for backward compatibility; generic purchases use item_type and item_id.';

-- User-facing and administrative query paths.
create index if not exists app_users_plan_created_idx
  on public.app_users (current_plan, created_at desc);
create index if not exists app_users_subscription_expiry_idx
  on public.app_users (subscription_status, plan_expires_at)
  where current_plan <> 'free';
create index if not exists app_users_email_trgm_idx
  on public.app_users using gin (email extensions.gin_trgm_ops);
create index if not exists app_users_name_trgm_idx
  on public.app_users using gin (name extensions.gin_trgm_ops);
create index if not exists app_users_id_trgm_idx
  on public.app_users using gin (id extensions.gin_trgm_ops);

create index if not exists job_descriptions_user_created_idx
  on public.job_descriptions (user_id, created_at desc);
create index if not exists resumes_user_created_idx
  on public.resumes (user_id, created_at desc);
create index if not exists resumes_jd_idx
  on public.resumes (jd_id) where jd_id is not null;
create index if not exists resumes_current_version_idx
  on public.resumes (current_version_id) where current_version_id is not null;
create index if not exists resumes_derived_idx
  on public.resumes (derived_from_resume_id) where derived_from_resume_id is not null;
create index if not exists resume_checker_reports_version_idx
  on public.resume_checker_reports (resume_version_id) where resume_version_id is not null;
create index if not exists base_resumes_resume_idx
  on public.base_resumes (resume_id) where resume_id is not null;
create index if not exists base_resumes_version_idx
  on public.base_resumes (resume_version_id) where resume_version_id is not null;
create index if not exists base_resumes_file_idx
  on public.base_resumes (source_file_id) where source_file_id is not null;
create index if not exists linkedin_audits_user_created_idx
  on public.linkedin_audits (user_id, created_at desc);
create index if not exists linkedin_audits_jd_idx
  on public.linkedin_audits (jd_id) where jd_id is not null;
create index if not exists generated_projects_user_created_idx
  on public.generated_projects (user_id, created_at desc);
create index if not exists generated_projects_template_ref_idx
  on public.generated_projects (template_ref, created_at desc) where template_ref is not null;

create index if not exists admin_project_templates_active_created_idx
  on public.admin_project_templates (created_at desc) where deleted_at is null;
create index if not exists admin_project_templates_deleted_by_idx
  on public.admin_project_templates (deleted_by) where deleted_by is not null;
create index if not exists user_project_assignments_assigned_by_idx
  on public.user_project_assignments (assigned_by) where assigned_by is not null;

create unique index if not exists payments_provider_payment_unique_idx
  on public.payments (provider, razorpay_payment_id)
  where razorpay_payment_id is not null;
create index if not exists payments_status_created_idx
  on public.payments (status, created_at desc);
create index if not exists payments_provider_created_idx
  on public.payments (provider, created_at desc);
create index if not exists payments_admin_template_idx
  on public.payments (admin_template_id, created_at desc) where admin_template_id is not null;
create index if not exists payments_verified_by_idx
  on public.payments (verified_by) where verified_by is not null;

create index if not exists admin_integration_configs_updated_by_idx
  on public.admin_integration_configs (updated_by) where updated_by is not null;
create index if not exists admin_pricing_configs_updated_by_idx
  on public.admin_pricing_configs (updated_by) where updated_by is not null;
create index if not exists subscription_plans_created_by_idx
  on public.subscription_plans (created_by) where created_by is not null;
create index if not exists subscription_plans_updated_by_idx
  on public.subscription_plans (updated_by) where updated_by is not null;
create index if not exists pricing_coupons_created_by_idx
  on public.pricing_coupons (created_by) where created_by is not null;
create index if not exists pricing_coupons_updated_by_idx
  on public.pricing_coupons (updated_by) where updated_by is not null;
create index if not exists coupon_redemptions_payment_idx
  on public.coupon_redemptions (payment_id) where payment_id is not null;

create index if not exists notification_templates_updated_by_idx
  on public.notification_templates (updated_by) where updated_by is not null;
create index if not exists reminder_rules_template_idx
  on public.subscription_reminder_rules (template_key);
create index if not exists reminder_rules_updated_by_idx
  on public.subscription_reminder_rules (updated_by) where updated_by is not null;
create index if not exists notification_deliveries_rule_idx
  on public.notification_deliveries (rule_id) where rule_id is not null;
create index if not exists notification_deliveries_template_idx
  on public.notification_deliveries (template_key) where template_key is not null;
create index if not exists admin_audit_settings_updated_by_idx
  on public.admin_audit_settings (updated_by) where updated_by is not null;
create index if not exists admin_audit_archives_archived_by_idx
  on public.admin_audit_archives (archived_by) where archived_by is not null;

-- Resume lineage, immutable artifacts, and builder relations.
create index if not exists resume_versions_source_file_idx
  on public.resume_versions (source_file_id, user_id) where source_file_id is not null;
create index if not exists resume_versions_parent_idx
  on public.resume_versions (parent_version_id) where parent_version_id is not null;
create index if not exists resume_versions_derived_version_idx
  on public.resume_versions (derived_from_version_id) where derived_from_version_id is not null;
create index if not exists resume_versions_restored_version_idx
  on public.resume_versions (restored_from_version_id) where restored_from_version_id is not null;
create index if not exists resume_upload_sessions_resume_idx
  on public.resume_upload_sessions (resume_id, user_id);
create index if not exists career_timeline_correction_idx
  on public.career_timeline_events (correction_of_event_id) where correction_of_event_id is not null;
create index if not exists domain_event_outbox_user_idx
  on public.domain_event_outbox (user_id, created_at desc);
create index if not exists resume_parse_results_source_idx
  on public.resume_parse_results (source_file_id, user_id) where source_file_id is not null;
create index if not exists resume_intelligence_parser_idx
  on public.resume_intelligence_analyses (parser_result_id);
create index if not exists resume_intelligence_resume_idx
  on public.resume_intelligence_analyses (resume_id, user_id);
create index if not exists career_intelligence_resume_idx
  on public.career_intelligence_snapshots (resume_id, user_id);
create index if not exists career_intelligence_version_idx
  on public.career_intelligence_snapshots (resume_version_id, user_id);
create index if not exists resume_builder_drafts_resume_idx
  on public.resume_builder_drafts (base_resume_id, user_id);
create index if not exists resume_builder_drafts_version_idx
  on public.resume_builder_drafts (base_version_id, user_id);
create index if not exists resume_variants_resume_idx
  on public.resume_variants (base_resume_id, user_id);
create index if not exists resume_variants_version_idx
  on public.resume_variants (base_version_id, user_id);
create index if not exists resume_variants_job_description_idx
  on public.resume_variants (source_job_description_id) where source_job_description_id is not null;
create index if not exists applications_resume_variant_idx
  on public.applications (resume_variant_id) where resume_variant_id is not null;

create index if not exists ai_request_logs_provider_id_idx
  on public.ai_request_logs (provider_id, created_at desc) where provider_id is not null;
create index if not exists ai_request_logs_model_id_idx
  on public.ai_request_logs (model_id, created_at desc) where model_id is not null;
create index if not exists ai_request_logs_key_id_idx
  on public.ai_request_logs (key_id, created_at desc) where key_id is not null;

-- Audit ledgers may be inserted and archived, but never rewritten in place.
create or replace function public.prevent_audit_log_update()
returns trigger
language plpgsql
set search_path = ''
as $function$
begin
  raise exception 'AUDIT_LOG_IMMUTABLE' using errcode = '55000';
end;
$function$;

drop trigger if exists admin_audit_logs_immutable on public.admin_audit_logs;
create trigger admin_audit_logs_immutable
before update on public.admin_audit_logs
for each row execute function public.prevent_audit_log_update();

drop trigger if exists resume_audit_log_immutable on public.resume_audit_log;
create trigger resume_audit_log_immutable
before update on public.resume_audit_log
for each row execute function public.prevent_audit_log_update();

revoke all on function public.prevent_audit_log_update() from public, anon, authenticated;
grant execute on function public.prevent_audit_log_update() to service_role;

-- Validate old NOT VALID lineage constraints and the checks introduced above.
do $block$
declare
  item record;
begin
  for item in
    select conrelid::regclass as relation_name, conname
    from pg_constraint
    where not convalidated
      and conname = any (array[
        'resumes_foundation_current_version_fk',
        'resumes_foundation_derived_fk',
        'base_resumes_foundation_resume_fk',
        'base_resumes_foundation_version_fk',
        'base_resumes_foundation_file_fk',
        'checker_reports_foundation_version_fk',
        'admin_project_templates_deleted_by_fkey',
        'admin_project_templates_deleted_state_check',
        'admin_project_templates_price_check',
        'payments_status_check',
        'payments_amount_currency_check',
        'project_unlocks_values_check',
        'applications_status_check',
        'user_project_assignments_note_check',
        'ai_request_logs_metrics_check',
        'resume_versions_parent_fkey',
        'resume_versions_derived_fkey',
        'resume_versions_restored_fkey'
      ])
  loop
    execute format('alter table %s validate constraint %I', item.relation_name, item.conname);
  end loop;
end
$block$;

-- Service-role-only catalog diagnostics used after every migration deployment.
create or replace function public.database_integrity_report()
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $function$
  with unindexed_foreign_keys as (
    select
      constraint_row.conrelid::regclass::text as table_name,
      constraint_row.conname as constraint_name
    from pg_catalog.pg_constraint as constraint_row
    where constraint_row.contype = 'f'
      and constraint_row.connamespace = 'public'::regnamespace
      and not exists (
        select 1
        from pg_catalog.pg_index as index_row
        where index_row.indrelid = constraint_row.conrelid
          and index_row.indisvalid
          and constraint_row.conkey = array(
            select indexed_column.attnum
            from unnest(index_row.indkey::smallint[]) with ordinality as indexed_column(attnum, position)
            where indexed_column.position <= cardinality(constraint_row.conkey)
            order by indexed_column.position
          )
      )
  ),
  unvalidated_constraints as (
    select conrelid::regclass::text as table_name, conname as constraint_name
    from pg_catalog.pg_constraint
    where connamespace = 'public'::regnamespace and not convalidated
  ),
  rls_disabled as (
    select schemaname || '.' || tablename as table_name
    from pg_catalog.pg_tables
    where schemaname = 'public' and not rowsecurity
  ),
  duplicate_indexes as (
    select
      first_index.indrelid::regclass::text as table_name,
      first_index.indexrelid::regclass::text as first_index,
      second_index.indexrelid::regclass::text as second_index
    from pg_catalog.pg_index as first_index
    join pg_catalog.pg_index as second_index
      on first_index.indrelid = second_index.indrelid
     and first_index.indexrelid < second_index.indexrelid
     and first_index.indkey = second_index.indkey
     and first_index.indclass = second_index.indclass
     and first_index.indcollation = second_index.indcollation
     and first_index.indoption = second_index.indoption
     and first_index.indnkeyatts = second_index.indnkeyatts
     and first_index.indnatts = second_index.indnatts
     and first_index.indisunique = second_index.indisunique
     and coalesce(pg_catalog.pg_get_expr(first_index.indpred, first_index.indrelid), '') =
         coalesce(pg_catalog.pg_get_expr(second_index.indpred, second_index.indrelid), '')
     and coalesce(pg_catalog.pg_get_expr(first_index.indexprs, first_index.indrelid), '') =
         coalesce(pg_catalog.pg_get_expr(second_index.indexprs, second_index.indrelid), '')
    join pg_catalog.pg_class as table_row on table_row.oid = first_index.indrelid
    join pg_catalog.pg_namespace as namespace_row on namespace_row.oid = table_row.relnamespace
    where namespace_row.nspname = 'public'
  )
  select jsonb_build_object(
    'generatedAt', now(),
    'unindexedForeignKeys', coalesce((select jsonb_agg(to_jsonb(row_value)) from unindexed_foreign_keys as row_value), '[]'::jsonb),
    'unvalidatedConstraints', coalesce((select jsonb_agg(to_jsonb(row_value)) from unvalidated_constraints as row_value), '[]'::jsonb),
    'rlsDisabledTables', coalesce((select jsonb_agg(to_jsonb(row_value)) from rls_disabled as row_value), '[]'::jsonb),
    'duplicateIndexes', coalesce((select jsonb_agg(to_jsonb(row_value)) from duplicate_indexes as row_value), '[]'::jsonb)
  );
$function$;

revoke all on function public.database_integrity_report() from public, anon, authenticated;
grant execute on function public.database_integrity_report() to service_role;

notify pgrst, 'reload schema';
