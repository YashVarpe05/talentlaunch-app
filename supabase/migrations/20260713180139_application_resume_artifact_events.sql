-- Preserve exact certified Resume exports in the existing application timeline.

alter table public.application_events
  drop constraint if exists application_events_event_type_check;

alter table public.application_events
  add constraint application_events_event_type_check check (event_type in (
    'created',
    'stage_changed',
    'application_viewed',
    'assessment',
    'interview_scheduled',
    'interview_completed',
    'offer_received',
    'offer_updated',
    'accepted',
    'rejected',
    'follow_up',
    'note',
    'document_requested',
    'intelligence_generated',
    'resume_exported',
    'resume_submitted'
  ));

notify pgrst, 'reload schema';
