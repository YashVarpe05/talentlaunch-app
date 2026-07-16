# TalentLaunch Career OS Blueprint

Status: Product contract for connected career journeys

This document defines how TalentLaunch behaves as one product. It does not create a second backend
architecture, Resume schema, evidence model, editor, or permission system. Runtime details remain in
`docs/ENGINEERING.md`; the product requirements remain in `docs/PRODUCT_REQUIREMENTS.md`.

## 1. Product Decision

TalentLaunch is an evidence-first Career OS. Its purpose is to turn a candidate's professional facts,
external evidence, and job goals into reviewable improvements and application-ready artifacts.

The product has one authored source of truth and one derived intelligence view:

- **Authored truth:** the current immutable Base Resume version and its canonical Resume JSON.
- **Derived intelligence:** `UnifiedCareerProfile` v1.3 and its `evidenceGraph`.

The Base Resume is not replaced by a generic profile record. The Unified Career Profile is not edited
directly. It is rebuilt from source fingerprints and explains what the sources support, contradict, or
leave incomplete.

Two product terms map to existing architecture:

- **Career Graph** means the existing `UnifiedCareerProfile.evidenceGraph`. Do not create another graph.
- **Career Mission** means an application-centered view composed from an Application, its job
  description, the selected Base Resume or variant, current evidence, and readiness results. It does
  not require a second application table or a new canonical schema.

## 2. Product Promise

For any important career claim or recommendation, TalentLaunch should answer:

1. What did we find?
2. Why does it matter for this person or role?
3. What evidence supports it?
4. How confident are we?
5. What should the user do next?
6. What will change if the user approves?

No score, suggestion, or status should imply employer intent, hiring probability, or verified expertise
without evidence.

## 3. Career OS Layers

| Layer | Purpose | Authority | Existing contract |
| --- | --- | --- | --- |
| Source records | Preserve facts supplied or connected by the user | Source-owned | Resume, GitHub, LinkedIn, portfolio, projects, applications |
| Canonical career record | Hold the user's authored professional narrative | User-owned | Base Resume and canonical Resume JSON |
| Evidence and intelligence | Compare sources, calculate completeness, surface conflicts | Derived, read-only | `UnifiedCareerProfile` and `CareerEvidenceGraph` |
| Job context | Describe what a specific employer or role asks for | Relevance only, never candidate proof | Application and job description |
| Working change | Let the user edit or tailor without changing the Base Resume | User-controlled draft | Builder draft and Resume variant |
| Published artifact | Produce a specific application-ready output | Immutable after publication | Resume version, certified variant export, application snapshot |

The presentation layer may combine these layers, but it must not blur their authority. A job description
can make a skill relevant; it cannot prove the user has that skill. GitHub can support a technical claim;
it cannot rewrite the Resume. AI can propose wording; it cannot create facts.

## 4. Inputs and Their Role

| Input | What it contributes | What it cannot do |
| --- | --- | --- |
| Base Resume | Identity, experience, education, skills, projects, accomplishments | Verify every claim by itself |
| Public GitHub | Repositories, languages, activity, project and skill evidence | Write to GitHub without OAuth and explicit action |
| Member-provided LinkedIn data | Branding, headline, About, experience and skill consistency | Be scraped or treated as independent proof merely because it is listed |
| Portfolio analysis | Public project presentation, discoverability, UX, performance and links | Modify the website automatically |
| Project Library and generated projects | Project ownership and implementation evidence | Prove impact not present in source evidence |
| Applications and job descriptions | Role requirements, terminology, deadlines and process state | Become candidate evidence or silently change the Base Resume |
| User confirmations | Resolve ambiguity and authorize a proposed change | Rewrite historical source records |

## 5. Outputs

The same career model supports different outputs without duplicating candidate data:

- General Resume report and prioritized improvement plan.
- Role-specific job match and evidence gap report.
- Reviewable tailored Resume variant.
- Certified PDF and DOCX exports.
- Application kit, cover letter, follow-up, and interview preparation.
- GitHub, LinkedIn, and portfolio recommendations routed to the relevant workflow.
- Career Mission readiness state.
- A cross-platform evidence and completeness view.
- A ranked next-action queue for the dashboard.

## 6. System Flow

```mermaid
flowchart TD
  R["Base Resume and immutable versions"]
  G["Public GitHub evidence"]
  L["Member-provided LinkedIn data"]
  P["Portfolio analysis"]
  J["Projects"]
  A["Applications and job descriptions"]
  U["Unified Career Profile v1.3"]
  E["Existing Evidence Graph"]
  Q["Prioritized review queue"]
  B["Builder draft"]
  V["Tailored Resume variant"]
  X["Certified application artifact"]

  R --> U
  G --> U
  L --> U
  P --> U
  J --> U
  A --> U
  U --> E
  E --> Q
  A --> Q
  Q -->|"User chooses a change"| B
  B -->|"User accepts and saves"| V
  V -->|"Freshness and export checks pass"| X
  X --> A
```

## 7. Automation and Approval Policy

### Universal AI Review Pattern

Every AI-generated recommendation or proposed change uses one review contract across Resume,
tailoring, GitHub, LinkedIn, portfolio, cover letters, and future journeys:

1. **Proposal:** Identify the exact source, section, block, and proposed change.
2. **Evidence:** Cite the candidate fact and job requirement that justify the proposal.
3. **Impact:** Explain the user value, confidence, effort, risk, and bounded expected effect.
4. **Review:** Show the complete before and after state before mutation.
5. **Decision:** Let the user accept, reject with a reason, skip, or edit the proposal.
6. **Outcome:** Show the measured score or state change after the decision is persisted.

The pattern is a shared product behavior, not a new AI service. Existing recommendation contracts may
use different field names, but their presentation and approval workflow must satisfy all six questions.
Projected impact must never be presented as an achieved result. A score changes only after the saved
document has been analyzed again by the existing deterministic engine.

### May happen automatically

- Validate and parse a Resume upload.
- Create an immutable Resume version after a successful upload transaction.
- Read public GitHub data and user-submitted LinkedIn or portfolio data.
- Calculate deterministic scores, source fingerprints, matches, conflicts, and completeness.
- Build a new Unified Career Profile version when a source fingerprint changes.
- Mark a variant or readiness result stale when its Base Resume or job context changes.
- Rank existing recommendations into one next-best action.
- Refresh derived analytics and product telemetry.

### Requires explicit user approval

- Apply any AI-generated wording.
- Add, remove, or change a Resume fact.
- Resolve a cross-source conflict.
- Create or replace a tailored Resume variant.
- Publish a new Base Resume version from Builder changes.
- Send, submit, post, export, or write to an external service.
- Treat user-supplied clarification as a confirmed fact.

### Never happens

- Silent Base Resume overwrite.
- LinkedIn scraping.
- Adding a job-description keyword without defensible user evidence.
- Promoting an AI inference to verified evidence.
- Automatically applying to a job.
- Reusing evidence from one experience or project in another context.
- Showing a stale tailored Resume as ready to submit.

## 8. Source Change Orchestration

The Career OS should react to source changes through the existing transactional outbox pattern. Product
orchestration must use idempotent source fingerprints; event delivery alone is not proof that a rebuild
is needed.

| Source change | Derived action | User-facing effect |
| --- | --- | --- |
| Base Resume version published or restored | Rebuild profile; mark old variants and matches stale | Explain which journeys need refresh |
| GitHub scan completed | Rebuild technical evidence | Show newly supported or unsupported claims |
| LinkedIn analysis completed | Rebuild branding and consistency evidence | Show cross-profile differences for review |
| Portfolio analysis completed | Rebuild project and public-proof evidence | Update project and completeness recommendations |
| Project generated or linked | Rebuild project evidence | Offer supported Resume project updates |
| Application or JD changed | Recompute only that job context; mark linked variant stale | Keep general Resume quality unchanged |
| Suggestion approved or rejected | Record decision and feedback | Update queue state without mutating a source |
| Variant certified and exported | Record artifact snapshot on the Application timeline | Show which Resume was used and when |

Current outbox delivery primarily supports analytics. The next implementation sprint should add a
bounded orchestration consumer only where current source mutations do not already refresh the required
derived state. It should not introduce a general-purpose event platform.

## 9. Primary Journey: Job Tailoring

Job Tailoring is the next complete user journey. It reuses the existing Application, job intelligence,
Resume variant, Builder, review, freshness, and export contracts.

### Step 1: Choose a real target

The user starts from either:

- an existing Application with a saved job description;
- a pasted or uploaded job description that can become an Application; or
- a clearly labeled practice role that cannot be confused with a real opening.

Primary action: **Analyze this role**.

### Step 2: Understand the role

TalentLaunch extracts and displays:

- role, company, location, employment type, and seniority when present;
- required, preferred, and optional skills;
- responsibilities and outcome expectations;
- education and experience requirements;
- recruiter language and role-specific terminology.

The user can correct extraction errors before tailoring begins.

### Step 3: Compare evidence

The report keeps two scores separate:

- **Resume Quality:** general document quality independent of the job.
- **Job Fit:** visible, defensible evidence against this job description.

Every gap is classified as:

- **Supported:** evidence exists and can be emphasized.
- **Needs clarification:** related evidence exists but is incomplete or ambiguous.
- **Needs evidence:** the job asks for it, but connected sources do not support it.
- **Not applicable:** the requirement should not be forced into this Resume.

Primary action: **Review the tailoring plan**.

### Step 4: Build a reviewable plan

The plan is ordered by expected relevance and evidence confidence. Each item includes:

- exact target section or block;
- current text;
- proposed text or structural action;
- requirement being addressed;
- supporting source evidence;
- confidence and expected score range;
- estimated time, truth risk, and return on effort;
- any clarification needed from the user.

The current-to-potential score is bounded to the Job Match estimate so overlapping recommendations are
not double counted. A deterministic verifier rejects duplicate, unsupported, or incomplete plan items.
No change is applied in this step.

### Step 5: Create an isolated review draft

Before the first proposal can be accepted, TalentLaunch creates a sparse draft variant linked to:

- one immutable Base Resume version;
- one Application or practice target;
- the job-description fingerprint;
- the generated tailoring report.

This row is the isolation boundary for JT-4. It may begin with a generated working name and `draft`
status. The Base Resume and the general Builder draft remain untouched. In product language, JT-5
still owns naming, finalizing, and promoting the reviewed draft into the user's tailored variant.

Primary action: **Open in Builder**.

### Step 6: Review in the Builder

The Builder opens on the first unresolved recommendation, with the job context already active. The user
reviews one exact change at a time:

1. Locate the target block.
2. Show before, after, reason, evidence, and score impact.
3. Accept, edit, reject, or answer one clarification.
4. Recalculate Resume Quality and Job Fit.
5. Move to the next recommendation.

The Builder remains the one editing workspace. Job Tailoring must not create another editor.

### JT-4: AI Review Workspace

JT-4 is a review layer inside the existing Builder, not a new route, editor, AI endpoint, diff engine,
score engine, or persisted recommendation schema. It consumes the verified JT-3 plan and the isolated
application-linked draft from Step 5.

#### Entry and authority

- Applications passes only owned opaque identifiers: Application, intelligence snapshot,
  recommendation, and review-draft variant IDs.
- The Builder resolves those identifiers on the server and verifies user ownership, Base version,
  job fingerprint, plan fingerprint, and variant freshness.
- Recommendation content sent by the browser is display state, never mutation authority.
- A stale plan or draft blocks acceptance and offers one recovery action: refresh the role analysis or
  rebase the review draft.

#### Workspace hierarchy

The Resume document remains the visual focus. The review layer adds only:

1. A compact progress header with reviewed count, unresolved count, remaining potential, and estimated
   time.
2. One active proposal targeted to an exact Builder block.
3. Before and after content with word-level additions and removals.
4. A concise explanation of requirement, evidence, confidence, impact, effort, and truth risk.
5. Accept, reject, skip, and edit actions.
6. A next action labeled by value, for example `Next highest impact: +2 Job Fit, 2 min`.

The outline may show unresolved proposal counts, but it must not compete with the document. Selecting a
proposal scrolls to and highlights its target with reduced-motion support. The Inspector presents the
review details; it does not duplicate the full JT-3 plan.

#### Decision semantics

| Decision | Document effect | Durable record | Next state |
| --- | --- | --- | --- |
| Accept | Apply the exact reviewed text to the isolated draft | AI feedback plus idempotent Application event | Save, re-analyze, then advance |
| Edit | Apply the user's reviewed revision to the isolated draft | `edited` feedback with encrypted correction plus Application event | Save, re-analyze, then advance |
| Reject | No document mutation | `rejected` feedback with a required reason code | Advance |
| Skip | No document mutation | `ignored` feedback | Advance; item remains available |

Rejection reasons are a bounded vocabulary: `not_accurate`, `does_not_fit`, `too_long`, `too_formal`,
and `other`. Free text is optional, bounded, treated as private Resume data, and never placed in general
telemetry.

An accepted item is complete only after the existing optimistic Builder save succeeds and the latest
analysis is returned. If saving or analysis fails, the item stays current and exposes retry; progress
must not advance optimistically.

#### Progress and score behavior

- Progress is derived from the verified plan and durable decisions, not a separate counter.
- Potential gain is the remaining bounded plan estimate; it is labeled `potential`, never `earned`.
- Resume Quality and Job Fit remain separate.
- After an accepted or edited change, the existing intelligence engine recalculates both scores.
- Any count-up animation interpolates only between measured before and measured after values, respects
  reduced motion, and never steps through invented intermediate analyses.
- If a measured score falls, the UI reports that result honestly and keeps Undo available.

#### Timeline behavior

JT-4 records review decisions on the Application timeline with an idempotency key derived from the
Application, plan fingerprint, recommendation, decision, and draft revision. Builder save/version
events remain the Resume history. Career/Profile Sync is not updated merely because wording was
accepted; derived career evidence refreshes only after the appropriate Resume variant or Base version
is finalized in the existing lifecycle.

#### Responsive and accessible behavior

- Desktop uses document plus contextual Inspector; it does not add a fourth permanent column.
- Tablet uses the existing Inspector drawer.
- Mobile uses `Resume` and `Review` tabs with a sticky decision bar and no horizontal diff overflow.
- Decision controls are keyboard reachable; focus moves to the next target only after persistence.
- Diff meaning is available in text and is not communicated by color alone.
- Live score and progress updates use a polite live region; rejection dialogs trap and restore focus.

#### JT-4 completion rules

JT-4 is complete only when:

- a verified JT-3 plan opens an owned, isolated review draft at the highest-return actionable item;
- every proposal shows proposal, evidence, impact, review, decision, and measured outcome;
- accept and edit update only the exact canonical target and cannot mutate the Base Resume;
- reject reasons and skip decisions persist through existing feedback and Application-event contracts;
- stale plans, stale Base versions, unsupported facts, save conflicts, and analysis failures are
  recoverable without losing the user's decision;
- progress resumes correctly after refresh and advances only after durable outcomes;
- desktop, tablet, mobile, keyboard, screen-reader, reduced-motion, and no-horizontal-overflow checks
  pass;
- focused unit, route, Builder integration, and end-to-end tests pass without adding a new schema.

JT-4 explicitly excludes final variant naming/promotion, application-package generation, readiness,
interview preparation, autonomous edits, multi-agent editing, and changes to scoring methodology.

### Step 7: Verify readiness

A variant can be marked **Ready to apply** only when:

- it is current against both the Base Resume and job fingerprint;
- PDF and DOCX export verification pass;
- no unresolved export blocker remains;
- unsupported target keywords have not been inserted as facts;
- the user confirms the final artifact.

A score below a target is a warning, not an artificial blocker. TalentLaunch must never inflate content
to promise a 90+ score.

### Step 8: Return to the Career Mission

The Application records the selected Resume variant and export snapshot. The user sees the next useful
step, such as completing the application, preparing for an interview, or scheduling a follow-up.

## 10. Career Mission View

A Career Mission is a product composition, not a new source of truth.

It combines:

- Application identity and stage;
- job-description fingerprint and extracted requirements;
- Base Resume version and selected variant;
- general Resume Quality;
- job-specific evidence fit;
- export readiness and staleness;
- GitHub and portfolio evidence relevant to the role;
- application events, deadlines, follow-ups, and interview preparation.

The view should present a small readiness checklist instead of one opaque success number:

| Dimension | Example state |
| --- | --- |
| Resume quality | Strong / Needs work / Unavailable |
| Job evidence fit | Strong / Possible / Stretch |
| Tailored variant | Missing / Draft / Current / Stale |
| Export integrity | Unverified / Passed / Blocked |
| Application completeness | Incomplete / Ready |
| Interview preparation | Not started / In progress / Ready |

The route and database remain compatible with Applications. The interface may use “Career Mission” as
the focused detail experience while retaining familiar “Applications” navigation.

Job comparison is evidence-backed rather than keyword-only. Each normalized requirement maps to
visible Resume proof, connected-but-hidden proof, weak proof, or a genuine gap. External evidence can
increase verification confidence but cannot inflate the Resume ATS score until a reviewed variant
surfaces that evidence truthfully. Tailoring remains a proposed, user-approved action.

## 11. Connected Source Journeys

Every source journey ends in evidence or a reviewable Builder action. None creates a separate profile.

### GitHub journey

Connect or refresh -> inspect repositories -> verify project and skill evidence -> show unsupported
Resume claims -> propose exact Resume project or skill changes -> review in Builder.

### LinkedIn journey

Provide current profile data -> assess headline, About, experience, skills, and consistency -> explain
branding gaps -> propose copy for the user to apply manually -> optionally route Resume consistency
changes to Builder.

### Portfolio journey

Analyze the public site -> inspect project discoverability, content, SEO, accessibility, and consistency
-> connect supported projects to evidence -> propose portfolio actions or exact Resume changes.

### Application journey

Save role and JD -> analyze requirements -> select or create current variant -> certify export -> record
artifact -> guide interview and follow-up tasks.

## 12. Dashboard Behavior

The dashboard is a decision surface, not a summary of every module. It should rank one primary action
using current state, staleness, deadlines, evidence confidence, and expected impact.

Example priority order:

1. Resolve a blocked or stale application artifact near a deadline.
2. Finish an in-progress tailoring review.
3. Fix the highest-impact Base Resume issue.
4. Review new high-confidence evidence from a refreshed source.
5. Complete a missing high-value source connection.

Completed or rejected work must not return unless its source fingerprint changes materially.

## 13. Current State and Gaps

| Capability | Current state | Product gap |
| --- | --- | --- |
| Canonical Base Resume | Implemented | Keep visually explicit across journeys |
| Unified Career Profile v1.3 | Implemented | Refresh orchestration is not consistently product-visible |
| Evidence Graph | Implemented | Needs a shared presentation language across routes |
| Approval suggestions | Implemented | JT-4 routes verified plans into an isolated Builder review draft and records decisions |
| Job match intelligence | Implemented through JT-4 | Validate whether users understand evidence, potential impact, and the Builder handoff |
| Saved Application JD in Checker | Implemented | Needs continuation into variant creation and mission readiness |
| Sparse Resume variants | Implemented | Entry and progress states need stronger journey context |
| Variant freshness and export checks | Implemented | Stale reasons need clear recovery actions in Applications |
| Builder focused handoff | Implemented for report and job-tailoring recommendations | Validate exact-target comprehension and recovery behavior with real users |
| Application intelligence and events | Implemented | Use existing state for a Career Mission prototype only after PV-1 evidence |
| Domain event outbox | Implemented for durable delivery | Add only the minimum derived-state orchestration still missing |

## 14. Explicit Non-Goals

Do not build any of the following as part of Career OS:

- a second canonical Career JSON;
- a second evidence graph;
- an autonomous profile mutator;
- a second Resume editor for tailoring;
- a separate scoring engine for Career Missions;
- a user-facing Career Memory product that duplicates current profile and timeline views;
- LinkedIn scraping;
- automatic job application submission;
- a generic workflow engine or speculative multi-agent layer.

## 15. Delivery Order

### Sprint 1: Job Tailoring Journey

- Unify entry from Application, Checker, and Builder.
- Present extracted job requirements for correction.
- Build the evidence-classified gap report.
- Create a linked sparse variant and tailoring plan.
- Open Builder on the exact first recommendation.
- Accept or reject changes through the existing review workflow.
- Recalculate scores and certify the final export.
- Return the artifact and readiness state to the Application.

Complexity: Large. Most domain primitives already exist; the work is orchestration and product UX.

### Sprint 2: Career Mission Readiness

- Compose application, variant, match, export, evidence, and timeline state.
- Show stale reasons and exact recovery actions.
- Rank the next application action.

Complexity: Medium.

### Sprint 3: GitHub to Builder Journey

- Route supported technical evidence and unsupported claims into exact reviewable changes.

Complexity: Medium.

### Sprint 4: LinkedIn to Builder Journey

- Keep LinkedIn changes manual while routing Resume consistency changes through Builder.

Complexity: Medium.

### Sprint 5: Portfolio to Builder Journey

- Connect project evidence and public presentation gaps to the correct destination.

Complexity: Medium.

### Sprint 6: Career Dashboard

- Replace module summaries with one evidence-aware next-action queue.

Complexity: Medium.

## 16. Success Measures

- Percentage of job analyses that create a linked variant.
- Percentage of created variants that reach current, export-certified state.
- Median time from selecting a JD to a ready artifact.
- Recommendation review, acceptance, edit, and rejection rates.
- Percentage of accepted changes with visible source evidence.
- Rate of stale variants recovered before export.
- Percentage of Applications with an exact Resume artifact recorded.
- User-reported trust in explanations and evidence.
- Zero silent source mutation and zero unsupported fact promotion.

## 17. Product Acceptance Rules

The Career OS blueprint is being followed only when all of these remain true:

- The Base Resume is the only authored canonical career record.
- Unified Career Profile remains a versioned, fingerprinted, derived read model.
- Career Graph uses the existing Evidence Graph contract.
- Applications and job descriptions establish relevance, not proof.
- Every AI-authored change is previewed and explicitly approved.
- Every external-source recommendation identifies its evidence and destination.
- Job Tailoring creates a variant instead of changing the Base Resume.
- Builder is the only editing workspace.
- Stale artifacts cannot appear ready to submit.
- Each journey ends with one clear next action and returns to the same career model.

## 18. Next Product Boundary

JT-4 is implemented. The next phase is **PV-1: Product Validation**, defined in
`docs/PRODUCT_VALIDATION_PV1.md`.

Freeze new candidate feature work while the product team observes the complete Resume-to-tailoring
journey with real users. Validate terminology, next-action clarity, evidence trust, Base Resume versus
Application Resume comprehension, and the Career Mission hypothesis. Interview Intelligence remains
hidden and admin-only until a separate promotion review confirms demand, access, payment, persistence,
and candidate E2E readiness.
Then add resumable progress, edit/skip decisions, rejection reasons, responsive behavior, and polish.
Reuse the current Builder, variant, improvement, feedback, Application event, and analysis contracts.
Do not add a new schema until a concrete persistence gap is proven.
