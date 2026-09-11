-- The seeded pricing ladder was flat. resume_linkedin and full_package carried
-- byte-identical feature sets, so Full Package at ₹2,500 granted nothing over
-- Resume + LinkedIn at ₹1,200 beyond a larger daily quota, and resume_ats at
-- ₹500 already included the application kit, cover letters and interview prep
-- that the pricing page presents as the reason to buy the top tier.
--
-- The original seed used `on conflict (id) do nothing`, so it never corrects
-- itself on a redeploy. These rows have to be updated in place.
--
-- Every update is guarded on the row still holding the seeded value. An
-- operator who has deliberately changed a plan through the admin pricing page
-- keeps their version; only untouched seed rows move.

-- free: the feature flags were already right, but the benefit list advertised
-- "Basic exports" while resume_export is not included, and omitted the
-- portfolio scanner, which is not gated at all.
update public.subscription_plans
set benefits = '["Resume checks", "GitHub README tools", "Portfolio scans"]'::jsonb
where id = 'free'
  and benefits = '["Resume checks", "Basic exports", "GitHub README tools"]'::jsonb;

-- resume_ats: resume work and the GitHub README, nothing from the tiers above.
update public.subscription_plans
set features = '{"resume_optimize":{"included":true},"resume_export":{"included":true},"linkedin":{"included":false},"application_kit":{"included":false},"interview_prep":{"included":false},"github_readme":{"included":true},"cover_letter":{"included":false}}'::jsonb
where id = 'resume_ats'
  and features = '{"resume_optimize":{"included":true},"resume_export":{"included":true},"linkedin":{"included":false},"application_kit":{"included":true},"interview_prep":{"included":true},"github_readme":{"included":true},"cover_letter":{"included":true}}'::jsonb;

-- resume_linkedin: everything in Resume ATS, plus LinkedIn.
update public.subscription_plans
set features = '{"resume_optimize":{"included":true},"resume_export":{"included":true},"linkedin":{"included":true},"application_kit":{"included":false},"interview_prep":{"included":false},"github_readme":{"included":true},"cover_letter":{"included":false}}'::jsonb
where id = 'resume_linkedin'
  and features = '{"resume_optimize":{"included":true},"resume_export":{"included":true},"linkedin":{"included":true},"application_kit":{"included":true},"interview_prep":{"included":true},"github_readme":{"included":true},"cover_letter":{"included":true}}'::jsonb;

-- full_package keeps every feature; its benefit list claimed portfolio guidance,
-- which every tier including free already has.
update public.subscription_plans
set benefits = '["Everything in Resume + LinkedIn", "Application kit and cover letters", "Interview preparation and Q&A"]'::jsonb
where id = 'full_package'
  and benefits = '["Everything in Resume + LinkedIn", "Application kit support", "Portfolio guidance and interview practice"]'::jsonb;

notify pgrst, 'reload schema';
