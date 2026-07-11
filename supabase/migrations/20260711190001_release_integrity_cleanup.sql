-- Resolve the remaining catalog findings reported by
-- public.database_integrity_report().

do $block$
declare
  has_native_constraint boolean;
  has_compatibility_constraint boolean;
begin
  if pg_catalog.to_regclass('public.payments') is null then
    return;
  end if;

  select exists (
    select 1
    from pg_catalog.pg_constraint
    where conrelid = 'public.payments'::regclass
      and conname = 'payments_razorpay_order_id_key'
  ) into has_native_constraint;

  select exists (
    select 1
    from pg_catalog.pg_constraint
    where conrelid = 'public.payments'::regclass
      and conname = 'payments_order_id_unique'
  ) into has_compatibility_constraint;

  if has_native_constraint and has_compatibility_constraint then
    alter table public.payments drop constraint payments_order_id_unique;
    has_compatibility_constraint := false;
  end if;

  if has_native_constraint or has_compatibility_constraint then
    drop index if exists public.payments_razorpay_order_id_unique_idx;
  elsif pg_catalog.to_regclass('public.payments_razorpay_order_id_unique_idx') is null then
    create unique index payments_razorpay_order_id_unique_idx
      on public.payments (razorpay_order_id);
  end if;
end
$block$;

create index if not exists resume_versions_resume_owner_idx
  on public.resume_versions (resume_id, user_id);
create index if not exists resume_parse_results_version_owner_idx
  on public.resume_parse_results (resume_version_id, user_id);
create index if not exists resume_parse_results_resume_owner_idx
  on public.resume_parse_results (resume_id, user_id);
create index if not exists resume_intelligence_version_owner_idx
  on public.resume_intelligence_analyses (resume_version_id, user_id);

notify pgrst, 'reload schema';
