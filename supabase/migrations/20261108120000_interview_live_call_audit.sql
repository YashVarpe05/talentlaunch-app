-- Live interview calls record their start and end in interview_audit_log.
-- The end record is what lets the server hang up the call, return unused
-- reserved minutes, and log the measured cost, so live calls refuse to start
-- until this migration is applied.

alter table public.interview_audit_log drop constraint if exists interview_audit_log_action_check;
alter table public.interview_audit_log
  add constraint interview_audit_log_action_check
  check (action in ('session.started', 'answer.recorded', 'session.completed', 'live.started', 'live.ended'));

create index if not exists interview_audit_live_call_idx
  on public.interview_audit_log (user_id, (details ->> 'liveCallId'), created_at desc)
  where action in ('live.started', 'live.ended');

-- Ending a call is a claim: only the request that inserts the single live.ended
-- row for a call may refund its unused minutes.
create unique index if not exists interview_audit_live_end_once_idx
  on public.interview_audit_log ((details ->> 'liveCallId'))
  where action = 'live.ended';
