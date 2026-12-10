# TalentLaunch Engineering Guide

This document describes the implementation that is currently enforced by code and tests.
It is not a product roadmap.

## Runtime architecture

TalentLaunch is a Next.js 16 App Router application using:

- Clerk for identity and browser sessions.
- Supabase Postgres and private Storage through a server-only service-role client.
- Razorpay for plan payments and project unlocks.
- A provider-neutral AI orchestrator with encrypted database configuration and environment fallback.
- GitHub OAuth for user-authorized writes and the public REST API for read-only enrichment.

The preferred dependency direction is:

```text
Page or API route
  -> domain service
    -> repository or provider adapter
      -> Supabase, Clerk, Razorpay, GitHub, or AI provider
```

Compatibility routes may call an older domain helper, but database access remains server-only.
Do not remove a compatibility path until production data has been migrated and its callers have
been measured as unused.

## Frontend experience layer

Authenticated routes inherit `AppShell` and consume TalentLaunch-owned primitives from
`src/components/ui`. Third-party component APIs do not cross into feature modules. Native HTML and
CSS are preferred for standard controls and motion; new frontend dependencies require a measured
interaction need and the decision process in `docs/FRONTEND_EXPERIENCE_PLATFORM.md`.

Dialogs portal to the document body and own focus trapping, scroll locking, Escape handling, and
focus restoration. Shared confirmation, toast, pending, form-field, empty, and processing states
must be reused instead of creating route-local versions. Domain-specific evidence, score, diff,
timeline, and editor components remain local until at least two routes share the same behavior and
data contract.

## Authentication and authorization

- `src/proxy.ts` protects dashboard navigation.
- API routes call `getAuthUserId()`, `requireFeature()`, or an admin authorization helper.
- `getAuthUserId()` verifies `app_users.account_status` and fails closed on unexpected production
  database errors.
- Every exported admin Server Action re-checks `getCurrentAdmin()`; page access alone is not
  considered authorization.
- Client mutations use `useAuthenticatedFetch()` so the active Clerk bearer token accompanies the
  same-origin cookie session.

## API contract

All route handlers are wrapped by `withApiContract()` in `src/lib/api-contract.ts`.

Successful JSON responses include compatibility fields plus:

```json
{
  "data": {},
  "meta": {
    "requestId": "uuid-or-supplied-id",
    "timestamp": "ISO-8601",
    "schemaVersion": "1.0"
  }
}
```

Errors use `application/problem+json` with `status`, `code`, `detail`, `requestId`, `timestamp`,
and `retryable`. Unsafe methods receive same-origin CSRF validation unless the route authenticates
an external webhook or cron credential. JSON readers enforce byte limits before parsing.

Resume Foundation endpoints under `/api/v1` use the same transport contract with domain-specific
error codes. Older `/api/resume/*` routes remain for product compatibility.

## Canonical Resume JSON

`CanonicalResumeDocument` in `src/lib/resume-foundation.ts` is the only canonical Resume Object.

```text
secure upload
  -> PDF/DOCX extraction and OCR fallback
  -> parser envelope and confidence
  -> CanonicalResumeDocument
  -> immutable resume_versions row
  -> intelligence, report, builder, variants, tailoring, interview, GitHub evidence
```

`base_resumes.parsed_data` and checker metadata are compatibility projections synchronized from
`resume_versions.document_json`. New modules must consume the canonical document instead of
introducing another embedded resume schema.

## Resume modules

- `resume-document-extractors.ts`: PDF, DOCX, OCR and document intelligence representation.
- `resume-parser.ts`: sections, entities, skills, timelines, normalization and confidence.
- `resume-service.ts`: secure upload sessions, parsing, version publication and recovery.
- `resume-repository.ts`: Resume Foundation persistence and ownership-scoped reads.
- `resume-intelligence.ts`: fixed methodology engines, scores, evidence and recommendations.
- `resume-checker.ts`: compatibility report checks consumed by the current workbench.
- `resume-intelligence-legacy.ts`: adapter from the fixed methodology to the existing report shape.
- `resume-builder-repository.ts`: drafts and variants tied to a Base Resume version.
- `resume-builder-sources.ts`: a bounded, read-only source inventory used before Base Resume
  creation. It maps existing profile fields, user-provided LinkedIn imports, public GitHub scans,
  generated projects, and application roles into onboarding suggestions without creating another
  profile schema.
- `resume-variants.ts`: deterministic section and presentation patching.

The Builder follows a collector -> planner -> review -> publish flow. Source collection and missing
field recommendations are deterministic. A user must explicitly review detected values before the
existing Resume parser/checker publishes Base Resume version 1. GitHub refreshes are user-triggered
and read-only. LinkedIn content comes only from the member's PDF, data export, manual input, or an
approved official API; the Builder never scrapes profile pages. AI can improve approved lines after
the canonical Resume exists, but it cannot overwrite source records or bypass version publication.
The active Builder re-runs the same deterministic parser and Resume Intelligence methodology after
a bounded debounce. It returns only score, section, and recommendation projections; no analysis row
or Resume version is written until the user publishes. Recommendation fixes reuse the shared Resume
Improvement contract and require an explicit before/after approval.

Builder drafts persist both canonical `document_json` and derived Markdown. Structured forms write
the canonical document; direct canvas edits pass through the parser and ID reconciler before the
server returns the authoritative document and Markdown. The `revision` column provides optimistic
concurrency, and Builder publication reads the owned persisted draft at that exact revision before
creating an immutable Resume version. Legacy checker clients may still publish Markdown directly.
Canonical section, entry, and bullet IDs are projected into Tiptap node attributes. Canvas saves send
a bounded, validated identity snapshot so the server can restore those IDs before reconciling parsed
Markdown; generated editor-only IDs are never derived from array indexes. Selection, caret offsets,
active inspector, and bounded structural history live in the Builder reducer. Tiptap retains text
history, while section insertion, removal, visibility, and movement restore complete editor snapshots.
Each structural snapshot records the current Tiptap undo depth, so undo and redo cross text and
structure boundaries in user-visible order. Authoritative server hydration is excluded from Tiptap
history, and the selection engine is the sole owner of the active Inspector context.
Server hydration preserves the live selection and scroll position, and export/semantic preview waits
for the authoritative draft whenever canvas Markdown has not yet been reconciled.
Autosave uses one immutable in-flight snapshot and one replaceable pending snapshot. Every snapshot
includes canonical JSON, Markdown, source, editor identities, presentation, hidden sections, title,
role, and active variant so content from different generations cannot be mixed. A bounded retry is
allowed only for network failures, 408, 425, 429, and retryable 5xx responses; identical replayed
writes return the current server draft without incrementing its revision. Revision conflicts pause
autosave until the user reviews differences, reloads the latest draft, saves the local work as a
variant copy, or retries explicitly. Discard and variant restore use the same revision precondition.
When a new Base Resume version makes the stored draft stale, the API withholds that draft's content
but still returns its numeric `revision` as an opaque compare-and-swap precondition. This lets the
client replace or discard the stale row without reading old Resume data. Hidden-section payloads are
validated as a bounded whole and rejected when malformed or oversized; they are never truncated.
Application-linked variant restore reads the current Builder revision before posting, so an
intervening edit produces a conflict instead of being overwritten. Variant creation and update do
not activate drafts implicitly. Explicit activation requires `expectedDraftRevision`, verifies the
current Base version, and advances the draft revision with the same compare-and-swap boundary.
The Builder flushes on reconnect, hidden-tab transitions, and `pagehide` where the browser permits.
`sessionStorage` contains only allowlisted editing context (opaque IDs, caret offsets, panel modes,
zoom, and scroll); Resume text, canonical JSON, hidden sections, titles, and job context remain out of
browser storage. The complete Builder surface is marked private for session-replay tooling.
The ATS-safe layout action changes only deterministic presentation settings and section order. The
90+ indicator projects the existing recommendation deltas with an overlap warning; it never changes
the fixed scoring methodology or invents candidate evidence.

The Builder improvement queue joins current Resume Intelligence recommendations to the latest
ownership-scoped Career Evidence Graph. Planning and evidence selection are deterministic; the AI
receives only selected claim IDs resolved by the server plus facts explicitly confirmed by the user.
Applications and job descriptions are relevance context, never candidate proof. Unsupported numbers,
dates, URLs, organizations, and known technologies block application, and every accepted change is
re-analyzed instead of promising a guaranteed score.

The Builder loads owned saved application JDs through a narrow application query and combines them
with ten deterministic practice role targets ranked against the current Base Resume. Practice targets
are labelled as simulated rather than live vacancies. Selecting a JD feeds the existing job-match,
editor-improvement, and application-linked variant paths without changing the general Resume score.
Variant creation resolves saved-application context from the owned database row, then re-runs the shared
Builder analysis and certifies both PDF and DOCX exports on the server. The resulting versioned readiness
snapshot keeps Resume Quality, Job Fit, and export integrity separate; client-supplied scores are ignored.
The working draft may reference one active variant. Reopening a variant merges its sparse patch onto the
current Base Resume, while updates use the stored timestamp for optimistic concurrency and re-run server-side
analysis and export certification. Certified variant downloads reconstruct the exact stored variant from its
immutable Base version; linked Applications expose that same artifact instead of exporting browser draft state.
Variant certification also records the Base version and a hash of the owned application role, company, and job
description. Freshness is derived at read time: a newer Base version, changed application context, missing
application, or legacy report without verification context disables export. Rebase is an explicit user action;
the rebased draft must be reviewed and re-certified before it becomes downloadable again.
Rebasing uses the variant's immutable Base version as the merge base. Non-overlapping section changes are
combined deterministically; competing header, section, removal, or ordering changes block restore until the
user chooses the current Base content or the tailored variant content for every conflict.

Resume templates are presentation settings on the canonical Resume JSON, not separate document
schemas. `resume-template-model.ts` creates the semantic header, section, entry, date, detail, and
bullet projection consumed by both the Builder preview and PDF export. Existing template IDs remain
backward compatible. `getResumePrintLayout()` owns the print measurements used by the editor canvas,
semantic preview, and PDF renderer so margins, type scale, line height, and spacing stay aligned.
All production formats stay single-column, keep contact links visible, and avoid
headers, footers, tables, graphics, and text boxes. The editable Tiptap canvas remains available as an
explicit edit mode; the default preview is the export-oriented semantic rendering.
PDF and DOCX exports both consume that semantic model. Builder export certification re-parses each
artifact with the production parser and reports Draft, PDF, and DOCX scores separately. The `90+ verified`
state requires all three scores to reach the target and both artifacts to preserve text, sections, contacts,
links, and readable section boundaries; page-length warnings remain advisory rather than changing the
fixed intelligence score.

The compatibility adapter is active code. Its name describes the report surface, not a second
intelligence methodology.

## Applications and tailoring

Applications own company, role, job description, status, generated kit and interview preparation.
The checker accepts an application ID only after an ownership-scoped lookup. Tailored drafts and
variants retain their Base Resume version so comparisons are reproducible.

`src/lib/job-profile.ts` owns the canonical job-only interpretation used before Resume comparison.
Text, PDF, DOCX, and public HTTPS job pages enter through `/api/job-tailoring/understand`; document
inputs reuse the secure Resume parser and URL input reuses outbound SSRF protection with bounded
redirects and response bytes. The user reviews the extracted target, skills, responsibilities, and
qualifications before confirmation. Confirmed Job Profiles are stored under
`applications.metadata.jobProfile` with a source fingerprint, so any company, role, location, or JD
change makes the prior confirmation stale. Application Intelligence consumes this profile and adds
candidate evidence; it does not create a second job schema. The legacy `/dashboard/resume` page is a
compatibility redirect into this Applications journey.

`src/lib/resume-job-intelligence.ts` owns the evidence-backed comparison. Resume evidence determines
the ATS and visible match. The latest Unified Career Profile can add connected proof from GitHub,
LinkedIn, analyzed Portfolio, and Project Library records, but that proof remains `hidden` until the
Resume contains a defensible claim. Requirement results always distinguish visible, hidden, weak, and
missing evidence and include confidence, source references, an honest next action, and bounded
estimated impact. Application Intelligence snapshots include the profile version and engine version,
so stale comparisons are recomputed without introducing another requirement or evidence schema.

`src/lib/resume-tailoring-plan.ts` composes the canonical intelligence recommendation and Resume
improvement-review contracts into the JT-3 plan. It ranks actionable work by expected impact per unit
of effort, preserves evidence/conflict gates, bounds the overall potential score to the Job Match
estimate, and verifies every item before presentation. Application Intelligence schema `1.3` stores
this review-only plan in its existing JSON snapshot. JT-3 never mutates Resume JSON, creates a variant,
or applies Builder edits; those actions remain explicit later journey steps.

JT-4 reuses the Builder as an AI review workspace. Before any job-specific change is accepted, the
server creates or resolves an owned sparse `draft` variant linked to the immutable Base version,
Application, and current job fingerprint. This technical review draft protects both the Base Resume
and general Builder draft; the later variant sprint owns user-facing naming, promotion, and readiness.
The Builder accepts only server-resolved Application, snapshot, recommendation, and variant IDs. It
must reject stale fingerprints, Base versions, plans, and variants before mutation.

The review UI composes `ResumeTailoringPlanItem`, `ResumeImprovementSuggestion`, the existing word diff,
canonical Builder targeting, AI feedback, Application events, and deterministic re-analysis. It does
not introduce another recommendation or review schema. Accept/edit is complete only after optimistic
draft persistence succeeds and the saved draft is analyzed again. Rejected decisions use bounded
`reason_code` values; skip maps to the existing `ignored` feedback outcome. Application review events
use idempotency keys. Measured Resume Quality and Job Fit remain separate from projected plan impact,
and no accepted wording updates Career evidence until the existing Resume lifecycle finalizes it.

## LinkedIn intelligence

LinkedIn is an external branding and verification layer. It never replaces canonical Resume JSON.
The default member path is a normalized profile URL followed by one full-text paste or guided
section capture. An official LinkedIn data-export ZIP containing only selected career-profile
categories supported by the allowlisted parser gives wider coverage when a member already has one;
the UI tells members not to include messages, connections, or unrelated activity. Existing saved
profile PDFs and text-based browser-print PDFs remain supported fallbacks. Screenshot-only PDFs are
rejected with a route back to paste or guided capture instead of pretending that missing text was
analyzed. Talent Launch does not scrape profile pages.
A member-authorized OIDC connection may supply the current profile-photo rendition during analysis;
this does not import the member's headline, experience, skills, banner, or other full-profile
content. The deterministic engine compares member-provided profile evidence with the Base Resume
and stored public GitHub signals, then persists versioned audits and a compact Career Profile
projection. All suggested changes require user review; no LinkedIn or Resume field is overwritten
automatically.

There is no self-serve LinkedIn API that turns an arbitrary public profile URL into a complete
profile. OIDC and Verified-on-LinkedIn identity tiers remain identity/photo inputs, while any future
approved Member Data Portability or partner integration must preserve field-level provenance,
consent, source-isolated deletion, and regional/product eligibility. The `official_api`
profile-import source remains reserved for such an approved integration; it must never be backed by
a scraper, logged-in browser automation, extension, search-result enrichment, or an unverified
third-party profile provider.

The public profile URL is normalized as an identifier and consistency signal; the analysis route
never fetches it. The URL-first Coach asks for target position and competencies before evidence
selection. Suggested roles and competencies are derived deterministically from the member's Base
Resume, saved applications, and the existing role profiles. They are one-click context controls,
remain editable, and are never treated as verified career evidence or scoring inputs. When a
canonical Base Resume exists, `base_resume_draft` builds an explicitly unverified
planning draft from that Resume and stored GitHub evidence; it never presents the draft as current
LinkedIn content, independent cross-source verification, or a fetched profile. The audit remains in
LinkedIn Coach history, but it does not replace `app_users.linkedin_scan`,
`base_resumes.linkedin_scan`, Unified Profile evidence, or Career Memory evidence. Large profile
archives upload directly to a private, manifest-backed staging area. A staged object is claimed
once, replaced with a small blocker
after inspection, and removed by bounded scheduled cleanup after its signed-upload window expires.
Analysis history stores no raw upload bytes, filenames, or file hashes.

The URL-only and `base_resume_draft` states are novice-safe by contract: neither may display a
numeric profile score or imply that current LinkedIn content was checked. The result opens on a
short “not checked” explanation with one primary action to provide current profile text and one
secondary action to inspect Resume-derived starter suggestions. The secondary 14-step Coach stays
collapsed until explicitly opened. Returning to current-profile import preserves the already
answered profile URL, target job, and priority skills instead of repeating setup. Numeric scores and
the “profile content checked” badge are reserved for member-provided profile text, a supported file,
or an approved API payload that actually contains profile content.

Photo and banner review is deliberately non-biometric. It verifies the declared and detected image
type, decoded dimensions, aspect ratio, resolution, and crop readiness only. A connected profile
photo is downloaded from LinkedIn's allowlisted CDN into memory with public-network, redirect,
timeout, MIME, byte, and dimension checks; its raw bytes and expiring provider URL are discarded.
OIDC thumbnails prove current photo presence but do not prove the original upload's resolution.
LinkedIn's open API does not expose the profile banner, so the current UI does not solicit a banner
or profile-photo upload. Legacy staged-media payloads remain readable for compatibility, while a
connected profile photo is used automatically when LinkedIn returns one. The analyzer never
identifies a person or infers appearance, attractiveness,
age, gender, ethnicity, nationality, disability, emotion, personality, or another protected or
personal trait. The persisted report contains only technical metadata, provenance, and findings.

Target position and competency inputs are relevance context for optional wording assistance, not
career evidence and not scoring inputs. The deterministic audit owns the score and cross-source
facts. Resume experience comparisons match role, employer, and dates within the same local record;
AI rewrites must remain grounded to their exact source line and pass deterministic claim and
protected-trait filtering before they are returned.

Each Coach finding requires a persisted `add_to_checklist`, `keep_current`, or `confirmed` decision;
navigation alone never marks a finding reviewed. The final Coach step may email a checklist only
after every finding has a valid decision and the member presses the explicit send button. The email
contains only actions explicitly added to the checklist. Its recipient is the live verified primary
account email, never an address inferred from the LinkedIn URL. Delivery uses the encrypted Admin
email integration. A service-role-only database claim locks the same analysis row used by decision
updates, verifies every decision, stores a one-use claim token, and returns the frozen checklist
snapshot that becomes the message. The analysis UUID is the stable provider idempotency key.
Provider start and completion both compare the claim token; ambiguous outcomes stay locked for
operator reconciliation instead of risking a duplicate message.

Every persisted Coach audit also carries a versioned, user-scoped evidence snapshot for the Base
Resume, public GitHub scan, Project Library, Portfolio analysis, and application demand context.
The snapshot contains semantic digests only, never raw Resume, job-description, GitHub, or
Portfolio content. Report reads compare that snapshot with current server-side evidence and expose
one of four states: `current`, `historical`, `source_changed`, or `unknown`. Historical reports,
legacy reports without a valid snapshot, reports whose sources changed, and reports whose current
sources cannot be loaded remain readable but are non-actionable. The UI directs the member to run a
fresh analysis, and the PATCH and checklist-email routes repeat the same strict comparison before
any decision, recommendation progress, or delivery claim. Client-supplied fingerprints are never
trusted. Fenced service-role RPCs then lock the member and latest audit rows, compare the
server-produced fingerprint with the frozen audit snapshot, and bind checklist-provider fencing to
that fingerprint and its one-use claim token. The older unfenced RPCs are owner-only implementation
details. External LinkedIn changes remain unknown until the member supplies or imports fresh
LinkedIn evidence; age alone does not make a report stale.

## Job feed

The Jobs page lists open roles from public employer job boards: Greenhouse, Lever and Ashby
posting APIs, which need no credentials and link to the employer's own posting page. An Adzuna
adapter exists for broader coverage but stays disabled until a commercial licence is configured.
`src/lib/job-sources/` normalizes each board into one bounded, plain-text posting shape; HTML never
leaves the adapter. Only roles located in India, or remote roles open to India or APAC, are kept,
because remote roles scoped to another country usually need local work rights.

`src/lib/job-ingestion.ts` syncs the stalest boards first within a time budget. It upserts by
`(source, external id)` without overwriting `first_seen_at`, closes postings missing from a
successful fetch, and keeps a large board's roles open when it suddenly returns nothing. Skills
come from `buildJobProfile`, so feed postings use the same taxonomy as saved job descriptions.
Seniority is read from the title only, because descriptions mention "lead" and "senior" in ordinary
sentences. Boards are added only after a live fetch proves they publish roles open to India.

Recommendations reuse the Job Match methodology: `rankJobPostings` scores each candidate with
`matchResumeDeterministic` and `buildJobMatchIntelligence`, then adds recency, the member's stated
target role, and an early-career adjustment that ranks intern and entry roles above senior ones for
members with under three years of timeline. Fit labels describe visible Resume evidence, not hiring
probability. One snapshot per member is recomputed when the Base Resume version or the feed day
changes; it stores posting references and fit projections only.

Saving a posting creates an ordinary application through `createApplication`, with the employer link
as its source. A `(user, posting, saved)` claim row prevents duplicate tracker entries from double
clicks. The Job Profile is confirmed later through the normal Applications review. TalentLaunch
never submits applications: students apply on the employer's site.

## Journey connections

The Jobs, Applications, learning, Career and Interview Coach pages hand a student to the next step
with context, so one resume carries through the whole journey:

- A job card saves the posting as an application and opens **Applications** or the **Interview
  Coach** with `?applicationId=` set; both pages select that application only if it belongs to the
  signed-in student.
- A job card's missing skills open learning picks for exactly those skills
  (`SkillLearningPicks`, backed by `/api/v1/learning-recommendations?skill=`). The interview report
  does the same for its `missingKnowledge` and `technicalGaps`.
- `src/lib/job-demand.ts` counts how many of the student's top ten matched jobs ask for each missing
  skill, so a pick can say "Required by 4 of your top 10 jobs". The learning-catalog cron uses the
  most frequent skills in open postings to decide which skills get YouTube searches.
- Learning records are versioned: saving with an existing `id` updates status and progress, and the
  progress panel offers +25% and Mark complete.
- The seed carries freeCodeCamp beginner videos flagged `evergreen`, which pass the 24-month recency
  rule that applies to synced videos, so the video pick is never empty without `YOUTUBE_API_KEY`.
- The voice answer option is hidden when no enabled provider can transcribe audio, and the live call
  option also needs an enabled OpenAI key, so students are not offered something that fails after
  they record.

## Career agents

`src/lib/career-agent/` runs six specialist agents (Resume, Profile, Jobs, Applications, Learning,
Interview) and a coordinator that turns their output into one career plan on the dashboard. Agents
are deterministic readers of services that already exist (`getSavedCareerIntelligence`,
`getJobRecommendations`, `recommendLearningForSkills`, `getInterviewWorkspace`, and the GitHub and
LinkedIn readers). Each returns a headline, primitive facts and next actions; no agent calls a model.

- **Runs.** `career_agent_runs` holds one run per student per input fingerprint (resume version,
  GitHub and LinkedIn state, applications, completed interviews, feed day), so unchanged inputs reuse
  the last run. A run stores each agent's step and the plan, never resume text, prompts or model
  responses. Runs start after a resume upload (both paths), saving a job, finishing an interview, and
  a manual refresh. A lease column stops two requests advancing the same run.
- **Resumable and isolated.** Each step is saved when it finishes. A cut-off run resumes with the
  agents that have no result; a failing agent is retried once, then shown as unavailable while the
  others still report. `GET /api/v1/career-agent/runs/latest` advances a working run after responding.
- **Ranking.** `plan.ts` orders actions by journey priority. An action that needs a paid feature is
  shown locked and is never chosen as the next step, so a free student is not sent to a paywall first.
- **Summary.** One model call (`career_agent.plan_summary`, feature `profile_sync`, agent `career`)
  receives only the agents' facts. Its text is used only if every number in it already appears in
  those facts; otherwise the deterministic template is used.

## Unified career profile

The AI Profile Sync Engine is a versioned derived read model over the Base Resume, public GitHub
scan, user-provided LinkedIn intelligence, generated project records and applications. Source
fingerprints make refreshes idempotent, and each source change creates one reproducible profile
version. Deterministic checks own verification, conflicts, confidence and evidence; the shared AI
orchestrator may refine suggestion wording once per fingerprint but cannot alter evidence or target
sources. Approve and reject decisions are persisted separately with an audit trail. Approval never
mutates source data: Resume edits still go through the Builder and produce a new Resume version.

The Evidence Engine is embedded in that derived profile. It checks each Resume skill, experience
and project claim against independent source records and records `found`, `not_found`,
`not_connected`, or `unavailable` per source. A portfolio URL is only a connection signal until its
content has been analyzed; it is never treated as proof by itself. Evidence status and confidence
are deterministic and auditable. AI may explain the result but cannot promote a claim to verified.

## Career Memory and knowledge graph

Career Memory is an append-only projection over the Unified Career Profile and its source modules,
not a competing profile schema. Each source fingerprint atomically stores one bounded snapshot,
relational graph, and unified timeline. Graph edges reference retained nodes, carry source evidence,
and remain user-scoped behind service-role access. Goals and learning records are versioned; source
records are never changed by memory generation.

The compact AI context excludes contact details and is encrypted with `CONFIG_ENCRYPTION_KEY`.
Only career tasks that benefit from cross-module history receive it by default. Its fingerprint is
part of the provider cache key, while duplicate post-response refreshes are coalesced per user.
Users control memory and AI-context settings and can export or delete the derived projection.

## Learning recommendations

Skill-gap learning is deterministic; no model call chooses or writes a recommendation. The catalog
lives in `learning_resources` (unique `provider, external_id`, GIN index on `skills`) and is filled
by `runLearningCatalogSync` in `src/lib/learning-catalog/sync.ts` from three sources: the
hand-verified seed in `seed.ts` (official docs, NPTEL, freeCodeCamp, CS50, Cisco, and certification
pages), the public Microsoft Learn catalog (`microsoft-learn.ts`, product and subject slugs mapped
onto the skill taxonomy), and the YouTube Data API (`youtube.ts`). YouTube spends quota only on
in-demand skills, runs a medium and a long `search.list` per skill, caches each query for 14 days in
`learning_catalog_searches`, and never plans more than 80 searches in a rolling 24 hours.
`recommendLearningForSkills(skills)` in `src/lib/learning-recommendations.ts` is the one entry point
for every surface (Career dashboard gaps today; job cards and application intelligence can call it
too). Per skill it picks one course or path, one video from the last 24 months, one certification
when one exists, and the official docs, ranking free above paid, then certificate, then recency.
Every pick carries a reason string, and the seed is merged in so reads still work without the
database. "Add to my learning plan" writes through the existing Career Memory learning API; the
generic `learningPath` text remains the fallback when no resource matches.
`learning_resource_proposals` is a review queue for a future scout and is never read by users.

## Portfolio intelligence

Portfolio Intelligence imports bounded public HTML into versioned Portfolio JSON. The crawler
rejects local and private networks, validates every redirect, limits response bytes and page count,
respects `robots.txt`, and never stores executable markup. Google PageSpeed Insights supplies
hosted Lighthouse and Core Web Vitals data when configured; otherwise deterministic checks remain
available and rendered-only measurements are marked unavailable. Scoring, cross-platform
verification and recommendation priority are deterministic. AI may refine recommendation wording
but cannot change evidence, score, priority, effort, or approval status. Recommendation decisions
are atomic and audited, and no portfolio content is overwritten automatically.

## Application intelligence

Applications remain rooted in `public.applications`; Phase 14 extends that record rather than
creating a second tracker. `src/lib/application-intelligence.ts` owns the deterministic report
contract. The service resolves the linked Resume or variant and bounded GitHub, LinkedIn,
Portfolio, and Unified Profile snapshots. Each unique source fingerprint is versioned in
`application_intelligence_snapshots` and projected onto the application row for list performance.

Pipeline changes, interviews, offers, rejections, notes, and documents append immutable
`application_events`. Follow-up suggestions are idempotent and the existing reminder cron delivers
due rows atomically. Private documents never receive public Storage URLs.

## Interview intelligence

Interview Intelligence extends `resume_interview_sessions`; it does not introduce a parallel session
model. `src/lib/interview-intelligence.ts` builds the deterministic profile, readiness dimensions,
practice plan, and evidence-grounded questions from the selected Resume lineage, Unified Profile,
Career Memory, and optional Application/JD. AI can add grounded questions and refine coaching, but its
score contributes only 35 percent of answer evaluation and cannot promote invented evidence.

`interview_answer_attempts` is the append-only learning record. Ownership-checked database functions
atomically append an attempt, update the session projection, and audit completion. The versioned
`/api/v1/interviews` routes use the shared API contract, authentication, feature gate, rate limit, and
request logging. Completed sessions refresh the existing Career Memory graph and timeline.

### Interview voice

Voice answers (`POST /api/v1/interviews/[sessionId]/answer-audio`) send the raw recording (at most
3 minutes, 10 MB) to `transcribeAudio()` in `src/lib/ai-orchestrator.ts`, which uses the same key
store, fallback, and attempt log as text calls. The transcript goes through
`answerResumeInterviewQuestion`, so scoring is unchanged; audio is never stored. Live calls
(`POST`/`DELETE .../live-session`) use the OpenAI Realtime unified interface: the browser sends its
SDP offer to our API, the server adds instructions built by `buildLiveInterviewerInstructions`
(`src/lib/interview-voice.ts`, no contact details) and posts both to `/v1/realtime/calls` with the
server key, so no key or client secret reaches the browser and the CSP needs no provider origin.
Each finished answer is posted to `/answer`. Minutes are reserved in `usage_events`
(`interview_live`), refunded only after a confirmed server hangup, and start/end are recorded in
`interview_audit_log`. Gemini Live is not implemented; `getLiveCallConfig` is the seam.

## GitHub and project library

- Public profile enrichment is read-only and does not require OAuth.
- OAuth state, PKCE verifier and user tokens are protected; tokens are encrypted at rest.
- Project pushes require an owned GitHub integration and the template unlock entitlement.
- Admin project templates are centrally visible to admins and retain creator attribution.
- Public and assigned visibility is resolved server-side before templates reach the user.

## Payments

Razorpay orders are persisted idempotently by order ID. Verification binds user, order, payment,
amount and currency before granting a plan or project unlock. Webhook event IDs are claimed before
processing to prevent replay. Refunding a project unlock revokes that entitlement; legacy plan
refunds do not silently downgrade the account.

Admin revenue uses the normalized payment analytics service. Refunded, failed, cancelled and
pending rows are excluded from successful revenue.

## Admin user data integrity

The Admin user detail is a read-only operational projection over Clerk and existing product tables;
it is not another user model. Every database query is scoped by the source table's canonical owner
column and uses exact counts independently of the bounded rows rendered in the page. Billing totals
scan the complete payment ledger and use settled `final_amount` values without mixing currencies.

Each source reports live, partial, or unavailable health with a checked time, available record count,
and latest record time. A missing or inaccessible source is never presented as zero. Interview reads
fall back to the owned legacy session columns when the current intelligence migration is pending, and
user audit history uses `affected_user_id` with a legacy `target_id` fallback. Schema migrations and
provider configuration remain explicit operational actions; opening Admin never applies them.

Admin-audit retention crosses an immutable-ledger boundary and therefore uses the
`archive_expired_admin_audit_logs` database function rather than a client-side read/copy/delete
sequence. The function redacts secret-bearing JSON keys and moves at most 1,000 rows atomically. It
shares a global-then-user advisory-lock order with account finalization, which takes full row locks
before recursively anonymizing admin, recruiter, and enterprise ledgers. AI attempt and configuration
actor columns are foreign-keyed to `app_users` with `ON DELETE SET NULL`, closing delayed-write races.

## AI architecture

Product prompts call `generateText()` or `generateJSON()` in `src/lib/llm.ts`. The shared
orchestrator provides:

- encrypted database keys with environment fallback;
- feature, provider, model and key priority;
- cost, quality and latency routing;
- bounded timeout and retry behavior;
- provider and model fallback;
- circuit health and local rate controls;
- in-flight request deduplication;
- structured response validation;
- per-attempt token, latency and cost records.

Agent names such as `resume`, `github` and `career` are routing personas and telemetry dimensions.
They are not autonomous collaborating processes. Add a coordinated agent runtime only after a
specific workflow requires multiple independent decisions.

Repeated AI workflows follow [the Loop Engineering policy](../.ai/LOOP_ENGINEERING.md). A workflow
must prove an objective verifier, bounded cost, idempotent retries, external state, and explicit stop
conditions before it becomes a runtime loop. Domain loops reuse the shared orchestrator and canonical
models; they do not introduce a universal second loop engine. User-owned career data remains
approval-gated, and high-risk mutations stay deterministic and human-controlled.

## Observability and privacy

- API requests emit structured request ID, path, status and duration records.
- Unexpected API failures are sent to Sentry when configured.
- AI attempts persist provider, model, status, tokens, cost and latency without prompt content.
- Langfuse exports only `talentlaunch.ai.*` spans and applies telemetry sanitization.
- PostHog autocapture is disabled. Resume text and form input are masked.
- `performance_web_vital` records bounded Core Web Vitals by sanitized route, navigation type and device class.
- `performance_route_transition` records sanitized client-navigation `commit` and `settled` durations; use the settled phase for route p50/p75/p95 comparisons.
- Domain events use a transactional outbox and a credential-protected worker endpoint.

## Quality gates

Run before merging:

```bash
npm ci
npm run lint
npx tsc --noEmit --noUnusedLocals --noUnusedParameters --incremental false
npm test
npm run build
npm run test:e2e:prod
npm run eval:ai
```

Use the Node version in `.nvmrc` (the one CI pins). For changes that touch shared UI or timing,
`npm run qa:regression` runs the full unit and browser suites ten times with no retries and stops at
the first failure; a flake found this way is fixed at its cause, not retried.

Architecture tests enforce the API wrapper, authentication declarations, canonical Resume JSON,
database hardening, shared authenticated client requests and critical production guards.

## Recruiter workspace

`/recruiter` is a separate authenticated product shell backed by app-managed organization,
workspace, department, member, job, and candidate records. Clerk remains the identity provider;
`recruiter_members` is the authoritative workspace RBAC mapping. Every server operation verifies an
active membership and the required permission before reading or mutating workspace data.

Candidate evidence is unavailable until the candidate approves named scopes in
`/dashboard/sharing`. Recruiter projections and match snapshots contain only approved sources.
Revocation atomically clears stored match results and withdraws active pipeline entries. Raw Resume
downloads use five-minute private Storage URLs and create an access-audit record. Matching is
deterministic first, optionally AI-refined, explainable, and cannot automatically reject or advance a
candidate.

## Enterprise workspaces

Enterprise workspaces extend the recruiter organization, workspace, department, and membership
tables; they do not create a second tenancy model. `recruiter_members` remains the authoritative role
mapping. Every enterprise service call resolves an active membership, checks a shared granular
permission, and scopes every query and mutation to the selected workspace. Composite foreign keys
also prevent departments, branches, teams, students, and placement drives from crossing workspace
boundaries.

Universities model students as workspace members with the `student` role and optional department,
branch, enrollment, graduation year, and cohort metadata. Dashboard analytics are deterministic,
aggregate only authorized workspace records, and never make automatic placement or hiring decisions.
Announcements create scoped notifications; invitation acceptance requires the signed-in user's
verified email to match the invitation.

Enterprise tables use RLS with no browser-role grants. The server uses the existing Supabase
service-role client after application authorization. API keys are stored as SHA-256 hashes and shown
only once. Workspace exports omit secrets and consent records. Backups intentionally cover workspace
configuration only; candidate records and immutable audit history are not overwritten during restore.
## AI Intelligence Platform

AI generation routes through `src/lib/ai-orchestrator.ts`; production prompt identities and bundled baselines live in `src/lib/ai-prompt-registry.ts`. A prompt change creates an immutable `ai_prompt_versions` row. An admin must then explicitly activate it or start a deterministic traffic experiment from `/dashboard/admin/ai`. Experiments never promote a winner automatically.

`src/lib/ai-intelligence.ts` aggregates request metadata, contract quality, model/agent performance, and review outcomes. Runtime grounding checks compare numeric, date, percentage, and URL evidence in memory only; prompt and response bodies are never written to telemetry. Manual corrections are encrypted with `CONFIG_ENCRYPTION_KEY`.

The user feedback API is `POST /api/v1/ai/feedback`. It is authenticated, same-origin protected, rate-limited, idempotent, and ownership-checks linked request IDs. Existing profile-sync and portfolio recommendation decisions feed the same quality history.
