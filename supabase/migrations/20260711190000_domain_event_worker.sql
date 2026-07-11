-- Durable, service-role-only claims for the existing transactional outbox.

alter table public.domain_event_outbox
  add column if not exists locked_at timestamptz,
  add column if not exists locked_by text;

alter table public.domain_event_outbox drop constraint if exists domain_event_status_check;
alter table public.domain_event_outbox add constraint domain_event_status_check
  check (delivery_status in ('pending', 'delivering', 'delivered', 'failed', 'dead_letter'));

create index if not exists domain_event_outbox_stale_lease_idx
  on public.domain_event_outbox (locked_at)
  where delivery_status = 'delivering';

create or replace function public.claim_domain_events(p_worker_id text, p_limit integer default 25)
returns setof public.domain_event_outbox
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if nullif(btrim(p_worker_id), '') is null then
    raise exception 'worker id is required';
  end if;
  if p_limit = 0 then
    return;
  end if;

  return query
  with candidates as (
    select event.id
    from public.domain_event_outbox as event
    where (
      event.delivery_status in ('pending', 'failed')
      and event.available_at <= now()
    ) or (
      event.delivery_status = 'delivering'
      and (event.locked_at is null or event.locked_at < now() - interval '15 minutes')
    )
    order by event.available_at, event.created_at
    for update skip locked
    limit least(greatest(p_limit, 1), 100)
  )
  update public.domain_event_outbox as event
     set delivery_status = 'delivering',
         attempt_count = event.attempt_count + 1,
         locked_at = now(),
         locked_by = left(p_worker_id, 120),
         last_error_code = null
    from candidates
   where event.id = candidates.id
  returning event.*;
end;
$$;

revoke all on function public.claim_domain_events(text, integer) from public, anon, authenticated;
grant execute on function public.claim_domain_events(text, integer) to service_role;

revoke all on table public.domain_event_outbox from anon, authenticated;
grant select, insert, update, delete on table public.domain_event_outbox to service_role;
