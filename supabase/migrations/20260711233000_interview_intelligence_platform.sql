-- Interview Intelligence extends the existing Resume interview sessions.
-- Existing checker sessions remain readable and receive safe defaults.

alter table public.resume_interview_sessions add column if not exists application_id uuid references public.applications(id) on delete set null;
alter table public.resume_interview_sessions add column if not exists resume_version_id uuid references public.resume_versions(id) on delete set null;
alter table public.resume_interview_sessions add column if not exists resume_variant_id uuid references public.resume_variants(id) on delete set null;
alter table public.resume_interview_sessions add column if not exists profile_version_id uuid references public.unified_career_profile_versions(id) on delete set null;
alter table public.resume_interview_sessions add column if not exists memory_snapshot_id uuid references public.career_memory_snapshots(id) on delete set null;
alter table public.resume_interview_sessions add column if not exists interview_type text not null default 'resume';
alter table public.resume_interview_sessions add column if not exists difficulty text not null default 'intermediate';
alter table public.resume_interview_sessions add column if not exists company text;
alter table public.resume_interview_sessions add column if not exists context_snapshot jsonb not null default '{}'::jsonb;
alter table public.resume_interview_sessions add column if not exists plan jsonb not null default '{}'::jsonb;
alter table public.resume_interview_sessions add column if not exists readiness jsonb not null default '{}'::jsonb;
alter table public.resume_interview_sessions add column if not exists metrics jsonb not null default '{}'::jsonb;
alter table public.resume_interview_sessions add column if not exists source_fingerprint text;

do $block$
begin
  if not exists (select 1 from pg_catalog.pg_constraint where conname = 'resume_interview_sessions_type_check') then
    alter table public.resume_interview_sessions add constraint resume_interview_sessions_type_check check (interview_type in ('technical','behavioral','hr','managerial','system_design','coding','frontend','backend','ai_ml','data_science','cloud','devops','mobile','cybersecurity','product_management','ui_ux','research','portfolio','github_project','resume','company','custom'));
  end if;
  if not exists (select 1 from pg_catalog.pg_constraint where conname = 'resume_interview_sessions_difficulty_check') then
    alter table public.resume_interview_sessions add constraint resume_interview_sessions_difficulty_check check (difficulty in ('foundation','intermediate','advanced'));
  end if;
  if not exists (select 1 from pg_catalog.pg_constraint where conname = 'resume_interview_sessions_fingerprint_check') then
    alter table public.resume_interview_sessions add constraint resume_interview_sessions_fingerprint_check check (source_fingerprint is null or source_fingerprint ~ '^[0-9a-f]{64}$');
  end if;
end
$block$;

create table if not exists public.interview_answer_attempts (
  id uuid primary key default gen_random_uuid(),
  session_id uuid not null references public.resume_interview_sessions(id) on delete cascade,
  user_id text not null references public.app_users(id) on delete cascade,
  question_id text not null check (char_length(question_id) between 2 and 120),
  interview_type text not null,
  topic text not null check (char_length(topic) between 1 and 160),
  answer_text text not null check (char_length(answer_text) between 12 and 8000),
  evaluation_json jsonb not null check (jsonb_typeof(evaluation_json) = 'object'),
  score integer not null check (score between 0 and 100),
  attempt_number integer not null check (attempt_number > 0),
  created_at timestamptz not null default now(),
  unique (session_id, question_id, attempt_number)
);

create table if not exists public.interview_audit_log (
  id uuid primary key default gen_random_uuid(),
  user_id text not null references public.app_users(id) on delete cascade,
  session_id uuid references public.resume_interview_sessions(id) on delete cascade,
  action text not null check (action in ('session.started','answer.recorded','session.completed')),
  details jsonb not null default '{}'::jsonb check (jsonb_typeof(details) = 'object'),
  created_at timestamptz not null default now()
);

create index if not exists resume_interview_sessions_user_type_idx on public.resume_interview_sessions (user_id, interview_type, created_at desc);
create index if not exists resume_interview_sessions_application_idx on public.resume_interview_sessions (application_id, created_at desc) where application_id is not null;
create index if not exists resume_interview_sessions_completed_score_idx on public.resume_interview_sessions (user_id, completed_at desc) where status = 'completed';
create index if not exists interview_answer_attempts_user_created_idx on public.interview_answer_attempts (user_id, created_at desc);
create index if not exists interview_answer_attempts_topic_idx on public.interview_answer_attempts (interview_type, topic, score);
create index if not exists interview_audit_user_created_idx on public.interview_audit_log (user_id, created_at desc);

alter table public.interview_answer_attempts enable row level security;
alter table public.interview_audit_log enable row level security;
revoke all on table public.resume_interview_sessions, public.interview_answer_attempts, public.interview_audit_log from public, anon, authenticated;
grant select, insert, update, delete on table public.resume_interview_sessions to service_role;
grant select, insert, delete on table public.interview_answer_attempts to service_role;
grant select, insert on table public.interview_audit_log to service_role;

create or replace function public.prevent_interview_attempt_update()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $function$
begin
  raise exception 'INTERVIEW_ATTEMPT_IMMUTABLE';
end;
$function$;

drop trigger if exists interview_attempt_immutable on public.interview_answer_attempts;
create trigger interview_attempt_immutable before update on public.interview_answer_attempts for each row execute function public.prevent_interview_attempt_update();
revoke all on function public.prevent_interview_attempt_update() from public, anon, authenticated;
grant execute on function public.prevent_interview_attempt_update() to service_role;

create or replace function public.record_interview_answer_attempt(
  p_user_id text,
  p_session_id uuid,
  p_question_id text,
  p_interview_type text,
  p_topic text,
  p_answer_text text,
  p_evaluation_json jsonb,
  p_score integer,
  p_answers jsonb,
  p_updated_at timestamptz
)
returns integer
language plpgsql
security invoker
set search_path = ''
as $function$
declare
  session_status text;
  session_answers jsonb;
  next_attempt integer;
begin
  if p_user_id is null or char_length(p_user_id) < 3
    or char_length(p_question_id) not between 2 and 120
    or char_length(p_topic) not between 1 and 160
    or char_length(p_answer_text) not between 12 and 8000
    or jsonb_typeof(p_evaluation_json) <> 'object'
    or jsonb_typeof(p_answers) <> 'array'
    or jsonb_array_length(p_answers) > 20
    or p_score not between 0 and 100 then
    raise exception 'INVALID_INTERVIEW_ANSWER_INPUT';
  end if;
  select session.status, coalesce(session.answers, '[]'::jsonb) into session_status, session_answers from public.resume_interview_sessions as session
  where session.id = p_session_id and session.user_id = p_user_id for update;
  if not found then raise exception 'INTERVIEW_SESSION_NOT_FOUND'; end if;
  if session_status <> 'in_progress' then raise exception 'INTERVIEW_SESSION_COMPLETED'; end if;
  select coalesce(max(attempt.attempt_number), 0) + 1 into next_attempt
  from public.interview_answer_attempts as attempt
  where attempt.session_id = p_session_id and attempt.question_id = p_question_id;
  insert into public.interview_answer_attempts (session_id, user_id, question_id, interview_type, topic, answer_text, evaluation_json, score, attempt_number)
  values (p_session_id, p_user_id, p_question_id, p_interview_type, p_topic, p_answer_text, p_evaluation_json, p_score, next_attempt);
  -- Merge under the session lock so concurrent answers cannot overwrite one another.
  update public.resume_interview_sessions
  set answers = coalesce((
    select pg_catalog.jsonb_agg(item.value)
    from pg_catalog.jsonb_array_elements(session_answers) as item(value)
    where item.value->>'questionId' <> p_question_id
  ), '[]'::jsonb) || pg_catalog.jsonb_build_array(p_evaluation_json),
  updated_at = p_updated_at
  where id = p_session_id and user_id = p_user_id;
  insert into public.interview_audit_log (user_id, session_id, action, details)
  values (p_user_id, p_session_id, 'answer.recorded', pg_catalog.jsonb_build_object('questionId', p_question_id, 'topic', p_topic, 'score', p_score, 'attempt', next_attempt));
  return next_attempt;
end;
$function$;

revoke all on function public.record_interview_answer_attempt(text, uuid, text, text, text, text, jsonb, integer, jsonb, timestamptz) from public, anon, authenticated;
grant execute on function public.record_interview_answer_attempt(text, uuid, text, text, text, text, jsonb, integer, jsonb, timestamptz) to service_role;

create or replace function public.complete_interview_session(
  p_user_id text,
  p_session_id uuid,
  p_final_report jsonb,
  p_metrics jsonb,
  p_completed_at timestamptz
)
returns boolean
language plpgsql
security invoker
set search_path = ''
as $function$
declare
  session_status text;
begin
  if jsonb_typeof(p_final_report) <> 'object' or jsonb_typeof(p_metrics) <> 'object' or p_completed_at is null then raise exception 'INVALID_INTERVIEW_COMPLETION_INPUT'; end if;
  select session.status into session_status from public.resume_interview_sessions as session
  where session.id = p_session_id and session.user_id = p_user_id for update;
  if not found then return false; end if;
  if session_status = 'completed' then return true; end if;
  update public.resume_interview_sessions set final_report = p_final_report, metrics = p_metrics, status = 'completed', completed_at = p_completed_at, updated_at = p_completed_at where id = p_session_id and user_id = p_user_id;
  insert into public.interview_audit_log (user_id, session_id, action, details)
  values (p_user_id, p_session_id, 'session.completed', pg_catalog.jsonb_build_object('readinessScore', p_final_report->'readinessScore', 'verdict', p_final_report->'verdict'));
  return true;
end;
$function$;

revoke all on function public.complete_interview_session(text, uuid, jsonb, jsonb, timestamptz) from public, anon, authenticated;
grant execute on function public.complete_interview_session(text, uuid, jsonb, jsonb, timestamptz) to service_role;

create or replace function public.log_interview_session_started()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $function$
begin
  insert into public.interview_audit_log (user_id, session_id, action, details)
  values (new.user_id, new.id, 'session.started', pg_catalog.jsonb_build_object('interviewType', new.interview_type, 'difficulty', new.difficulty, 'applicationId', new.application_id));
  return new;
end;
$function$;

drop trigger if exists interview_session_started_audit on public.resume_interview_sessions;
create trigger interview_session_started_audit after insert on public.resume_interview_sessions for each row execute function public.log_interview_session_started();
revoke all on function public.log_interview_session_started() from public, anon, authenticated;
grant execute on function public.log_interview_session_started() to service_role;

notify pgrst, 'reload schema';
