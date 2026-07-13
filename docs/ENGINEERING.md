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

## LinkedIn intelligence

LinkedIn is an external branding and verification layer. It never replaces canonical Resume JSON.
Users provide their own data-export ZIP, saved profile PDF, or manually pasted profile text. Talent
Launch does not scrape profile pages. The deterministic engine compares that evidence with the Base
Resume and stored public GitHub signals, then persists versioned audits and a compact Career Profile
projection. All suggested changes require user review; no LinkedIn or Resume field is overwritten
automatically. The `official_api` source is reserved for a future approved LinkedIn integration.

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

## Observability and privacy

- API requests emit structured request ID, path, status and duration records.
- Unexpected API failures are sent to Sentry when configured.
- AI attempts persist provider, model, status, tokens, cost and latency without prompt content.
- Langfuse exports only `talentlaunch.ai.*` spans and applies telemetry sanitization.
- PostHog autocapture is disabled. Resume text and form input are masked.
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
