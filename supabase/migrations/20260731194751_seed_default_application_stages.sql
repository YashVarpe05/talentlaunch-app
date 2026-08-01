-- Keep every application tracker initialized, including users created after the
-- original Application Intelligence migration ran.

create or replace function public.seed_default_application_stages()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $function$
begin
  insert into public.application_stages (
    user_id,
    stage_key,
    label,
    position,
    category,
    is_custom
  )
  select
    new.id,
    stage.stage_key,
    stage.label,
    stage.position,
    stage.category,
    false
  from (values
    ('wishlist', 'Wishlist', 10, 'active'),
    ('preparing', 'Preparing', 20, 'active'),
    ('resume_tailored', 'Resume Tailored', 30, 'active'),
    ('applied', 'Applied', 40, 'active'),
    ('application_viewed', 'Application Viewed', 50, 'active'),
    ('assessment', 'Assessment', 60, 'active'),
    ('recruiter_call', 'Recruiter Call', 70, 'active'),
    ('technical_interview', 'Technical Interview', 80, 'active'),
    ('manager_interview', 'Manager Interview', 90, 'active'),
    ('hr_interview', 'HR Interview', 100, 'active'),
    ('offer', 'Offer', 110, 'won'),
    ('accepted', 'Accepted', 120, 'won'),
    ('rejected', 'Rejected', 130, 'lost'),
    ('archived', 'Archived', 140, 'archived')
  ) as stage(stage_key, label, position, category)
  on conflict (user_id, stage_key) do nothing;

  return new;
end;
$function$;

revoke all on function public.seed_default_application_stages() from public, anon, authenticated;
grant execute on function public.seed_default_application_stages() to service_role;

drop trigger if exists app_users_seed_default_application_stages on public.app_users;
create trigger app_users_seed_default_application_stages
after insert on public.app_users
for each row
execute function public.seed_default_application_stages();

insert into public.application_stages (
  user_id,
  stage_key,
  label,
  position,
  category,
  is_custom
)
select
  app_user.id,
  stage.stage_key,
  stage.label,
  stage.position,
  stage.category,
  false
from public.app_users as app_user
cross join (values
  ('wishlist', 'Wishlist', 10, 'active'),
  ('preparing', 'Preparing', 20, 'active'),
  ('resume_tailored', 'Resume Tailored', 30, 'active'),
  ('applied', 'Applied', 40, 'active'),
  ('application_viewed', 'Application Viewed', 50, 'active'),
  ('assessment', 'Assessment', 60, 'active'),
  ('recruiter_call', 'Recruiter Call', 70, 'active'),
  ('technical_interview', 'Technical Interview', 80, 'active'),
  ('manager_interview', 'Manager Interview', 90, 'active'),
  ('hr_interview', 'HR Interview', 100, 'active'),
  ('offer', 'Offer', 110, 'won'),
  ('accepted', 'Accepted', 120, 'won'),
  ('rejected', 'Rejected', 130, 'lost'),
  ('archived', 'Archived', 140, 'archived')
) as stage(stage_key, label, position, category)
on conflict (user_id, stage_key) do nothing;

notify pgrst, 'reload schema';
