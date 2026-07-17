# PV-1 Operational Kit

**Status:** Approved operational preparation for TalentLaunch Alpha 1.0 validation  
**Product authority:** None  
**Canonical method:** `docs/PRODUCT_VALIDATION_PV1.md`

This kit turns the canonical PV-1 method into session-ready forms. It does not change the Alpha
baseline, create product evidence, authorize a `PI-*` insight, or reopen Engineering or Design Lab.
If a template conflicts with the runbook, the runbook wins.

## Kit Contents

- `PARTICIPANT_SESSION_KIT.md`: information and consent draft, moderator script, task card,
  post-session interview, and session checklist.
- `MODERATOR_DO_NOT.md`: one-page, in-session bias guardrail for moderators and note takers.
- `EVIDENCE_CAPTURE.md`: observation sheet, scorecard, timing record, coding taxonomy, severity and
  frequency rules, and round-analysis worksheet.
- `COUNCIL_REVIEW.md`: candidate-insight and Product Council review templates.

## Required Setup Before Recruitment

Replace every bracketed placeholder and have the information sheet and consent language reviewed by
a qualified privacy or legal adviser for the locations where research will occur. This repository
template is operational guidance, not legal advice and not proof of compliance.

- [ ] Research owner and participant contact: `[name and email]`
- [ ] Responsible organization or data controller: `[legal entity]`
- [ ] Privacy or withdrawal contact: `[email]`
- [ ] Session duration and incentive: `[duration and amount]`
- [ ] Approved storage system and access list: `[system and roles]`
- [ ] Recording, meeting, transcription, and research vendors: `[providers or none]`
- [ ] Retention period and deletion date calculation: `[policy]`
- [ ] Participant withdrawal deadline and deletion procedure: `[policy]`
- [ ] Observer names or roles: `[roles or none]`
- [ ] Incident owner: `[name and contact]`
- [ ] Accessible formats and accommodations contact: `[contact]`

The current kit assumes participants are at least 18 years old. Do not recruit minors or adults who
cannot provide informed consent until an appropriate safeguarding and guardian-consent process has
been reviewed and approved.

## P00 Pilot Rehearsal

Run one pilot session before P01. Use the same information sheet, consent choices, environment,
moderator, task, recording setup, and evidence forms planned for Round 1.

P00 verifies operations rather than the product:

- recording quality and approved recording modes;
- screen sharing, browser state, test accounts, and artifact access;
- moderator timing, silence tolerance, and the post-task handoff;
- task wording and whether instructions reveal the expected interaction;
- note-taking coverage, timestamps, file naming, storage, and deletion;
- accessibility and contingency procedures.

P00 is never counted in participant totals, metrics, quotes, patterns, or `PI-*` evidence. Record
only de-identified setup corrections, then delete the pilot's raw notes and recordings under the
consent and retention procedure. If the task must change materially, document the change and run
another pilot before P01 so all study participants receive the same mission.

## Private Evidence Workspace

Raw evidence may contain names, voices, video, Resume content, job information, account identifiers,
and contact details. Store it under the local `pv1-evidence/` workspace, which is excluded from Git.
Do not commit, paste into issues, or upload raw evidence to an unapproved AI or analytics provider.

```text
pv1-evidence/
  identity-map/
  pilot/
    P00/
      consent/
      notes/
      recordings/
      artifacts/
      scorecards/
  round-1/
    P01/
      consent/
      notes/
      recordings/
      artifacts/
      scorecards/
    ...
    P10/
  round-2/
    P11/
      consent/
      notes/
      recordings/
      artifacts/
      scorecards/
    ...
    P20/
  expert-review/
  round-summaries/
  redacted-exports/
```

Keep the identity-to-participant-ID mapping in `identity-map/`, separate from observations. Use
participant IDs in notes and analysis. A recommended filename is
`PV1-R1-P01-2026-07-20-observation.md`. Consent evidence must remain linkable to the corresponding
participant data so a withdrawal request can be completed.

### Evidence snapshot rules

- Raw evidence is append-only. Correct an error with a dated amendment; never silently overwrite an
  original note, recording, scorecard, or consent record.
- Freeze a redacted Council packet after each round as `PV1-R1-v1.0` or `PV1-R2-v1.0` under
  `round-summaries/`.
- Include a manifest listing source participant IDs, file versions, preparation date, redactor, and
  known exclusions. Do not include the identity map.
- A correction after review creates `v1.0.1`; a materially re-analyzed packet creates `v1.1`. Record
  what changed and why.
- Council decisions cite the exact snapshot. Round 2 never rewrites the Round 1 snapshot.

## Session Operating Sequence

1. Send the information sheet before the session and confirm requested accommodations.
2. Run P00, correct operational setup, and remove its raw evidence before scheduling P01.
3. Complete a dry run against the Alpha build before each session day.
4. Confirm consent before notes or recording begins; record each optional permission separately.
5. Run the task without coaching and record observable behavior with timestamps.
6. Ask the trust and visual-quality questions only after the mission is complete.
7. Save raw evidence in the approved private workspace and remove temporary device copies.
8. Redact artifacts before expert review, Council review, or AI-assisted analysis.
9. Analyze the completed round for convergence. Do not create insights between individual sessions
   unless an operational blocker, safety, privacy, or data-loss exception requires immediate review.
10. Do not create an insight from a preference or one isolated non-safety observation.
11. Use `docs/PRODUCT_INSIGHTS.md` only after evidence supports a candidate insight.

## Research Safeguards

- Collect only information needed for the research question.
- Do not require a participant's real Resume when a representative test artifact is sufficient.
- Do not record password entry, payment details, private messages, secrets, or unrelated browser
  content.
- Pause recording before sensitive information appears and let participants stop without penalty.
- Keep consent records and raw research data access-limited and delete them according to the stated
  retention policy.
- Anonymize quotes and screenshots before sharing beyond the authorized research team.
- Record what help the moderator provided; assisted completion is not independent completion.

## Reference Guidance

- [GOV.UK: Getting informed consent for user research](https://www.gov.uk/service-manual/user-research/getting-users-consent-for-research)
- [GOV.UK: Managing user research data and participant privacy](https://www.gov.uk/service-manual/user-research/managing-user-research-data-participant-privacy)
- [GOV.UK: Taking notes and recording user research sessions](https://www.gov.uk/service-manual/user-research/taking-notes-and-recording-user-research-sessions)
- [India Digital Personal Data Protection Act, 2023](https://www.meity.gov.in/static/uploads/2024/02/Digital-Personal-Data-Protection-Act-2023.pdf)

These references inform the safeguards but do not replace jurisdiction-specific review.
