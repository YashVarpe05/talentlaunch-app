# Product Validation Phase PV-1

**Status:** Active validation runbook
**Scope:** Resume Check -> Job Understanding -> Evidence Match -> Tailoring Plan -> Builder Review
**Feature policy:** No new candidate feature work until the PV-1 exit review
**Human gate:** Real-user sessions must be run by the product team; automated tests cannot replace them
**Operational kit:** Use `docs/pv1/README.md` for consent preparation, moderation, observation, and
Council review templates. The rules in this runbook remain canonical when a template differs.

## 1. Purpose

PV-1 validates whether early-career users understand and complete the existing TalentLaunch journey.
It does not validate whether the code compiles or whether the algorithms return data; those checks are
already covered by engineering tests.

The core question is:

> Can a candidate prepare an application without instruction, understand why TalentLaunch recommends
> each change, and remain confident that their main Resume was not silently modified?

This runbook does not create a second product specification. Principles remain canonical in
`docs/PRODUCT_PRINCIPLES.md`; launch scope, metrics, and locked decisions remain canonical in
`docs/PRODUCT_REQUIREMENTS.md`. Career OS behavior remains canonical in
`docs/CAREER_OS_BLUEPRINT.md`.

## 2. Current evidence

The implemented journey currently provides:

1. A versioned Base Resume.
2. A normalized Job Profile derived from text, PDF, DOCX, or a public URL.
3. Evidence-backed requirement matching across Resume and connected sources.
4. A verified tailoring plan with current and potential job-fit estimates.
5. An isolated application-linked review draft.
6. Exact before/after review with accept, edit, reject, and skip decisions.
7. Measured re-analysis after accepted changes.
8. Durable application events for review starts and decisions.

Automated checks prove these paths work as implemented. They do not prove that a student understands
the terms, notices the next action, trusts the evidence, or knows which artifact will change.

### Parallel validation tracks

- **Track A - Product Validation:** Run PV-1 unchanged, record behavior, and fix only accepted blocker
  or high-severity insights between rounds.
- **Track B - Design Lab:** Frozen after the completed DL-1 through DL-4 foundation studies. Preserve
  those artifacts as unvalidated hypotheses; do not create or iterate concepts during PV-1 unless
  Product Council reopens a bounded study in response to accepted evidence. Lab work never merges
  into candidate routes without an accepted insight, a measured hypothesis, and normal engineering
  review.
- **Track C - Research Lab:** Produce short weekly briefs on AI interaction, recruiter behavior, ATS,
  hiring trends, accessibility, and relevant tools. Every brief ends with either a testable assumption
  or "no product action"; research does not authorize implementation.

## 3. Workstream 1: moderated usability testing

### Participants

- Recruit 20 participants in two rounds of 10. Use new participants in round two.
- Include at least three people who have never used a Resume optimization product.
- Include desktop-first users and at least two people who regularly use mobile for application tracking.
- Do not teach TalentLaunch terminology before the session.

### Test setup

- Use a non-production account with analytics and screen recording consent.
- Give each participant a realistic Resume and job description, or let them use their own after a
  clear privacy explanation.
- Remove personal content from recordings before sharing them outside the product team.
- Confirm that PostHog/session recording, if enabled, follows the telemetry privacy rules. Never send
  Resume text, job-description text, profile content, or AI output to analytics.

### Mission

Give every participant the same mission packet. Replace only the candidate name and inaccessible
assets required for an accommodation.

```text
Mission: Prepare an application
Company: Google
Role: Software Engineering Internship
Available assets: Resume.pdf, public GitHub URL, portfolio URL, and member-provided LinkedIn data
Goal: Submit the strongest honest application supported by the candidate's real evidence.
Completion: Tell the facilitator when the application Resume is ready and explain why.
```

Read this once, then observe without coaching:

> You are applying for a Software Engineering Internship at Google. Use TalentLaunch to understand
> the job, decide whether your experience fits, improve the Resume you would submit, and tell me when
> you believe it is ready.

### Before, during, and after

Before the participant starts, ask:

1. What do you expect TalentLaunch to help you accomplish?
2. What do you think will happen to the Resume you upload?
3. What would make you trust or distrust an AI recommendation?

During the mission:

- Ask the participant to think aloud.
- Do not explain terminology or point toward controls.
- If completely blocked, record the blocker and exact help before assisting.
- Record visible behavior, not inferred personality or ability.

After the mission, ask:

1. Would you use this for a real application? Why or why not?
2. Which output would you trust enough to act on?
3. What would you do next if the facilitator left the room?
4. What, if anything, would make you return next week?

### Required tasks

1. Create or confirm the main Resume.
2. Add and confirm a job description.
3. Explain what TalentLaunch found in the role.
4. Explain one strong match, one weak match, and the evidence behind each.
5. Choose the highest-value recommended change.
6. Open the Resume review, inspect the before/after result, and accept or reject it.
7. Return to the application and identify the next action.
8. Explain which Resume changed and whether the main Resume was preserved.

### Observation sheet

Record facts, not interpretations, during the session:

| Signal | How to record |
| --- | --- |
| Completion | Completed independently / completed with help / abandoned |
| Time to first report | Seconds from upload start to visible report |
| Time to confirmed job | Seconds from starting intake to saved Application |
| Time to first review | Seconds from plan visibility to Builder review |
| Time to First Value | Seconds from login until the participant correctly explains Resume quality and the top issue |
| Time to First Improvement | Seconds from upload start until the first accepted recommendation |
| Time to Application Ready | Seconds from upload start until a current, export-verified Application Resume is ready; record "not reached" when incomplete |
| Wrong clicks | Count and destination |
| Hesitation | Any pause longer than five seconds and the visible UI at that moment |
| Scroll loop | Repeated movement between the same two areas |
| Terminology question | Exact term and participant's interpretation |
| Ignored recommendation | Recommendation, stated reason, and whether evidence was opened |
| Trust break | Exact unsupported, surprising, or unclear claim |
| Base Resume comprehension | Correct / uncertain / incorrect |
| Next-action comprehension | Correct / uncertain / incorrect |
| Expected emotion | Intended feeling from `docs/USER_JOURNEY_MAP.md` |
| Observed emotion | Participant statement or visible behavior; do not diagnose emotion |

### Session scorecard

Complete this scorecard after the participant finishes. Score observed behavior, not how much the
facilitator liked the participant's feedback.

| Category | Score (1-5) | Evidence note |
| --- | ---: | --- |
| Upload experience |  |  |
| Understanding analysis |  |  |
| Trust in AI |  |  |
| Recommendation clarity |  |  |
| Builder transition |  |  |
| AI review |  |  |
| Navigation |  |  |
| Overall confidence |  |  |

Use the same anchors for every category:

- **1:** Could not complete or formed an unsafe/incorrect understanding.
- **2:** Completed only with repeated help or remained materially uncertain.
- **3:** Completed with visible hesitation, backtracking, or partial understanding.
- **4:** Completed independently with minor friction and a correct explanation.
- **5:** Completed directly, confidently, and could explain what happened and why.

Calculate the arithmetic mean for each session and each category across the cohort. Also report the
full 1-5 distribution and median; do not publish only one blended average. A blocker or unsupported AI
claim fails the relevant PV-1 gate even when the cohort average is high.

### Recommendation trust probe

After each recommendation decision, ask without showing additional explanation:

> Why do you think TalentLaunch suggested this change, and what evidence supports it?

Record the answer as:

- **Correct:** Names the requirement or quality issue and the supporting evidence.
- **Partial:** Understands the goal but cannot identify the evidence.
- **Incorrect:** Treats the recommendation as arbitrary, guaranteed, or based on evidence not shown.

Do not ask before the decision because the question itself would teach the interaction.

Do not ask whether the participant likes the design until the mission is complete. End with:

1. What confused you most?
2. What gave you the most confidence?
3. What did you expect to happen next?
4. Which recommendation would you act on outside TalentLaunch?

### Severity rubric

- **Blocker:** The participant cannot complete the mission or risks changing/submitting the wrong artifact.
- **High:** The participant needs help, misunderstands evidence, or cannot find the next action.
- **Medium:** The participant completes the task but hesitates, backtracks, or misreads a term.
- **Low:** Cosmetic friction that does not affect comprehension, trust, or completion.

## 4. Workstream 2: product language audit

The domain terms remain valid in code and database contracts. PV-1 tests whether they belong in the
candidate interface.

| Current term | Candidate-facing direction | Validation question |
| --- | --- | --- |
| Base Resume | Keep, but introduce once as "Base Resume, your main Resume" | Can users explain that application edits do not overwrite it? |
| Job Profile | Prefer "What we found in this job" in headings | Do users know this is extracted and reviewable, not employer data? |
| Evidence Graph / Career Graph | Keep internal; show "proof from Resume, GitHub, LinkedIn, and Portfolio" | Can users identify the source of a conclusion? |
| Tailoring Plan | Prefer "Recommended changes" or "Improvement plan" | Do users understand that nothing has changed yet? |
| Resume Variant | Prefer "Application Resume" or "role-specific Resume" | Can users distinguish it from the Base Resume? |
| Application Draft | Prefer "Working application Resume" | Do users know it is not yet the submitted artifact? |
| Rebase | Keep in advanced recovery only; explain as "update with your latest Base Resume" | Can users recover stale work without knowing version-control terms? |
| Source fingerprint | Never user-facing | Not applicable. |
| Career Mission | Treat as a hypothesis; retain "Applications" navigation during PV-1 | Does the label make the next job-specific action clearer? |

Copy changes are not made during the first sessions. Repeated confusion across at least three
participants is the threshold for a terminology change, unless one occurrence creates a safety or
data-loss risk.

## 5. Workstream 3: information architecture audit

Each route must support one primary user decision.

| Route | One user job | Primary action to validate | Current risk |
| --- | --- | --- | --- |
| Overview | Decide where to focus now | Open the highest-impact current action | A general overview may compete with an in-progress application task. |
| Resume Checker | Establish and understand the main Resume | Upload/update or review the top issue | "Checker" may imply a disposable scan rather than a saved foundation. |
| Builder | Review and edit the selected Resume | Complete the currently focused change | Advanced tools can distract from the active recommendation. |
| Applications | Prepare for and track a specific job | Continue the selected job's next action | Tracking and tailoring share one surface and may compete. |
| Career | Review cross-source proof and conflicts | Review the next evidence suggestion | "Career" is broad and can be confused with Overview or Applications. |
| LinkedIn | Improve the member-provided professional profile | Review the highest-impact profile change | Users may assume TalentLaunch can edit LinkedIn directly. |
| GitHub | Verify technical proof | Refresh public evidence or perform an approved write | Public scans and OAuth writes must remain visibly distinct. |
| Portfolio | Improve visible public proof | Review the highest-impact site issue | Unavailable rendered data can look like a failed score. |

The current navigation is not changed during PV-1. Test these specific hypotheses:

- Resume Checker should be encountered before Builder by a first-time user.
- "Career" and "Overview" are distinguishable without explanation.
- Applications remains the familiar navigation label even if a focused detail view later uses
  "Career Mission".
- The same next action is not presented as two visually competing primary buttons.

## 6. Workstream 4: Career Mission discovery

Career Mission is a composition over an existing Application. It is not a new table, Resume schema,
score engine, or editing workspace.

### User job

> Tell me what I need to do next to become ready for this specific application.

### Decisions it must support

- Is the job description understood correctly?
- Does my visible Resume contain evidence for the important requirements?
- Is there a current application Resume, and is it safe to export?
- What is the highest-impact remaining action?
- What deadline or follow-up needs attention?
- If the application has reached interview stage, what preparation is incomplete?

### Above-the-fold hypothesis

1. Company, role, stage, deadline, and last update.
2. One readiness state: Blocked, Needs work, or Ready.
3. A short checklist with the failed requirement first.
4. One primary next action.
5. Current job fit and potential job fit as supporting evidence, not the readiness definition.

### Application Readiness

Application Readiness is a user-facing checklist state, not a weighted hiring-probability score.

Core checks:

- Job understanding is confirmed.
- Evidence comparison is current.
- A linked Application Resume exists.
- The linked Resume is current against the Base Resume and job description.
- Export integrity is verified.
- Required application details are complete.

Interview preparation becomes a stage-specific check only after the application reaches an interview
stage. A high Resume or match score cannot override a stale artifact, missing export verification, or
incomplete application requirement.

### Automatic versus approved actions

May update automatically:

- Derived readiness state and checklist.
- Staleness after a source changes.
- Evidence confidence and deadlines.
- The ranked next action.

Requires explicit approval:

- Any Resume content change.
- Selection or replacement of the Resume used for the Application.
- Accepting or rejecting an AI recommendation.
- Marking an artifact submitted.
- External writes or sharing.

### What must not appear

- A duplicate Career Graph.
- Every global dashboard metric.
- Raw source fingerprints or version-control language.
- A guaranteed hiring probability.
- Multiple primary actions.
- Interview functionality before access, persistence, payment, and QA are approved for candidates.

## 7. Workstream 5: Interview implementation audit

### What exists

| Layer | Current implementation | Finding |
| --- | --- | --- |
| Persistence | `resume_interview_sessions`, append-only `interview_answer_attempts`, and audit records | Reuses one session model; no second interview store is needed. |
| Deterministic intelligence | `interview-intelligence.ts` | Builds readiness, adaptive questions, evidence references, and practice plans. |
| Orchestration | `interview-intelligence-service.ts` | Loads Base Resume, optional Application/variant, Unified Profile, prior attempts, and bounded AI questions. |
| Canonical API | `/api/v1/interviews/*` | Uses the shared API envelope, validation, rate limit, and ownership checks. It is admin-only today. |
| Checker compatibility API | `/api/resume/interview/*` | Still used by Resume Checker and returns the legacy response shape. It is also admin-only. |
| Application prep | `/api/applications/[id]/interview` | A separate paid, one-shot preparation artifact; not an interactive session API. |
| Workspace UI | `InterviewWorkspace` | A substantial candidate-style interface exists, but `/dashboard/interviews` redirects to Overview and the route is absent from navigation. |
| Tests | `tests/resume-interview.ts`, `tests/interview-intelligence.ts`, security checks | Domain scoring, session behavior, and production memory-store safety are covered. Candidate journey E2E is not approved. |

### Duplication assessment

The session model and intelligence services are shared. Duplication exists in compatibility route
handlers and response envelopes because Resume Checker still calls `/api/resume/interview/*` while the
workspace calls `/api/v1/interviews/*`. Do not delete the compatibility routes until Checker is moved
to the v1 contract and regression tests cover start, answer, finish, and error states.

The application interview-prep endpoint is not a duplicate session API; it produces a static prep
artifact. Product validation must decide whether users need static preparation, interactive practice,
or both.

### Promotion blockers

- Candidate access is intentionally blocked by `requireAdminApi` on interactive APIs.
- The route is hidden and redirects to Overview.
- There is no approved candidate entitlement and checkout journey for an interactive session.
- There is no production candidate E2E covering payment, session recovery, answer retries, completion,
  and mobile use.
- The finish path refreshes hidden Career Memory state; this dependency should be removed or replaced
  before candidate promotion if Career Memory remains outside the launch product.
- User demand and the preferred entry point (Application, Resume report, or Career Mission) are not
  yet validated.

### Decision

Keep the code admin-only and hidden during PV-1. Do not add Interview navigation or new interview
features. After usability sessions, run one separate interview product review that chooses a single
candidate entry point and migration path to the v1 API.

### Product Council

Form a five-person council with one recruiter, one hiring manager, one student or recent graduate,
one experienced engineer, and one career coach. Meet after each validation round and every two weeks
during beta. Council feedback is advisory: record it as evidence in `docs/PRODUCT_INSIGHTS.md`, apply
the same severity and confidence rules, and never treat one opinion as an automatic roadmap decision.

## 8. Workstream 6: metrics and instrumentation

The canonical north-star metric remains:

> Weekly users completing one evidence-backed career improvement.

Application Readiness is a mission-level outcome and supporting KPI, not a replacement for that
north-star metric.

### PV-1 targets

| Metric | Initial target |
| --- | --- |
| Complete Resume-to-tailoring mission without help | At least 80% |
| Correctly explain Base Resume versus Application Resume | At least 80% |
| Correctly identify evidence behind a recommendation | At least 80% |
| Find the next action within 10 seconds | At least 80% of decision points |
| Review at least one recommendation | At least 80% |
| Reject a recommendation as inaccurate | Less than 10%, investigated individually |
| Median time from confirmed job to first review | Under 8 minutes |
| Unsupported or silently applied changes | Zero |
| Average score for Trust in AI and Recommendation Clarity | At least 4.0/5, with no blocker |
| Correct recommendation trust explanation | At least 80% of reviewed recommendations |
| Median Time to First Value | Under 3 minutes after login |
| Median Time to First Improvement | Under 6 minutes after upload begins |
| Median Time to Application Ready | Under 12 minutes for participants who reach readiness |

### Existing data sources

- `resume_versions` and checker reports: Base Resume and report completion.
- `applications` and `application_events`: job creation, stages, review starts, decisions, export, and
  submitted-artifact history.
- `resume_variants` and tailoring reports: current/stale state, job fit, export certification.
- `usage_events`: bounded feature usage.
- PostHog: privacy-sanitized page views and the small existing product-event taxonomy.

The durable application timeline already records `tailoring_review_started` and
`tailoring_review_decision`. PV-1 should not add speculative analytics events before observing the
first sessions. After round one, add only events needed to answer a specific unresolved question.
Session recordings never replace the structured observation sheet.

## 9. Workstream 7: expert review

User comprehension and professional-advice quality are separate gates. After the first usability
round, recruit at least one independent reviewer from each group:

- recruiter;
- hiring manager;
- ATS or Resume-operations specialist;
- career coach.

Use redacted artifacts from the same test scenario. Reviewers inspect the Resume Report, evidence
match, tailoring plan, and Builder before/after review. They do not need access to participant data.

Each reviewer scores 1-5:

| Criterion | Review question |
| --- | --- |
| Factual grounding | Is every recommendation supported by visible candidate or job evidence? |
| Hiring relevance | Would the proposed change improve recruiter comprehension or role relevance? |
| ATS integrity | Is the advice compatible with common parsing constraints without gaming a score? |
| Candidate safety | Could the advice cause exaggeration, fabrication, or misleading presentation? |
| Explanation quality | Can a candidate understand what, why, evidence, confidence, and impact? |
| Overall trust | Would the reviewer permit a candidate they support to use this advice? |

Record every inaccurate, harmful, or unverifiable recommendation verbatim with its source context.
Expert review passes only when the average for Factual grounding, Candidate safety, and Overall trust
is at least 4.0/5 and no unresolved blocker remains. Expert opinion does not override observed user
confusion; both gates must pass.

## 10. Beta program preparation

Prepare recruitment during PV-1, but do not start the beta until the PV-1 exit review passes.

Target cohort for a two-to-three-week private beta:

- 25 students;
- 10 recent graduates;
- 5 experienced engineers or career switchers;
- 5 recruiters reviewing output quality rather than using candidate-only workflows.

Track:

- activation to Base Resume and first report;
- Time to First Value, First Improvement, and Application Ready;
- weekly evidence-backed improvement completion;
- recommendation accept, edit, reject, and skip rates;
- return rate after day 1, day 7, and day 14;
- applications with a current, export-verified Resume;
- support questions, trust breaks, and abandonment points.

Beta access requires informed consent, private data handling, a feedback path, account deletion, and
a named incident owner. Do not expose hidden Interview, recruiter, memory, or enterprise modules as
beta promises unless each receives its own promotion decision.

## 11. Launch gates

### Gate A: core journey validation

- Resume and Job journeys meet the PV-1 completion and comprehension targets.
- Two rounds of 10 participants are completed, with blocker/high fixes tested by new participants in
  round two.
- At least 80% of participants complete the mission without facilitator help.
- Blockers affect fewer than 5% of task attempts, and no safety or unsupported-claim blocker remains.
- Trust, recommendation clarity, Base Resume comprehension, and expert review meet their targets.
- Every accepted fix links to an entry in `docs/PRODUCT_INSIGHTS.md`.

Failure keeps feature development frozen. Fix only blockers and high-severity findings, then repeat
the affected tasks with new participants.

### Gate B: expansion decision

- The next journey is selected from accepted evidence, not roadmap order.
- A prototype validates the user job before production implementation.
- Career Mission, Interview, GitHub, LinkedIn, Portfolio, or recruiter expansion each requires its
  own promotion decision.
- Existing architecture is reused; passing this gate is not permission to create parallel models.

### Gate C: private beta

- Gate A passes and every beta-visible route passes production readiness checks.
- Consent, privacy, deletion, support, monitoring, and incident ownership are operational.
- The 45-person cohort and measurement plan are confirmed.
- Hidden experimental routes remain inaccessible unless separately approved.

### Gate D: public launch

- Private-beta activation, completion, trust, return, and application-readiness outcomes meet the
  targets approved at the Gate C review.
- No unresolved product blocker, critical security issue, payment reconciliation issue, or required
  migration remains.
- Operational owners approve support, provider capacity, observability, rollback, and incident plans.
- Public claims match measured product behavior and do not promise hiring, ATS acceptance, or scores.

Engineering completion alone does not pass any launch gate.

## 12. Product decision record

Locked product decisions remain in section 20 of `docs/PRODUCT_REQUIREMENTS.md`. Record only evidence
and proposed changes here during PV-1.

```text
Observation:
Participant/session:
Task and visible state:
What happened:
Severity:
Repeated in sessions:
Evidence:
Proposed change:
Expected user outcome:
Metric affected:
Trade-off:
Decision: pending / accepted / rejected
Owner:
Review date:
```

A proposal becomes a locked product decision only after the PV-1 review and then belongs in the PRD,
not in a second decision system. Evidence and post-release results remain in
`docs/PRODUCT_INSIGHTS.md`.

## 13. Exit criteria

PV-1 is complete only when:

- Twenty moderated sessions are completed and summarized in two rounds of 10.
- Session scorecards, category distributions, and the three time-to-value metrics are calculated.
- Every blocker and high-severity finding has an owner and resolution decision.
- Terminology changes are backed by repeated observations or a safety risk.
- The Career Mission hypothesis is tested as a wireframe or prototype, not shipped by assumption.
- The recruiter, hiring-manager, ATS-specialist, and career-coach reviews meet the expert-review gate.
- The team can answer which step creates the most value and which step creates the most confusion.
- All accepted findings are traceable in the Product Insights Log.
- Launch Gate A passes.
- The next product sprint is selected from observed evidence.

Possible outcomes:

1. **Proceed to Career Mission:** Users complete tailoring and need a clearer job-specific home.
2. **Fix the current journey:** Repeated confusion blocks or weakens Resume-to-tailoring completion.
3. **Validate Interview next:** Users complete tailoring and consistently ask for preparation after
   applying; a separate interview promotion review is then required.

## 14. Current status

Codebase audit, terminology inventory, information-architecture hypotheses, Career Mission discovery,
Interview audit, metrics, and this protocol are complete.

Real-user sessions, Product Council reviews, and expert reviews have not been run by Codex.
Participant recruitment, consent, observation, professional review, beta approval, and the PV-1 exit
review remain human-controlled product work.
