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
- `resume-variants.ts`: deterministic section and presentation patching.

The compatibility adapter is active code. Its name describes the report surface, not a second
intelligence methodology.

## Applications and tailoring

Applications own company, role, job description, status, generated kit and interview preparation.
The checker accepts an application ID only after an ownership-scoped lookup. Tailored drafts and
variants retain their Base Resume version so comparisons are reproducible.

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
