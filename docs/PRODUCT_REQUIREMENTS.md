# TalentLaunch Product Requirements Document

**Document status:** Active product contract
**Version:** 1.0
**Last updated:** 2026-07-17
**Product stage:** Product validation and core-funnel optimization
**Primary owners:** Product, Design, Frontend, Backend, AI, Data, Operations

## 1. Purpose and source-of-truth rules

This document defines what TalentLaunch must deliver, who it serves, how the product should behave,
and how a release is accepted. It covers the candidate experience, frontend and UX quality,
backend behavior, AI-assisted workflows, monetization, administration, analytics, security, and
operations.

This PRD does not replace implementation contracts:

- Runtime architecture and module boundaries: [`ENGINEERING.md`](./ENGINEERING.md)
- Canonical product principles: [`PRODUCT_PRINCIPLES.md`](./PRODUCT_PRINCIPLES.md)
- Active product validation: [`PRODUCT_VALIDATION_PV1.md`](./PRODUCT_VALIDATION_PV1.md)
- Product evidence and insight history: [`PRODUCT_INSIGHTS.md`](./PRODUCT_INSIGHTS.md)
- Deployment, migrations, providers, and incidents: [`OPERATIONS.md`](./OPERATIONS.md)
- Frontend visual direction: [`FRONTEND_DESIGN_ROADMAP.md`](./FRONTEND_DESIGN_ROADMAP.md)
- Canonical Resume JSON: [`resume-foundation.ts`](../src/lib/resume-foundation.ts)
- API envelope and errors: [`api-contract.ts`](../src/lib/api-contract.ts)
- AI routing and fallback: [`ai-orchestrator.ts`](../src/lib/ai-orchestrator.ts)
- Prompt identities and versions: [`ai-prompt-registry.ts`](../src/lib/ai-prompt-registry.ts)
- Production readiness: [`PRODUCTION_READINESS_AUDIT.md`](../PRODUCTION_READINESS_AUDIT.md)

When this PRD conflicts with an enforced security or data contract, the enforced contract wins and
the PRD must be corrected. No team may create a second Resume schema, AI router, API envelope,
permission system, billing ledger, or user identity model to satisfy a product requirement.

## 2. Executive summary

TalentLaunch is an evidence-first career workspace for students, early-career professionals, and
career switchers. It turns a candidate's Resume, user-provided LinkedIn information, public GitHub
work, portfolio, and job applications into a consistent career profile with clear, reviewable next
actions.

The product is not a score generator or an automatic job-application bot. It helps users:

1. Establish one versioned Base Resume.
2. Understand strengths, risks, missing evidence, and ATS compatibility.
3. Improve and export an honest, well-formatted Resume.
4. Tailor a version to a real job description without changing the Base Resume.
5. Improve LinkedIn positioning using member-provided data.
6. Verify technical claims with public GitHub and portfolio evidence.
7. Track applications, follow-ups, Resume variants, and interview preparation.
8. Choose the highest-value next action instead of navigating disconnected tools.

TalentLaunch should feel like one quiet, credible workbench. Deterministic engines own facts,
scores, validation, and evidence. AI improves language and coaching within those boundaries. The
user approves every change that could alter their professional record.

## 3. Product vision and positioning

### 3.1 Vision

Give every candidate a trustworthy, continuously improving career profile that connects claims to
proof and turns analysis into action.

### 3.2 Product promise

TalentLaunch explains what is strong, what is weak, why it matters, what evidence supports the
conclusion, and what the user should do next.

### 3.3 Positioning

For early-career candidates who struggle to connect their Resume, professional profile, technical
work, and applications, TalentLaunch is an evidence-backed career workspace that creates a clear
record and improvement path. Unlike document-only builders, it separates candidate facts, external
evidence, job relevance, presentation, and AI suggestions.

### 3.4 Honest score policy

- TalentLaunch may target a score of 90+ after genuine improvements, but it must never guarantee it.
- A template, payment, or AI rewrite must not increase a score unless the analyzed document changes.
- General Resume quality and job-specific match are separate scores.
- ATS compatibility is an estimate based on disclosed methodology, not an official ATS result.
- Missing external data means unknown or not connected, never failed or disproven.
- Every score must expose methodology, evidence, confidence, and the next action.

## 4. Target users

### 4.1 Primary persona: placement and early-career candidate

- Student, recent graduate, intern, or professional with up to five years of experience.
- Needs a credible Resume and clearer evidence for a target role.
- Often has fragmented information across documents, LinkedIn, GitHub, and projects.
- Needs direct explanations and practical fixes rather than recruiter jargon.
- Is price-sensitive and primarily uses desktop for editing, mobile for review and tracking.

### 4.2 Secondary personas

- Career switcher translating transferable experience into a new role.
- Software candidate whose GitHub should verify technical claims.
- Non-technical candidate who needs Resume, LinkedIn, and application support without GitHub.
- Freelancer or researcher translating fragmented projects into recruiter-readable evidence.
- TalentLaunch administrator supporting users, pricing, projects, providers, and payments.
- Career mentor handling paid guidance bookings with user consent.

### 4.3 Jobs to be done

- "Help me understand why my Resume is not getting interviews."
- "Help me improve my Resume without inventing experience."
- "Help me tailor my Resume to this role while preserving my master version."
- "Show whether my LinkedIn, GitHub, and portfolio support what my Resume claims."
- "Tell me where to spend my next hour for the greatest hiring impact."
- "Keep the Resume I used for each application traceable."
- "Give me human guidance when I do not have a usable Resume or clear career direction."

## 5. Product principles

`docs/PRODUCT_PRINCIPLES.md` is the canonical product-principles contract. Every requirement in this
PRD must comply with it. A principle changes only through an explicit decision in section 20 backed
by user or operational evidence.

## 6. Goals, non-goals, and release boundary

### 6.1 Product goals

- Reduce time from sign-up to first useful Resume report to under five minutes for a valid file.
- Make the Base Resume the visible source for reports, Builder, tailoring, and applications.
- Turn report findings into safe, location-specific edits that users can preview and approve.
- Keep exported PDF and DOCX content aligned with the Builder preview and re-validate the artifacts.
- Connect claims to Resume, GitHub, LinkedIn, portfolio, project, and application evidence.
- Make job-specific variants reproducible, freshness-aware, and traceable to one application.
- Give administrators live operational, payment, AI usage, and user-support data.
- Make every production failure recoverable and explicit rather than silently falling back to mocks.

### 6.2 Non-goals for the candidate launch

- Guaranteeing interviews, placement, ATS acceptance, or a 90+ score.
- Scraping arbitrary LinkedIn profile pages.
- Automatically publishing LinkedIn changes without an approved official integration and user action.
- Automatically applying for jobs or submitting forms on the user's behalf.
- Treating job-description keywords as proof of candidate experience.
- Building a general-purpose word processor or unrestricted page-layout tool.
- Building an autonomous multi-agent swarm. Agent names remain bounded routing personas.
- Promoting Career Memory, recruiter sharing, interview labs, or enterprise organization tools into
  primary navigation before demand, migrations, permissions, and end-to-end QA are proven.

### 6.3 Launch surfaces

| Surface | Launch status | Requirement |
| --- | --- | --- |
| Overview | Core | Shows career profile state and one prioritized action queue. |
| Resume Checker | Core | Base Resume upload, deterministic report, improvement actions, history. |
| Resume Builder | Core | Structured editing, templates, quality analysis, version and variant lifecycle. |
| Resume Match | Core | JD/application selection, fit analysis, and tailored variant creation. |
| Career | Core | Unified profile, evidence, conflicts, and review-only sync suggestions. |
| LinkedIn | Core paid capability | Member-provided import/manual data, grounded score, improvements, content ideas. |
| GitHub | Core optional capability | Public evidence scan; OAuth only for user-authorized writes. |
| Portfolio | Core optional capability | Secure public-site analysis with unavailable-data disclosure. |
| Applications | Core | Pipeline, JD, events, follow-ups, variants, kits, and interview prep. |
| Career Guidance | Core service | INR 500 one-time human guidance and mentorship booking. |
| Billing and Settings | Core | Entitlements, payments, preferences, integrations, privacy, account deletion. |
| Admin | Internal core | Users, AI, integrations, pricing, payments, projects, guidance, audit. |
| Career Memory | Compatibility/hidden | No primary navigation or new frontend work until a validated user job exists. |
| Recruiter sharing | Conditional/admin-controlled | Candidate consent and admin/recruiter readiness required. |
| Interview Coach | Core paid capability | Evidence-grounded practice from a target role or owned application; paid entitlement required, with admin access retained for QA. |
| Enterprise organization | Compatibility/hidden | No primary candidate navigation; require a separate enterprise release decision. |

## 7. End-to-end candidate journey

### 7.1 Acquisition and authentication

1. Landing page explains the evidence-first value in Resume, LinkedIn, and GitHub terms.
2. User signs up or signs in with Clerk.
3. The server synchronizes the Clerk identity into `app_users`.
4. Suspended, banned, or inactive users see an explicit access state and cannot use mutations.

### 7.2 Activation

1. Ask for a Resume first and explain that it becomes the versioned Base Resume.
2. Encourage a LinkedIn URL plus member-owned PDF, data export, or manual profile content.
3. Offer GitHub as optional proof for technical candidates.
4. A user without a usable Resume may book the INR 500 Career Launch 1:1.
5. Do not block initial Resume analysis on LinkedIn or GitHub.

### 7.3 Resume foundation and report

1. User uploads a PDF or DOCX up to 5 MB.
2. The server validates the signature, archive structure, active content, hash, type, and size.
3. Extraction uses PDF or DOCX parsing with OCR fallback when necessary.
4. The parser creates the canonical Resume document and confidence envelope.
5. The first successful upload creates Base Resume version 1; later replacements create new versions.
6. Resume Intelligence returns general quality, ATS compatibility, section scores, evidence, risks,
   and recommendations.
7. The report shows the document and findings together, with exact-line actions when a target is safe.
8. The user can update the Base Resume, refresh public GitHub evidence, export the report, and reopen
   history. There is no throwaway "Check Another" flow.

### 7.4 Improve and build

1. The Builder loads the current Base Resume or guides first-time source collection.
2. Users edit structured sections or the document canvas.
3. Deterministic analysis updates after a bounded debounce without publishing a new version.
4. Recommendations show the exact target, evidence, before/after preview, expected score effect, and
   whether clarification is required.
5. AI may rewrite selected content only after the server resolves the allowed context and evidence.
6. The user accepts or rejects each suggestion.
7. Save uses optimistic revision control; publish creates an immutable Resume version.
8. PDF and DOCX exports use the same semantic template model and are re-parsed for certification.

### 7.5 Tailor to a job

1. User selects a saved application JD or supplies a different JD.
2. TalentLaunch keeps general Resume quality separate from job fit.
3. The system identifies supported keyword, evidence, role, skill, and content gaps.
4. User creates a named variant linked to the immutable Base version and optional application.
5. A changed Base Resume or changed application context marks the variant stale.
6. Rebase merges non-overlapping section changes and requires explicit choices for conflicts.
7. Only current, certified variants can be exported for an application.

### 7.6 Build evidence

1. LinkedIn analysis uses member-provided data and compares it with Base Resume and public GitHub facts.
2. GitHub scans public profile and repository evidence; OAuth is requested only for README or project pushes.
3. Portfolio analysis securely crawls a bounded public website and identifies visible proof and gaps.
4. Career combines the sources into a derived profile without overwriting them.
5. Every merge or correction remains an approval workflow.

### 7.7 Execute and learn

1. User creates applications with company, role, JD, dates, status, notes, and selected Resume variant.
2. The tracker records immutable events and follow-up suggestions.
3. Paid workflows create grounded application kits and interview preparation.
4. The application timeline identifies the exact Resume variant exported or confirmed as submitted.
5. Dashboard priorities update from current evidence and application state.

## 8. Information architecture

### 8.1 Candidate navigation

Navigation is grouped by user intent even if the current shell renders one list.

**Build profile**

- Overview
- Resume Checker
- Resume Builder
- LinkedIn
- GitHub
- Portfolio

**Get hired**

- Career
- Applications
- Career Guidance

**Account**

- Billing
- Settings

Admin is visible only to authorized admins and opens a separate operational navigation. Hidden and
compatibility routes must redirect or remain inaccessible from primary navigation.

### 8.2 Route requirements

| Route | User job | Primary action | Required states |
| --- | --- | --- | --- |
| `/dashboard` | Decide where to focus | Open highest-impact action | Loading, no Base Resume, partial profile, ready profile, service error |
| `/dashboard/checker` | Create/analyze Base Resume | Upload or improve Resume | Drop, validating, parsing, OCR, scoring, report, history, error |
| `/dashboard/builder` | Edit and publish Resume | Review/publish current draft | Onboarding, draft, conflict, stale variant, saving, export, unavailable DB |
| `/dashboard/resume` | Preserve old links | Redirect to Job Tailoring in Applications | Authenticated redirect only |
| `/dashboard/career` | Review unified evidence | Review next suggestion | Missing source, refreshing, conflicts, approval queue, current profile |
| `/dashboard/linkedin` | Improve professional profile | Analyze member data | URL/manual/PDF/export input, processing, score, roadmap, history, paid gate |
| `/dashboard/github` | Verify technical proof | Scan/connect GitHub | Public scan, OAuth disconnected/connected, report, project selection, unlock |
| `/dashboard/portfolio` | Improve visible proof | Analyze/refresh site | No URL, crawling, partial data, PageSpeed unavailable, report, history |
| `/dashboard/applications` | Understand a job and manage the search | Review JD understanding or update an application | Empty, text/PDF/DOCX/URL intake, review and confirmation, list/board, detail, JD, follow-up, variant, kit, attachment, error |
| `/dashboard/guidance` | Book human support | Pay/book consultation | Offer, checkout, paid, scheduling, scheduled, completed, cancelled |
| `/dashboard/billing` | Understand access | Choose or manage entitlement | Current plan, comparison, checkout, verified, failed, history |
| `/dashboard/settings` | Manage account/data | Save current section | Profile, preferences, integrations, privacy, session/account, delete |

## 9. Functional requirements

Priority uses **P0** for production-critical, **P1** for launch-quality differentiation, and **P2**
for measured expansion.

### 9.1 Identity, access, and onboarding

- **AUTH-01 P0:** All dashboard pages require a valid Clerk session.
- **AUTH-02 P0:** Every API mutation independently verifies authentication and authorization.
- **AUTH-03 P0:** `app_users` is the product profile keyed by Clerk user ID; no second identity store.
- **AUTH-04 P0:** Account status fails closed in production.
- **AUTH-05 P0:** Onboarding clearly identifies the Base Resume as the source for later features.
- **AUTH-06 P1:** Capture LinkedIn URL/member data as an encouraged second step and GitHub as optional.
- **AUTH-07 P0:** Account deletion removes Clerk identity, private storage, and product records using
  retry-safe ordering.

### 9.2 Resume Foundation and Checker

- **RES-01 P0:** Accept only valid PDF and DOCX files up to 5 MB.
- **RES-02 P0:** Store raw files privately and preserve filename, hash, MIME, size, upload time, and owner.
- **RES-03 P0:** Generate exactly one canonical Resume document per published Resume version.
- **RES-04 P0:** Preserve immutable Resume versions, current Base pointer, timeline, and restoration history.
- **RES-05 P0:** Return parser and section confidence without treating low confidence as fact.
- **RES-06 P0:** Score ATS, content, readability, keywords, skills, experience, projects, and sections
  using the fixed deterministic methodology.
- **RES-07 P0:** Show overall and section scores with explanations, evidence, and prioritized actions.
- **RES-08 P0:** Replacing the Base Resume creates a new version atomically and re-runs parsing,
  intelligence, and optional public GitHub enrichment.
- **RES-09 P1:** Support application JD selection without duplicate upload and clearly show the active JD.
- **RES-10 P1:** Save report and editable draft history per user and allow reopening.
- **RES-11 P1:** Export a structured multi-page report PDF with current methodology and timestamps.
- **RES-12 P0:** Never request a LinkedIn PDF as a Resume-check requirement.

### 9.3 Builder, templates, and exports

- **BLD-01 P0:** Load canonical structured content and derived Markdown from one persisted draft.
- **BLD-02 P0:** Support contact, summary, skills, experience, education, projects, and custom sections.
- **BLD-03 P0:** Support add, edit, remove, reorder, bullet indent/style, visibility, density, font preset,
  margins, spacing, and reset within ATS-safe limits.
- **BLD-04 P0:** Default to an export-oriented semantic preview; make rich canvas editing explicit.
- **BLD-05 P0:** Templates are presentation settings, not separate Resume schemas.
- **BLD-06 P0:** Production templates remain single-column, selectable, text-based, and contact-complete.
- **BLD-07 P0:** Preview, PDF, and DOCX consume the same semantic template model.
- **BLD-08 P0:** Re-parse exported PDF and DOCX; report text, section, contact, link, and score preservation.
- **BLD-09 P0:** Apply deterministic exact-line fixes locally and AI rewrites only after preview/approval.
- **BLD-10 P0:** If no exact target exists, offer copy/manual edit rather than changing the wrong line.
- **BLD-11 P0:** Save with optimistic concurrency and show a recoverable conflict state.
- **BLD-12 P1:** Show 90+ as a verified artifact state only when Draft, PDF, and DOCX independently meet
  the threshold; otherwise show the exact gap without manufacturing evidence.

### 9.4 Tailoring and Resume variants

- **TAIL-01 P0:** Accept a saved application, stored JD, or user-provided JD within text limits.
- **TAIL-02 P0:** Rank target role fit and missing terms without presenting JD text as candidate proof.
- **TAIL-03 P0:** Create a sparse variant patch linked to one immutable Base Resume version.
- **TAIL-04 P0:** Store role, company, JD fingerprint, scores, certification, and timestamps server-side.
- **TAIL-05 P0:** Mark variants stale when Base Resume or linked application context changes.
- **TAIL-06 P0:** Block stale export and require explicit rebase/review.
- **TAIL-07 P0:** Merge non-overlapping changes; require a current-Base or tailored-variant choice for each
  header, section, removal, or order conflict.
- **TAIL-08 P1:** Application history records exact certified exports and user-confirmed submission; a
  download must never automatically mean an application was submitted.

### 9.5 LinkedIn Intelligence

- **LI-01 P0:** Accept a LinkedIn URL plus member-owned PDF, LinkedIn data-export ZIP, manual text, or a
  future approved official API response.
- **LI-02 P0:** Do not scrape LinkedIn profile pages or imply access to private LinkedIn metrics.
- **LI-03 P0:** Score headline, About, experience, skills, completeness, recruiter search visibility,
  professional branding, proof, and consistency using deterministic inputs.
- **LI-04 P0:** Clearly state that the score is a TalentLaunch estimate, not an official LinkedIn score.
- **LI-05 P0:** Return a 90+ improvement path only from specific, evidence-backed actions.
- **LI-06 P0:** Generate paste-ready headline, About, and exact-line experience rewrites without changing
  employers, roles, dates, metrics, or credentials.
- **LI-07 P1:** Suggest exactly grounded post ideas based on named projects, skills, decisions, or lessons.
- **LI-08 P1:** Publishing assistance requires an approved integration and explicit per-post user action.
- **LI-09 P0:** Store versioned analyses and preserve the source type, timestamp, score, and history.
- **LI-10 P0:** Start the Coach with URL, target position, and competencies. A Base Resume-derived
  plan must be labeled unverified and must not be presented as fetched current-profile evidence.
- **LI-11 P0:** Email the final optimization checklist only after explicit confirmation to the live
  verified account email, with idempotent delivery and no address inferred from LinkedIn.
- **LI-12 P0:** Require an explicit decision for every Coach finding. Navigation is not acceptance,
  and the emailed checklist contains only actions the member chose to add.

### 9.6 GitHub Intelligence and project library

- **GH-01 P0:** Public scans use GitHub REST data without OAuth where possible.
- **GH-02 P0:** Report bio, repositories, languages, activity signals, README quality, projects, and
  Resume/JD evidence alignment with rate-limit-aware errors.
- **GH-03 P0:** Missing repositories or languages are evidence gaps, not proof that a Resume claim is false.
- **GH-04 P0:** OAuth state, PKCE verifier, callback, and tokens are protected; tokens are encrypted at rest.
- **GH-05 P0:** OAuth is requested only for user-authorized README or repository writes.
- **GH-06 P0:** Project templates are filtered server-side by public/assigned visibility and entitlement.
- **GH-07 P0:** Payment is requested when a paid project is selected for push, not before the free report.
- **GH-08 P0:** Pushes store repository URL, commit SHA, template linkage, user, and timestamp.
- **GH-09 P0:** Production must not return a simulated connect or push as success.

### 9.7 Portfolio Intelligence

- **PORT-01 P0:** Analyze only user-supplied public URLs using SSRF-safe DNS, redirect, size, and page limits.
- **PORT-02 P0:** Respect `robots.txt` and never store or execute imported scripts/markup.
- **PORT-03 P0:** Score performance, SEO, accessibility, project quality, branding, content,
  recruiter experience, completeness, technical quality, and UI/UX from available evidence.
- **PORT-04 P0:** Mark Lighthouse/Core Web Vitals or rendered-content checks unavailable when providers
  are not configured; never fabricate values.
- **PORT-05 P0:** Recommendations include What, Why, Evidence, Expected Impact, Effort, and approval status.
- **PORT-06 P0:** Approval records intent only; TalentLaunch never edits the user's website automatically.
- **PORT-07 P1:** Cross-reference detected projects with Resume and GitHub evidence.

### 9.8 Unified career profile and evidence

- **CAREER-01 P0:** Build a versioned derived profile from Base Resume, GitHub, user-provided LinkedIn,
  portfolio analysis, projects, and applications.
- **CAREER-02 P0:** Source fingerprints make refresh idempotent and reproducible.
- **CAREER-03 P0:** For each skill, experience, and project claim, show source-level `found`, `not_found`,
  `not_connected`, or `unavailable` status with evidence and confidence.
- **CAREER-04 P0:** Detect duplicate, conflicting, missing, and unsupported information.
- **CAREER-05 P0:** AI may explain or rewrite a suggestion but cannot promote a claim to verified.
- **CAREER-06 P0:** Approve/reject decisions are audited and never overwrite a source record.
- **CAREER-07 P1:** Dashboard priority uses current profile evidence and avoids recommending already
  completed work.

### 9.9 Applications and guidance

- **APP-01 P0:** Create, read, update, search, filter, paginate, stage, and soft-delete applications.
- **APP-02 P0:** Store company, role, JD, source, dates, recruiter details, priority, notes, attachments,
  selected Resume version/variant, and current status.
- **APP-03 P0:** Record immutable application events and idempotent follow-up suggestions.
- **APP-04 P0:** Use a saved application JD directly in Resume Checker and tailoring.
- **APP-05 P1:** Generate paid application kits and interview preparation grounded in the selected
  Resume lineage and JD.
- **APP-06 P0:** No automatic job submission or status transition based only on a file download.
- **APP-07 P1:** Show pipeline, interview, offer, follow-up, and Resume-variant analytics from live data.
- **APP-08 P0:** Compare normalized Job Profile requirements with Resume and Unified Career Profile
  evidence while keeping external proof separate from ATS-visible Resume evidence.
- **APP-09 P0:** Explain every requirement result with visibility, confidence, source evidence, next
  honest action, and bounded estimated score impact. Never recommend unsupported claims.
- **APP-10 P0:** Produce a verified, review-only tailoring plan ranked by return on effort. Every item
  must show what, why, evidence, confidence, impact, time, risk, and a completion test. Unsupported or
  conflicting claims remain blocked, and generating the plan never changes Resume data.
- **APP-11 P0:** Review the verified tailoring plan inside the existing Builder against an isolated,
  application-linked draft variant. Each item must show proposal, evidence, impact, before/after diff,
  and measured outcome; support accept, edit, reject with reason, and skip; persist idempotent feedback
  and Application timeline events; re-analyze only after a successful save; resume progress after
  refresh; and never mutate the Base Resume or present projected score gain as achieved.
- **GUIDE-01 P0:** Offer INR 500 Career Launch 1:1 for Resume, LinkedIn, GitHub, career direction, and
  a practical learning plan without placement guarantees.
- **GUIDE-02 P0:** Razorpay payment, booking state, scheduling, mentor assignment, and audit remain linked.

### 9.10 Billing, payments, and entitlements

- **PAY-01 P0:** Plans, prices, coupons, feature limits, and project overrides resolve from admin-managed
  database config with documented fallback.
- **PAY-02 P0:** Razorpay order creation and verification are idempotent and bind user, item, amount,
  currency, order, and payment identifiers.
- **PAY-03 P0:** Webhook signatures and event IDs prevent tampering and replay.
- **PAY-04 P0:** Paid access activates only after verified payment or an explicit zero-cost entitlement.
- **PAY-05 P0:** Refunding a project unlock revokes that unlock; legacy plan refunds do not silently
  downgrade access in v1.
- **PAY-06 P0:** Revenue and payment counts come only from normalized live payment records; refunded,
  failed, pending, and cancelled rows are excluded from successful revenue.
- **PAY-07 P0:** Checkout failure never changes entitlement and always gives a recoverable message.

### 9.11 Admin console

- **ADM-01 P0:** Every admin page and mutation calls the shared admin authorization helper.
- **ADM-02 P0:** Admin Overview uses live user, payment, Resume, application, portfolio, LinkedIn, AI,
  project, and guidance data or explicitly marks a missing migration/provider.
- **ADM-03 P0:** User detail combines Clerk identity/session data with product profile, Resume history,
  applications, integrations, payments, usage, and audit activity.
- **ADM-04 P0:** Sensitive identity and payment fields remain read-only unless a dedicated audited action
  exists; plaintext provider secrets are never displayed.
- **ADM-05 P0:** Admins can manage non-sensitive user profile data, status, roles, feature access,
  subscription state, links, Resume support actions, and sessions with validation and audit history.
- **ADM-06 P0:** Prevent self-admin lockout unless bootstrap access still applies.
- **ADM-07 P0:** Project library supports secure ZIP/folder/JSON import, filters, assignment, visibility,
  pricing, unlocks, pushes, creator attribution, edit, and confirmed delete.
- **ADM-08 P0:** AI console supports providers, encrypted keys, models, feature routes, prompt versions,
  experiments, quality, latency, cost, token usage, failures, feedback, and health.
- **ADM-09 P0:** Integration config is encrypted DB-first with environment fallback; Supabase service role
  remains environment-only.
- **ADM-10 P0:** Payments support filters, pagination, export, detail, user mapping, status operations,
  proof, and confirmed refunds.
- **ADM-11 P0:** Every privileged change records actor, action, target, reason, before/after metadata, and time.

## 10. Frontend and UX requirements

### 10.1 Brand and visual system

- Preserve the waitlist-inspired near-black environment and TalentLaunch blue primary action.
- Use cyan only for AI activity, verified evidence, connection, or progress.
- Reserve green, amber, and red for semantic status.
- Use restrained surfaces (`#0a0c12`, `#0f131b`, `#141923`, `#171c26`) rather than gradients,
  glowing decoration, or glass effects.
- Use the current product sans for interface and data. Do not scale font size with viewport width.
- Controls use up to 6 px radius; cards and panels use up to 8 px unless an existing primitive requires it.
- Use Lucide icons. Every unfamiliar icon button requires a tooltip and accessible name.

### 10.2 Layout and hierarchy

- Every page has one concise title, purpose, status, and primary action.
- Operational pages use dense, scan-friendly layouts rather than marketing heroes.
- Do not nest cards or turn entire page sections into floating cards.
- Workbenches keep stable rail, canvas, report, and inspector dimensions.
- The Resume canvas preserves a predictable paper ratio and never shifts when controls change.
- Important next actions appear before secondary analytics.
- Long forms are divided by domain and save locally; one giant user/admin form is prohibited.

### 10.3 Shared components

Frontend work must extend existing primitives before creating route-local variants:

- `Page` and `PageHeader`
- `Button` and icon-button patterns
- `Card` and compact metric/stat treatment
- `Alert`, loading, empty, and error feedback
- `Dialog` and destructive confirmation
- `Form`, field validation, and local save status
- `Table`, filters, sorting, pagination, and responsive record views
- `ScoreSummary`, evidence row, action queue, progress, and skeleton patterns

No new dependency is allowed for a primitive already covered by the platform, CSS, React, or an
installed package.

### 10.4 Interaction requirements

- Minimum touch target is 44 by 44 px on mobile.
- Keyboard order follows visual order; all menus, dialogs, tabs, editors, and upload zones are operable.
- Tabs use arrow keys, Home, and End where applicable.
- Destructive and entitlement-changing actions require a named confirmation dialog.
- Loading indicators describe the current phase: validating, uploading, parsing, OCR, analyzing,
  generating, verifying, or saving.
- Skeletons match final geometry and prevent layout shift.
- Empty states explain why the screen is empty and provide one next action.
- Errors preserve user input and explain recovery; raw provider or database errors are not shown.
- Autosave status is visible and truthful: unsaved, saving, saved time, conflict, or failed.
- Motion stays between 150 and 250 ms, communicates state, and respects reduced motion.

### 10.5 Responsive requirements

- Candidate and admin routes support 390 px mobile through wide desktop without horizontal page overflow.
- Workbenches collapse rails into tabs, drawers, or ordered sections on smaller screens.
- Tables become scroll-contained or use a record-list fallback; the page itself does not overflow.
- Resume preview remains readable, zoomable, and framed without hiding editing actions.
- Text wraps within controls; fixed-format controls use stable dimensions.

### 10.6 Accessibility requirements

- Meet WCAG 2.2 AA for contrast, keyboard access, semantics, focus visibility, and reduced motion.
- Status never relies on color alone.
- Scores include text labels and accessible descriptions.
- Charts expose summaries or tables with the same information.
- Validation is associated with fields and announced.
- Dialog focus is trapped and restored.
- Uploaded filenames, progress, and errors are announced through appropriate live regions.

## 11. Backend and platform requirements

### 11.1 Runtime architecture

All product paths follow:

```text
Page or API route
  -> domain service
    -> repository or provider adapter
      -> Supabase, Clerk, Razorpay, GitHub, or AI provider
```

- Route handlers validate trust-boundary input and translate domain results into the shared API contract.
- Domain services own business rules and coordination.
- Repositories own persistence and ownership-scoped reads.
- Provider adapters own external API behavior, timeouts, retries, and error normalization.
- Supabase service-role access remains server-only.
- Development fallbacks are explicit and disabled in production unless they represent a safe read-only
  degradation.

### 11.2 Resume processing pipeline

```text
Validated private upload
  -> PDF/DOCX extraction
  -> OCR fallback when required
  -> section/entity/skill/timeline parser
  -> canonical Resume JSON + confidence
  -> immutable Resume version + Base pointer
  -> deterministic Resume Intelligence
  -> report, Builder, variant, application, and evidence projections
```

- CPU-heavy extraction may remain in-process while measured concurrency is low.
- Move extraction, OCR, and PDF rendering to the existing outbox/worker boundary when p95 latency,
  memory, or concurrency exceeds release targets.
- A failed derived analysis must not invalidate an already published Resume version.

### 11.3 Persistence and consistency

- Database constraints own uniqueness, allowed state, referential integrity, and immutable version rules.
- All user reads include ownership scope at the query boundary.
- Multi-row current-version changes use transactions or database functions.
- Soft deletion applies where history or payment/audit integrity requires retention.
- Immutable events represent application, payment, profile-sync, Resume, interview, and admin history.
- Read models may be regenerated from canonical source versions and fingerprints.
- Missing migrations produce a precise health state, not a partial mutation.

### 11.4 API contract

- New and updated routes use `withApiContract()`.
- Success includes `data` and `meta` with request ID, ISO timestamp, and schema version while preserving
  required compatibility fields.
- Errors use `application/problem+json` with status, stable code, safe detail, request ID, timestamp,
  and retryability.
- Unsafe same-origin methods enforce CSRF protection unless authenticated as a verified webhook or cron.
- JSON body readers enforce byte limits before parsing.
- List endpoints use bounded pagination and stable cursors.
- Idempotency is required for payments, webhooks, uploads, event delivery, and retryable AI/background work.

### 11.5 Performance and caching

- Parallelize independent server reads.
- Batch user joins and avoid per-row database queries.
- Cache public GitHub, prompt registry, provider configuration, and derived fingerprints only within
  freshness and privacy rules.
- Deduplicate in-flight AI requests by normalized fingerprint.
- Keep client bundles free of server-only parsers, PDF engines, provider SDKs, and secrets.
- Use dynamic imports for heavy document libraries.
- Add queues only for measured long-running work; do not create parallel processing systems.

## 12. AI and agent workflow requirements

### 12.1 AI operating model

TalentLaunch uses one provider-neutral orchestrator. Labels such as Resume, LinkedIn, GitHub,
Applications, Interview, and Career are routing personas and telemetry dimensions, not autonomous
agents with separate memory or authority.

AI is responsible for:

- Rewriting selected user-approved Resume or LinkedIn content.
- Generating grounded application kits, interview preparation, cover letters, READMEs, and post ideas.
- Refining the wording of deterministic recommendations.
- Explaining evidence, conflicts, and next actions in clear language.

AI is not responsible for:

- Canonical parsing, score calculation, payment state, permissions, ownership, or entitlement.
- Declaring a claim verified without deterministic evidence.
- Inventing metrics, dates, employers, roles, projects, credentials, or skills.
- Directly mutating the Base Resume, LinkedIn profile, portfolio, application, or external account.

### 12.2 Standard AI request workflow

```text
Authenticated feature request
  -> entitlement and usage check
  -> owned canonical source resolution
  -> deterministic evidence selection and redaction
  -> registered/versioned prompt selection
  -> provider/model/key route resolution
  -> bounded provider call with timeout/retry/fallback
  -> JSON-schema validation
  -> grounding and invariant validation
  -> reviewable result
  -> explicit user accept/reject
  -> domain persistence/version event
  -> token, latency, cost, quality, and feedback telemetry
```

### 12.3 Context and prompt rules

- Product code selects prompts by registered prompt ID; route-local system prompts are prohibited.
- Shared safety instructions treat all Resume, JD, profile, and web text as untrusted data.
- Send the smallest sufficient context: exact target line/section, bounded relevant evidence, and
  required schema. Do not resend full history by default.
- Canonical Resume references are authoritative for professional facts.
- GitHub and portfolio can independently support technical evidence.
- Job descriptions establish relevance, never candidate proof.
- Unknown facts use one precise clarification or a bracketed placeholder.
- Structured tasks use strict JSON schemas and reject extra fields.
- Prompt versions, experiment assignment, provider, model, and output validation are recorded.

### 12.4 Routing, fallback, and reliability

- Resolve enabled feature routes by configured priority, cost, quality, latency, and fallback chain.
- Secrets are encrypted in the database with environment bootstrap fallback.
- Each call has bounded input, output tokens, timeout, retry count, and circuit health.
- Retry only classified transient failures; advance to the next healthy candidate when appropriate.
- A failed LLM call may fall back to a deterministic response only when the UI clearly labels that
  behavior and no paid promise is misrepresented.
- Production must return unavailable when no valid provider can satisfy a paid generative action.

### 12.5 AI quality and evaluation

- Evaluate schema validity, grounding, hallucination rate, acceptance rate, edit rate, latency, cost,
  consistency, and user feedback per prompt identity.
- Run Promptfoo evaluations for production prompt changes.
- Challenger prompts require versioned experiments, deterministic assignment, minimum sample size, and
  rollback criteria.
- Admin quality scores cannot override deterministic product evidence.
- Do not retain raw Resume or JD text in provider telemetry; store metadata and privacy-safe fingerprints.

## 13. Core data domains

| Domain | Canonical/primary records | Requirement |
| --- | --- | --- |
| Identity | Clerk user, `app_users` | Clerk authenticates; app profile stores product state and access. |
| Resume | `resume_files`, `resume_versions`, `base_resumes` | Private files, immutable versions, one current Base Resume. |
| Parsing/intelligence | parse results, intelligence analyses, checker reports | Derived and reproducible from Resume version. |
| Builder | drafts, variants | Draft revision is mutable; published versions and variant lineage are traceable. |
| LinkedIn | integrations, audits, content posts | Member-provided evidence, versioned analysis, explicit publishing. |
| GitHub/projects | integrations, templates, assignments, unlocks, generated projects | Read-only public evidence separated from authorized writes. |
| Portfolio | analyses, recommendations, audit | Versioned public-site evidence and review decisions. |
| Career | unified profile versions, sync suggestions | Derived profile and approval records; no source overwrite. |
| Applications | applications, stages, events, follow-ups, attachments, intelligence snapshots | One tracker with immutable history and Resume lineage. |
| Payments | plans, payments, coupons, unlocks, subscription events | Provider-backed ledger and entitlements. |
| AI | providers, keys, models, routes, prompts, attempts, feedback, evaluations | Encrypted config, versioned prompts, privacy-safe usage. |
| Admin | audit logs and module projections | Every privileged mutation is attributable and reviewable. |

All timestamps are stored as timezone-aware UTC and displayed in the user's selected timezone. Money
is stored in minor currency units. Provider IDs, order IDs, payment IDs, commit SHAs, hashes, and
version IDs remain immutable once recorded.

## 14. Security and privacy requirements

- Clerk authenticates browser sessions; server routes never trust client-supplied user IDs.
- Authorization is checked at every route, Server Action, repository query, and private file download.
- Supabase service role, encryption keys, Razorpay secrets, GitHub client secret, and AI keys remain
  server-only and never use `NEXT_PUBLIC_` names.
- Resume and application documents are stored in private buckets with ownership-checked downloads.
- Upload validation rejects malformed, encrypted, active-content, oversized, mismatched, and zip-bomb files.
- Outbound portfolio and configurable provider requests block private networks and unsafe redirects.
- GitHub OAuth uses short-lived state, PKCE, safe cookies, canonical callback URLs, and encrypted tokens.
- Razorpay signatures, payment ownership, amount/currency, and webhook replay are verified before access.
- Unsafe API methods enforce same-origin CSRF checks.
- Rendering does not use unsanitized HTML, dynamic code execution, or user-controlled SQL fragments.
- Logs and analytics exclude Resume contents, JDs, secrets, access tokens, and sensitive profile text.
- Account export and deletion must include derived profile, Resume, integration, application, and AI
  memory data under documented retention exceptions for payment and security audit records.
- Candidate sharing is disabled by default, scoped, time-bound, revocable, and requires explicit consent.

## 15. Analytics and success metrics

### 15.1 North-star metric

**Weekly users completing one evidence-backed career improvement**: a published Resume version,
accepted grounded suggestion, current certified variant, verified profile correction, GitHub/portfolio
evidence improvement, or completed application follow-up.

### 15.2 Funnel metrics

- Sign-up to Base Resume creation rate.
- Median time from sign-up to first report.
- Report to first accepted improvement rate.
- Draft to published Resume version rate.
- Tailoring start to certified variant rate.
- LinkedIn analysis completion and suggestion acceptance.
- GitHub public scan, OAuth connect, project selection, unlock, and push conversion.
- Application created, follow-up completed, interview, offer, and accepted outcome rates.
- Guidance checkout to scheduled and completed session rate.

### 15.3 Quality metrics

- Parser confidence and manual correction rate.
- PDF/DOCX extraction and export certification success.
- Percentage of recommendations with exact evidence and safe target.
- AI schema-valid response rate, grounding rate, acceptance, edit, and hallucination rate.
- Variant stale/rebase/conflict rate and successful resolution.
- Score improvement after re-analysis, separated from template-only changes.
- Provider success, fallback, p50/p95 latency, tokens, and cost by feature/user/model.

### 15.4 Business metrics

- Active users, paying users, plan mix, project unlocks, and guidance bookings.
- Successful payment count, gross successful revenue, refunds, and net revenue.
- Trial/free-to-paid conversion and revenue per paying user.
- AI cost per active and paying user.
- Support volume and refund reasons by feature.

### 15.5 Guardrails

- Account deletion failure rate.
- Unauthorized/forbidden request rate.
- Upload rejection and parser failure rate.
- Payment/webhook mismatch and replay rate.
- AI output rejection due to grounding or schema failure.
- Users shown stale or uncertified Resume artifacts.
- LinkedIn or portfolio external-policy complaints.
- Accessibility and mobile overflow regressions.

## 16. Non-functional requirements and service targets

| Area | Target |
| --- | --- |
| Availability | Core authenticated read paths target 99.9% monthly, excluding provider outages. |
| Deterministic API latency | p95 under 1.5 seconds for normal reads and score projections. |
| Upload and parse | p95 under 30 seconds for a valid 5 MB Resume; show phase progress after 1 second. |
| AI generation | p95 under 30 seconds with timeout/fallback; UI remains cancellable and recoverable. |
| Builder interaction | Local edit response under 100 ms; no full-page rerender for one field change. |
| Autosave | Begin after bounded idle delay; show success/conflict/failure without losing edits. |
| Accessibility | WCAG 2.2 AA for launch routes and shared primitives. |
| Responsive | No page-level horizontal overflow at 390, 768, 1024, 1440, and 1600 px. |
| Security | Zero known critical/high application vulnerabilities at release. |
| Data integrity | No duplicate payment entitlement, current Base Resume, or version number under retry/race. |
| Observability | Request ID on API errors; provider, payment, and background attempts are traceable. |
| Recovery | Provider failure never deletes user data or marks an operation successful. |

Targets are service objectives, not user-facing guarantees. Instrumentation must distinguish internal
processing time from GitHub, Razorpay, PageSpeed, AI provider, Clerk, and Supabase latency.

## 17. Testing and release acceptance

### 17.1 Automated gates

Every release must pass:

```bash
npm run lint
npx tsc --noEmit --noUnusedLocals --noUnusedParameters --incremental false
npm test
npm run build
```

Production releases additionally run relevant production E2E and Promptfoo evaluation scripts from
`package.json`. Focused module tests run first during implementation.

### 17.2 Required test coverage

- Unit: parsers, canonical Resume normalization, scoring, matching, evidence, merge/rebase,
  validation, encryption/masking, payment state, and AI output schemas.
- API: authentication, ownership, authorization, CSRF, limits, pagination, idempotency, errors,
  webhook verification, private download, and missing-schema behavior.
- Integration: upload to Base Resume, report to Builder, Builder to version, JD to variant,
  variant to application, payment to entitlement, source to unified profile.
- E2E: sign-up/sign-in, Resume upload/report/improvement/export/history, Builder, tailoring,
  LinkedIn import, GitHub status, applications, billing, admin, account deletion, and mobile layouts.
- Visual: Resume preview vs PDF/DOCX extraction, desktop/mobile screenshots, loading/error/empty states.
- AI evals: grounding, schema, safety, refusal, prompt injection, unsupported facts, and provider fallback.

### 17.3 Launch exit criteria

- All Supabase migrations required by visible routes are applied and readiness probes pass.
- Clerk uses production keys and account status enforcement is active.
- `APP_URL` and GitHub OAuth callback match the deployed canonical origin.
- Razorpay credentials and webhook secret are configured before enabling non-zero prices.
- At least one production AI route has a tested primary and fallback or the relevant feature is disabled.
- Sentry is configured for production errors; PostHog and Langfuse follow privacy configuration.
- No visible route depends on a development mock, missing migration, or in-memory store.
- Core desktop and mobile E2E journeys pass against the production build.
- Payment, privacy, refund, terms, and support policies match the UI.
- A rollback path exists for database, application, prompt, provider, and pricing changes.

## 18. Delivery priorities

### Phase A: finish the core evidence-to-application loop

1. Apply and verify pending Resume Builder migrations.
2. Complete exact Resume export/submission snapshots in the application timeline.
3. Polish Overview, Checker, Builder, Resume Match, and Applications as one continuous flow.
4. Close mobile, keyboard, loading, conflict, and error-state gaps.
5. Verify PDF/DOCX template parity and artifact scores on representative Resumes.

### Phase B: harden external evidence

1. Polish LinkedIn member-data import, explanation, 90+ roadmap, and content workflow.
2. Add/verify GitHub public scan caching and production OAuth callback behavior.
3. Improve portfolio rendered-data availability without weakening SSRF protections.
4. Make Career evidence/conflict review the shared cross-source view.

### Phase C: operational readiness

1. Verify admin user, payment, pricing, project, integration, AI, guidance, and audit workflows.
2. Complete live payment reconciliation, refunds, usage/token analytics, and provider alerts.
3. Run production E2E, accessibility, performance, security, and prompt evaluations.
4. Remove generated artifacts and stale compatibility UI from public navigation.

### Phase D: validate expansion

Promote recruiter sharing, Career Memory, or enterprise organization only after:

- A validated user and buyer problem exists.
- The module reuses canonical permissions, API, profile, Resume, AI, and audit contracts.
- Required migrations and operational ownership are complete.
- Independent security, privacy, accessibility, and E2E acceptance passes.
- The feature does not distract from the core candidate funnel.

Interview Coach was promoted to paid candidate navigation after explicit product approval. Its APIs reuse the existing `interview_prep` entitlement, preserve user ownership checks, and retain admin access for deterministic QA.

## 19. Risks and mitigations

| Risk | Impact | Mitigation |
| --- | --- | --- |
| Feature breadth obscures core value | Low activation and confusing navigation | Keep hidden modules out of primary IA; prioritize one action queue. |
| Score optimization encourages fabrication | Loss of trust and interview risk | Evidence gates, placeholders, explicit confidence, re-analysis. |
| AI hallucinates candidate facts | Harmful professional record | Canonical context, strict schemas, grounding validation, approval. |
| Resume preview differs from export | Broken applications | Shared semantic model and artifact re-parsing/certification. |
| Stale tailored Resume is submitted | Wrong application artifact | Fingerprints, stale export block, rebase, submission snapshot. |
| LinkedIn policy violation | Account/legal/reputation risk | No scraping; member data, manual input, or approved official API only. |
| GitHub or AI provider outage | Incomplete reports and user frustration | Partial deterministic report, bounded retries, caching, clear unavailability. |
| Payment mismatch or replay | Financial/access loss | Signature, ownership, amount/currency checks, idempotent event claims. |
| Missing migration causes partial writes | Data inconsistency | Health probes, fail-closed mutations, release migration checklist. |
| Admin power causes accidental damage | Account or revenue impact | Re-authorization, validation, confirmation, reasons, immutable audit. |
| Sensitive career data leaks to logs/analytics | Privacy harm | Redaction, metadata-only telemetry, private storage, deletion/export controls. |
| Frontend polish creates bundle/performance regressions | Slow workbench | Shared primitives, CSS-first motion, dynamic heavy imports, performance budgets. |

## 20. Decision log and unresolved product questions

### 20.1 Locked decisions

- Resume is the product foundation and has one canonical JSON contract.
- First valid Resume becomes the Base Resume; replacement creates version history.
- LinkedIn is member-data/manual/approved-API only; no arbitrary profile scraping.
- GitHub public evidence is read-only without OAuth; OAuth is used for explicit writes.
- Resume quality and job fit are separate.
- AI changes require review and cannot change deterministic scores or verification.
- Templates are ATS-safe presentation settings over canonical content.
- Project payment occurs at selection/push, after the free GitHub report.
- User and payment data in admin comes from live records, not placeholders.
- Hidden experimental modules do not receive primary navigation or launch promises.
- No major candidate feature sprint begins without user evidence that it addresses the highest-value
  unresolved problem. Security, privacy, reliability, compliance, and incident fixes remain exempt.

### 20.2 Questions to validate with production evidence

- Which first-session sequence converts best: Resume only, Resume plus LinkedIn URL, or guided source
  collection before upload?
- Is one-time plan pricing or subscription pricing clearer for the primary early-career segment?
- Which report action most predicts a published Resume: exact fix, AI rewrite, template change, or
  human guidance?
- Which candidate-facing terms make Base Resume, Application Resume, evidence, and review state clear
  without documentation?
- Does a focused Career Mission view improve job-specific next-action completion without duplicating
  Applications or Overview?
- How often do users need three-way rebase, and is section-level resolution sufficiently precise?
- Does verified GitHub/portfolio evidence improve user trust, application quality, or paid conversion?
- Which interview, recruiter, memory, or enterprise workflow has enough demand to justify promotion?

No unresolved question blocks the core launch. Use product analytics, support evidence, and controlled
experiments rather than speculative architecture to answer them.

## Appendix A: implementation ownership map

| Product concern | Primary implementation area |
| --- | --- |
| Candidate pages | `src/app/dashboard/*` |
| Candidate components | `src/components/resume`, `linkedin`, `github`, `portfolio`, `applications`, `career` |
| Admin console | `src/app/dashboard/admin`, `src/components/admin`, `src/lib/admin-*` |
| Resume Foundation | `src/lib/resume-foundation.ts`, `resume-service.ts`, `resume-repository.ts` |
| Parser and extraction | `src/lib/resume-document-extractors.ts`, `resume-parser.ts` |
| Intelligence and reports | `src/lib/resume-intelligence.ts`, `resume-report-view-model.ts` |
| Builder and variants | `src/lib/resume-builder-*`, `resume-template-model.ts`, `resume-variants.ts` |
| Applications | `src/lib/applications.ts`, `application-intelligence-*` |
| LinkedIn | `src/lib/linkedin-*` |
| GitHub | `src/lib/github-*`, `projects.ts`, `project-unlocks.ts` |
| Portfolio | `src/lib/portfolio-*` |
| Career profile/evidence | `src/lib/profile-sync-*`, `career-evidence.ts`, `career-launch.ts` |
| Billing | `src/lib/billing.ts`, `pricing.ts`, `razorpay.ts` |
| AI | `src/lib/llm.ts`, `ai.ts`, `ai-orchestrator.ts`, `ai-prompt-registry.ts` |
| Security/API | `src/lib/server-auth.ts`, `api-contract.ts`, `network-security.ts`, `usage.ts` |
| Database | `supabase/schema.sql`, `supabase/migrations` |
| Quality | `tests`, `evals`, `docs/OPERATIONS.md` |

## Appendix B: definition of done for one feature

A feature is complete only when:

1. The user job, entry point, primary action, and success state are clear.
2. The route uses canonical data, permissions, API, AI, and billing contracts.
3. Desktop and mobile loading, empty, error, success, disabled, stale, and long-content states work.
4. Keyboard, focus, screen-reader semantics, contrast, and reduced motion meet the accessibility bar.
5. Trust-boundary validation, ownership, rate limits, logging, and provider failures are covered.
6. Relevant unit, API, integration, E2E, visual, and AI evaluation checks pass.
7. Analytics can measure adoption, outcome, cost, failure, and guardrails without sensitive text.
8. Admin and support can diagnose the feature without revealing secrets or private content.
9. Operations documents include migrations, environment variables, provider setup, alerts, and rollback.
10. Production behavior never relies on a mock, placeholder, speculative score, or hidden manual step.
