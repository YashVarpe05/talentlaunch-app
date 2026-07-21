# TalentLaunch UI Architecture Standard

Status: UI Phase 0 complete

Last reviewed: 2026-07-14

Scope: frontend architecture, visual language, interaction behavior, accessibility,
responsive behavior, and implementation order. This document does not change product
functionality or backend contracts.

## Executive Decision

The existing waitlist website is the official visual identity of TalentLaunch:
[talenthub-rho.vercel.app](https://talenthub-rho.vercel.app/).

The application MUST extend this design language. It must not redesign the TalentLaunch
brand, replace its palette, or create a separate generic SaaS aesthetic. A user moving
from the waitlist to the authenticated application should immediately recognize one
product ecosystem.

The waitlist is to the application what a premium marketing site is to its operating
system: layouts and workflows change because the jobs are different, but visual language,
personality, colors, typography, motion character, and quality do not.

Linear, Vercel, Cursor, Notion, Enhancv, Teal, Rezi, Kickresume, and other references are
UX and interaction references only. They may inform navigation, hierarchy, progressive
disclosure, AI review, loading, empty states, and editor behavior. They MUST NOT determine
TalentLaunch colors, typography, brand voice, page composition, or visual identity.

TalentLaunch is a career intelligence workspace, not a collection of unrelated resume
tools. The interface must help a user answer three questions quickly:

1. What is the current state of my career evidence?
2. What supports or weakens it?
3. What is the next highest-value action?

The waitlist site is the brand authority. The authenticated application is the operational
expression of that brand. Marketing effects are translated for work surfaces rather than
copied literally: a resume editor needs calm focus, but it must still use TalentLaunch
color, type, icon, motion, and voice.

The product direction is **calm density**:

- Main work receives the strongest contrast.
- Navigation and supporting metadata recede.
- Scores are always explained by evidence.
- AI changes are previewed and approved, never silently applied.
- One screen is completed and verified before the next screen is changed.

Any UI implementation that could plausibly belong to Linear, Vercel, or another dark SaaS
product after removing the TalentLaunch wordmark has failed the brand requirement.

## Official Brand Contract

Before implementing any route, the route owner must review the live waitlist and identify
how the screen inherits its palette, typography, personality, motion, and premium feel.
The waitlist source overrides third-party inspiration unless an accessibility or task-
usability requirement demands a documented adaptation.

Every UI pull request must answer:

1. Which waitlist brand signals are inherited?
2. Which marketing signals were translated for an operational context, and why?
3. Which third-party references informed interaction only?
4. Does the screen still look and sound like TalentLaunch with the logo hidden?
5. Does the screen preserve accessibility, legibility, and task efficiency?

An exception to the brand system must be deliberate, documented, and approved. Convenience
or familiarity with another product is not an acceptable reason.

## Waitlist Brand Extraction

The live waitlist CSS and rendered interface establish the following foundation.

| Area | Waitlist signal | Application requirement |
| --- | --- | --- |
| Primary background | Near-black navy `#080a12` with deeper `#08090c` and black layers | Preserve `#080a12` as the application canvas; do not shift to slate, purple, or neutral gray |
| Brand blue | `#5b9be6` and stronger `#4e85bf` | Primary actions, selected states, focus, and active navigation |
| Highlight blue | `#9cc0ea` and pale `#bbd4f0` | High-confidence evidence, active labels, and restrained emphasis |
| Intelligence cyan | Cyan signals including `#00f2fe` and translucent cyan borders | AI processing, verified connections, and evidence activity only |
| Core typography | Inter for readable interface/body text | Use as the product UI and body foundation |
| Brand typography | Poppins for confident brand headings | Use for wordmark, page titles, major onboarding headings, and high-value milestones |
| Editorial accent | Instrument Serif italic/display | Use sparingly in public marketing, onboarding, and rare completed milestones; never in tables, forms, or dense reports |
| Technical typography | JetBrains Mono | Use for IDs, timestamps, compact telemetry, evidence labels, and technical values |
| Primary marketing CTA | High-contrast light capsule on the dark canvas | Preserve on public marketing and rare top-level conversion moments; product commands use compact brand-blue controls |
| Panels and glass | Translucent dark layers, faint white borders, blur, and inset highlights | Translate to tonal surfaces and 1px borders in workspaces; reserve blur for overlays and rare focal AI surfaces |
| Gradients | Metallic blue/white text and blue radial light around focal brand moments | Use only for brand copy, milestone feedback, or bounded AI processing; never as a dashboard or card-grid background |
| Shadows and glow | Deep black elevation plus soft blue illumination | Use on dialogs, overlays, and rare primary moments; static data panels remain flat |
| Radius | Capsules and large radii in marketing compositions | Preserve capsules for marketing CTAs/status tokens; operational controls use 6-8px and do not imitate marketing cards |
| Icon language | Clean line icons plus the distinctive assistant/robot brand asset | Continue Lucide for product commands; use the assistant asset only when it communicates onboarding, processing, or help |
| Ambient motion | Slow grid, aurora, float, twinkle, and marquee movement | Keep on marketing; operational pages use short state feedback and no ambient background movement |
| Interaction motion | Smooth eased state and CTA transitions | Translate to fast 120-220ms product feedback with reduced-motion support |
| Section spacing | Generous cinematic separation and focused central composition | Preserve generous onboarding/empty-state space; use 32-40px operational section rhythm |
| Voice | Direct, optimistic, premium, recruiter-outcome oriented | Keep concise, evidence-led copy without hype or guaranteed outcomes |

### Brand Translation by Context

| Waitlist expression | Public/auth/onboarding | Operational application |
| --- | --- | --- |
| Star/grid environment | Allowed as a restrained full-bleed brand scene | Not behind reports, editors, forms, tables, or admin views |
| Assistant/robot | Hero, onboarding, guided help, meaningful processing | Small contextual presence only; never repeated as decoration |
| Glass and blur | Allowed for focal forms and floating navigation | Dialogs, drawers, command surfaces, and one bounded AI focal state only |
| Metallic gradient | Brand headline or completion moment | Small progress/evidence accent only; no gradient panels |
| Large pill CTA | Primary marketing conversion | Status, segmented control, or rare upgrade CTA; standard commands use 6-8px radius |
| Instrument Serif | Editorial brand phrase | Rare milestone or onboarding accent, never operational copy |
| Slow ambient animation | Marketing atmosphere | Removed from repeated work and data surfaces |

This translation is not permission to dilute the brand. It is how the same identity behaves
appropriately in two different contexts.

## AI-First Product Language

Every product route should make it clear that TalentLaunch is an AI-powered career platform,
but it must do so through useful intelligence rather than decorative sparkle icons or fake
chat surfaces. Billing, settings, and payment operations must not invent AI content where it
does not serve the task; their TalentLaunch identity comes from the shared brand system.

Reusable AI interaction contracts:

- `AIWorkingState`: names the current stage, source being processed, elapsed state, and
  recovery options. It never exposes private chain-of-thought or fabricated "thinking" text.
- `AIRecommendation`: what, why, evidence, confidence, expected improvement, preview,
  approve/reject/edit actions, and result state.
- `AIConfidence`: a calibrated value and plain-language interpretation; color is secondary.
- `AITimeline`: source collection, comparison, generation, validation, approval, and applied
  events when the workflow has meaningful stages.
- `AIProgress`: accurate determinate progress when known and named indeterminate stages when
  unknown.
- `AIExplanation`: concise rationale, source provenance, limitations, and method disclosure.
- `EvidencePanel`: verified, inferred, conflicting, missing, and user-provided evidence.
- `ChangePreview`: before/after, exact target, score-impact range, apply, reject, and version.

These become shared components only after their behavior is proven across at least two
routes. They must all inherit the waitlist palette, typography, border language, and motion
character.

## Phase 0 Method

The audit reviewed:

- `.ai/README.md`, `docs/ENGINEERING.md`, and `docs/PRODUCT_REQUIREMENTS.md`.
- Every page, layout, loading route, error route, and not-found route under `src/app`.
- Every component under `src/components`.
- The current app shell and a live authenticated desktop render of `/dashboard`.
- The rendered waitlist and its production CSS at
  [talenthub-rho.vercel.app](https://talenthub-rho.vercel.app/), including palette,
  typography, radii, shadows, blur, gradients, transitions, and ambient motion.
- Product, accessibility, motion, and frontend-engineering references listed at the end
  of this document.

This was a research and architecture phase. No product component was redesigned and no
runtime dependency was added.

## Research Synthesis

| Reference | Principle to adopt | What not to copy |
| --- | --- | --- |
| TalentLaunch waitlist | Binding palette, typography, personality, motion character, premium contrast, and proof-led copy | Literal marketing composition behind operational work; translate those signals through the brand-context matrix |
| Linear | Calm information density, predictable action locations, fast keyboard paths, contextual disclosure | Issue-tracker conventions that do not map to career workflows |
| Vercel and Geist | Semantic tokens, strong type hierarchy, restrained surfaces, composable layout primitives | Monochrome treatment that removes TalentLaunch identity |
| Notion | Stable sidebar, low-friction navigation, progressive disclosure, direct manipulation | Document-first structure on analytics and operational pages |
| Cursor | AI beside the work, visible review state, inspectable changes, user-controlled apply | Chat as the default interface for every task |
| Enhancv | Editor-adjacent suggestions, guided fixes, immediate document feedback | Proprietary copy, layouts, scoring language, or decorative template identity |
| Teal | Job context inside resume workflows, content selection, match feedback | Turning every feature into a multi-step wizard |
| Rezi | ATS-safe template constraints and controlled formatting | Claims that a visual change guarantees a score or outcome |
| Kickresume | Inline section guidance, add/reorder controls, editor continuity | Consumer-marketing density in repeated work surfaces |
| Motion and Emil Kowalski | Fast, interruptible, purpose-driven feedback; transform/opacity first | Motion on every hover or repeated keyboard action |
| LottieFiles | Rare, licensed milestone or processing illustration | Decorative looping animation as a substitute for progress or content |
| Interfaces.dev | Craft through many small, testable typography, spacing, border, color, and feedback decisions | Treating isolated polish effects as a substitute for product hierarchy |
| Impeccable and frontend skills | Product-context design, accessibility, semantic controls, anti-template discipline | Generic AI gradients, excessive cards, pills, and ornamental dashboards |
| Playwright | Repeatable screenshots, keyboard checks, overflow checks, and interaction traces | Treating screenshots alone as usability validation |

## Current Frontend Baseline

The following static inventory is a Phase 0 baseline, not a permanent target:

| Signal | Current count | Meaning |
| --- | ---: | --- |
| Route-level page/layout/loading/error modules | 41 | The UI surface is large enough to require a shared standard before route polish |
| React component files | 48 | Reuse exists, but domain workspaces still own many local controls |
| Shared `PageHeader` usage | 5 | Page hierarchy is inconsistent across most routes |
| Shared `Card` usage | 30 | Cards are available but many routes use one-off bordered containers |
| Shared `Dialog` usage | 6 | Several complex flows still implement local overlays or inline expansion |
| Raw `<button>` elements | 208 | Button behavior, size, busy state, and visual priority are fragmented |
| Raw `<input>` elements | 217 | Validation, help, error, and touch behavior are fragmented |
| Raw `<select>` elements | 46 | Selection controls lack one canonical interaction contract |
| Raw `<table>` elements | 22 | Sorting, loading, empty, pagination, and mobile behavior are inconsistent |
| `rounded-2xl` or `rounded-3xl` uses | 39 | Older surfaces conflict with the current 8px product rule |
| Pill uses | 167 | Pills are being used beyond statuses, filters, and compact tags |
| Direct color utility uses | 787 | Semantic tokens are frequently bypassed |
| Explicit ARIA attributes | 350 | Accessibility intent is strong, but not yet consistently abstracted |

Largest client workspaces:

| Component | Lines | Primary risk |
| --- | ---: | --- |
| `resume/checker-flow.tsx` | 3,137 | Intake, report, editor, history, interview, and fix UI share one change surface |
| `recruiter/recruiter-workspace.tsx` | 1,742 | Navigation, jobs, candidates, team, detail, and analytics are tightly coupled |
| `resume/builder-workspace.tsx` | 1,298 | Editor state, outline, inspector, variants, scoring, and exports are tightly coupled |
| `applications/application-board.tsx` | 1,037 | Pipeline, forms, detail, kits, interviews, and timeline are tightly coupled |
| `linkedin/linkedin-flow.tsx` | 893 | Intake, scoring, recommendations, rewrites, history, and feedback share one surface |

These files should not be split merely to reduce line counts. They should be separated
only at stable UI ownership boundaries during their route phase, while preserving the
existing services and contracts.

## What Is Already Strong

- The desktop sidebar has clear groups, visible active state, icons, and useful labels.
- The mobile navigation traps focus, restores focus, handles Escape, and locks body scroll.
- The overview already prioritizes one next action instead of presenting a wall of metrics.
- `Page`, `PageHeader`, `Button`, `Card`, `Dialog`, `Alert`, `Progress`, and `Skeleton`
  provide a credible primitive foundation.
- Dialogs and progress indicators already include important accessibility semantics.
- Reduced-motion handling exists in global report and checker styles.
- Checker and builder workflows already preserve evidence, confidence, review, and user
  approval rather than promising artificial score improvements.
- Heavy checker modules are dynamically loaded in the report flow.
- The product uses Lucide consistently for most familiar actions.

## Cross-Cutting Problems

### 1. Two Visual Generations Coexist

Newer routes use semantic tokens, restrained borders, full-width bands, and `PageHeader`.
Older routes use direct white/amber/rose colors, large rounded cards, pill buttons, and
local page headings. The result feels like several products sharing one sidebar.

### 2. Page Hierarchy Is Not Canonical

Only a small number of pages use `PageHeader`. Status, plan badges, page actions, dev
notices, and descriptions move between routes. The same action may appear in the title,
inside a card, or below explanatory copy.

### 3. Meaningful Text Is Often Too Small or Too Faint

`--subtle` is `#5a6b88`, which has approximately 3.66:1 contrast against the current
background. It is acceptable for non-essential decoration but not for meaningful 9px,
10px, or 11px labels. Builder and admin surfaces use many such labels.

### 4. AI Output Needs One Trust Contract

Several modules explain evidence and confidence well, but action placement and review
states differ. All AI suggestions need the same sequence: source, proposed change,
reason, confidence, expected effect, preview, approve/reject, result, undo or version.

### 5. State Design Is Uneven

Dashboard, checker, and portfolio have route-level skeletons. Many other data-heavy routes
do not. Empty, stale, loading, permission, partial-data, dev-mode, and provider-error
states are often implemented as one-off paragraphs.

### 6. Tables Are Desktop-First

Admin tables commonly set minimum widths from 760px to 1,480px and rely on horizontal
scroll. That is acceptable as a fallback, not as the primary mobile interaction. Dense
records need compact cards or detail routes below tablet widths.

### 7. Large Workspaces Slow Safe Polish

The largest client components contain multiple screen regions and state machines. Any
visual change can trigger unrelated rerenders and regressions. Stable subregions should
be memoized or extracted only when their route phase begins.

### 8. Marketing and Product Branding Are Not Fully Connected

The local landing page is functional, but its centered feature-card composition is less
distinctive than the waitlist reference. Clerk auth pages also appear largely unframed by
the TalentLaunch brand. This is lower priority than the signed-in core funnel.

### 9. Encoding Artifacts Exist

Several source strings display mojibake-like punctuation in comments and user-facing
copy. The UI phase that touches each route must normalize those strings to ASCII or valid
UTF-8 and add a regression search.

## Route Audit

Issue labels: `UX` interaction or flow, `A11Y` accessibility, `VIS` visual hierarchy,
`LAY` layout or responsiveness, `NAV` navigation, `PERF` rendering or loading, and `CON`
consistency.

### Public and System Routes

| Route | Current strengths | Main findings | UI phase |
| --- | --- | --- | ---: |
| `/` | Real pricing data, direct auth actions, semantic sections | `VIS`: weaker brand translation than the waitlist; generic feature cards. `CON`: direct and shared controls coexist. `A11Y`: modal auth trigger must retain visible names and focus behavior. `PERF`: keep server-rendered pricing. Encoding cleanup required. | After core product |
| `/sign-in` | Uses Clerk's maintained auth UI | `VIS`: not integrated with the waitlist identity. `UX`: lacks concise product context and recovery/help. `LAY`: verify narrow and short viewports. | 2 |
| `/sign-up` | Uses Clerk's maintained auth UI | Same auth-shell issues as sign-in; do not replace Clerk internals. | 2 |
| `/recruiter` | Consent-based workspace and broad workflow coverage | `UX`: too many modes in one 1,742-line surface. `NAV`: should feel like a separate role workspace. `LAY`: tables/details need mobile alternatives. `PERF`: isolate mode-level rendering. | 12 |
| Global error | Sentry capture and a clear retry | `CON`: global and route error screens use different primitives. `A11Y`: preserve focus and announce retry result. | 1 |
| Not found | Clear recovery links | `VIS`: acceptable; align spacing and button hierarchy with the global empty-state primitive. | 1 |

### Candidate Workspace Routes

| Route | Current strengths | Main findings | UI phase |
| --- | --- | --- | ---: |
| `/dashboard` | Strong next-action hierarchy, evidence status, honest guidance offer | `VIS`: some supporting text is too faint. `UX`: status and plan chips should use one badge contract. `LAY`: validate the human-guidance side card at tablet widths. | 3 |
| `/dashboard/checker` | Best current funnel; clear Base Resume framing, application JD reuse, report/editor integration, loading state | `UX`: intake and report still live in a 3,137-line component. `VIS`: report density can obscure the single next fix. `PERF`: isolate report regions and keep heavy dynamic imports. `A11Y`: validate every custom tab/segmented control with APG keyboard behavior. | 4 and 5 |
| `/dashboard/builder` | Canonical Base Resume, variants, autosave, ATS analysis, editor, design inspector, review queue | `UX`: too many simultaneous controls. `VIS`: meaningful 9px/10px text and dense right inspector reduce legibility. `LAY`: editor rail, canvas, and inspector need explicit tablet/mobile modes. `PERF`: separate stable rails and derived analysis. | 6 |
| `/dashboard/resume` | Deterministic JD match and history reuse | `CON`: older heading/badge/notices do not use page primitives. `UX`: relationship to applications and builder variants is not immediately clear. `PERF`: add route-level loading state. Encoding cleanup required. | 7 |
| `/dashboard/applications` | Real pipeline, follow-ups, company context, variants, kits, interviews, and timeline | `UX`: board, forms, detail, kit, and interview work compete in one component. `LAY`: dense detail requires a desktop panel and dedicated mobile route/view. `PERF`: isolate active record from board rerenders. | 7 |
| `/dashboard/interviews` | Paid, evidence-grounded practice from a target role or owned application | `UX`: keep one-question focus, explicit evidence boundaries, and clear completion feedback. `LAY`: preserve keyboard and mobile practice flows. `TRUST`: AI may coach but never invent experience or edit the Base Resume. | 7 |
| `/dashboard/github` | Free audit boundary and pay-at-push model are clear | `CON`: older page header, pills, and local notices. `A11Y`: large flow has little shared semantic-control coverage. `UX`: distinguish profile evidence work from project commerce. `PERF`: keep template file contents server-only. | 8 |
| `/dashboard/linkedin` | Evidence-grounded scoring, history, profile differences, rewrites, and checklist | `UX`: intake, report, rewrite, history, and content studio need clearer modes. `VIS`: upgrade and dev states use older large cards. `A11Y`: controls need canonical button, tab, and feedback behavior. | 9 |
| `/dashboard/portfolio` | Honest partial-data warnings, score evidence, runtime metrics, approval queue | `VIS`: ten equal score cards create a wall of competing information. `UX`: primary limitation and next action should precede the score matrix. `LAY`: table and metric grids need compact mobile forms. | 10 |
| `/dashboard/career` | Unified evidence, skill graph, roadmap, profile sync, portfolio status | `UX`: long dashboard needs section navigation and one prioritized action. `VIS`: many equal-weight sections. `CON`: local header instead of `PageHeader`. | 11 |
| `/dashboard/guidance` | Focused paid service with profile context and no outcome guarantee | `UX`: preserve a short checkout path; clearly separate payment, scheduling, and completed states. `VIS`: avoid turning service scope into four equal marketing cards. | 3 support route |
| `/dashboard/billing` | Live plan catalog, current subscription, payment history, one-time service | `UX`: recommended action and current entitlement need stronger priority than the full catalog. `LAY`: payment table needs mobile record rows. `CON`: direct table markup and imported card styles. | 12 support route |
| `/dashboard/settings` | TalentLaunch preferences, Clerk account controls, danger zone | `CON`: older rounded cards, direct form control, and Clerk styling. `UX`: add local section navigation and local save states. `A11Y`: checkbox groups need fieldset/legend semantics. | 2 support route |

Compatibility routes `/dashboard/sharing`, `/dashboard/organization`, and
`/dashboard/memory` redirect to active product routes. Keep
them for backward compatibility. Do not design new screens for them.

### Admin Routes

| Route | Current strengths | Main findings | UI phase |
| --- | --- | --- | ---: |
| `/dashboard/admin` | Live metrics, schema health, product intelligence coverage | `VIS`: too many equal sections and metrics. `UX`: exceptions and operational actions should precede trend detail. `PERF`: defer noncritical charts. | 12 |
| `/dashboard/admin/users` | Shared table primitives, filters, live activity/payment counts | `LAY`: 1,180px table needs a mobile record layout. `UX`: durable filter state, sorting, result count, and pagination need one contract. | 12 |
| `/dashboard/admin/users/[userId]` | Broad profile, resume, access, subscription, and activity control | `UX`: a 554-line all-in-one form page needs section navigation and local save state. `A11Y`: repeated forms need explicit headings and error summaries. | 12 |
| `/dashboard/admin/projects` | Central library, filters, assignment, edit/delete, upload | `CON`: older large radii and pill commands. `UX`: project records need a compact list/table and detail editor boundary. `LAY`: current filter grid is fragile at intermediate widths. | 12 |
| `/dashboard/admin/ai` | Provider configuration, routing, models, usage, tokens, attempts | `LAY`: three tables up to 1,250px wide. `UX`: health, failures, cost, and configuration compete. `A11Y`: icon-only save controls need consistent tooltips and status announcements. | 12 |
| `/dashboard/admin/integrations` | Masked secrets, env fallback, replace/clear/test actions | `UX`: save, clear, and test need per-field state and consequences. `CON`: pill buttons and direct forms. `A11Y`: result feedback must be associated with the tested integration. | 12 |
| `/dashboard/admin/pricing` | Live catalog, plan performance, coupons, project and guidance pricing | `UX`: long page combines monitoring and editing. `VIS`: effective price and pending changes need a clearer comparison. `A11Y`: table and forms need shared field errors. | 12 |
| `/dashboard/admin/payments` | Real payment mapping, filters, proof, provider refresh, refund, subscription timeline | `LAY`: 1,480px primary table. `UX`: reconciliation list and payment operations should be master/detail. `A11Y`: destructive and async actions need consistent announcements. | 12 |
| `/dashboard/admin/audit` | Filters, retention, archive, AI activity | `A11Y`: table page has little explicit semantics beyond native markup. `UX`: event detail, before/after values, and actor/resource search need a detail contract. | 12 |
| `/dashboard/admin/guidance` | Real booking queue and status management | `LAY`: 1,080px table with a 288px inline form is not mobile viable. `UX`: use queue plus booking detail. | 12 |

The admin secondary navigation also needs an active state and `aria-current`. It should
remain a separate workspace inside the authenticated shell, not become another primary
sidebar group.

## Component Audit

### Shared and Shell Components

| Component | Decision |
| --- | --- |
| `ui/button.tsx` | Keep and extend with busy state, leading/trailing icon slots, destructive confirmation guidance, and mobile target rules. |
| `ui/card.tsx` | Keep. Restrict to independent records, tools, and summaries; remove page-section card usage during route work. |
| `ui/dialog.tsx` | Keep. Add size variants and shared async footer behavior; retain current focus trap and restore behavior. |
| `ui/feedback.tsx` | Keep. Add determinate/indeterminate task states, empty state, and retry action contracts. |
| `ui/form.tsx` | Extend into `FormField` with help, error, success, required, disabled, and pending semantics. |
| `ui/page.tsx` | Keep. Make it mandatory for standard routes; add stable page action/status slots only if real route needs justify them. |
| `ui/table.tsx` | Extend into a data-table composition with sorting, filters, pagination, empty/loading/error, and mobile fallback. |
| `sidebar-nav.tsx` | Keep. Revisit grouping and density in UI Phase 2; current active semantics are sound. |
| `mobile-nav.tsx` | Keep. Current focus, Escape, inert, and scroll-lock behavior is a quality baseline. |
| `dashboard-topbar.tsx` | Keep and polish for narrow widths, page location, and predictable global actions. |
| `logo.tsx` | Keep as the product wordmark signal; avoid multiple competing logo treatments. |
| `powered-by-dorklab.tsx` | Keep at shell/footer level only; never place it inside primary work. |
| `score-gauge.tsx` | Keep if circular comparison materially helps; do not use gauges for every score. |
| `delete-account-button.tsx` | Keep; align with canonical confirmation and async feedback. |
| `telemetry/product-analytics.tsx` | No visual change. Preserve low runtime overhead. |

### Resume Components

| Component | Decision |
| --- | --- |
| `resume/checker-flow.tsx` | Preserve behavior. During Phases 4-5, split intake, report navigation, diagnostics, editor, and report actions at stable ownership boundaries. |
| `resume/builder-workspace.tsx` | Preserve state and contracts. During Phase 6, split outline, canvas toolbar, inspector, review queue, and versions without creating a second editor state. |
| `resume/builder-onboarding.tsx` | Keep. Reduce card repetition and make profile-source provenance clearer. |
| `resume/document-editor.tsx` | Keep as the editor surface. Do not introduce another resume editor or source of truth. |
| `resume/structured-content-panel.tsx` | Keep. Align field editing and validation with shared forms. |
| `resume/role-discovery-panel.tsx` | Keep. Present generated roles/JDs as evidence-backed options, not guaranteed fits. |
| `resume/resume-template-preview.tsx` | Keep. Thumbnails must match exported layout closely and remain ATS-safe. |
| `resume/resume-tailoring-queue.tsx` | Keep. Reuse the canonical action-queue contract. |
| `resume/resume-intelligence-dashboard.tsx` | Keep. Migrate score, evidence, and roadmap presentation to shared report primitives. |
| `resume/resume-improvement-studio.tsx` | Keep. Standardize suggestion preview, approval, result, and undo/version behavior. |
| `resume/resume-history.tsx` | Keep. Use a compact timeline/list pattern and explicit current-version state. |
| `resume/report-explanation.tsx` | Keep as explanatory content; avoid duplicating explanation inside every score card. |
| `resume/optimizer-editor.tsx` | Review with builder/editor phase for overlapping editing responsibilities; remove only after compatibility is proven. |
| `resume/match-flow.tsx` | Keep as JD-match behavior. Align it visually with applications and builder variants in Phase 7. |
| `resume/cover-letter-card.tsx` | Keep as an independent generated artifact with review/copy/export states. |

### Product Domain Components

| Component | Decision |
| --- | --- |
| `applications/application-board.tsx` | Preserve behavior; split board/list, active detail, kit, interview, and timeline rendering in Phase 7. |
| `linkedin/linkedin-flow.tsx` | Preserve behavior; separate intake, report, recommendations, rewrites, and history in Phase 9. |
| `linkedin/linkedin-content-studio.tsx` | Keep as an explicit content mode, not a default dashboard section. |
| `github/github-flow.tsx` | Keep; separate evidence report from paid project-push selection. |
| `github/profile-readme-card.tsx` | Keep as a focused artifact action. Standardize copy/download feedback. |
| `portfolio/portfolio-workspace.tsx` | Keep; promote limitation/next action and reduce equal-weight score cards in Phase 10. |
| `career/career-dashboard.tsx` | Keep; add section navigation and priority hierarchy in Phase 11. |
| `career/profile-sync-panel.tsx` | Keep; it already matches the approval-first product architecture. |
| `career/candidate-sharing.tsx` | Keep off primary candidate navigation unless the active product flow exposes it. |
| `career/career-memory-dashboard.tsx` | Compatibility-only while its route redirects. Do not invest in its standalone UI. |
| `interviews/interview-workspace.tsx` | Keep as the shared paid candidate and admin-QA workspace. Preserve ownership checks, evidence grounding, and one-question focus. |
| `guidance/career-guidance-checkout.tsx` | Keep; make payment/scheduling/completion states explicit. |
| `billing/plans.tsx` | Keep; add a clear recommendation and comparison behavior without marketing-card inflation. |
| `enterprise/enterprise-workspace.tsx` | Compatibility-only while organization routes are retired. No UI investment. |
| `recruiter/recruiter-workspace.tsx` | Preserve admin/recruiter behavior; split by workspace mode in Phase 12. |

### Admin Components

| Component | Decision |
| --- | --- |
| `admin/project-upload-panel.tsx` | Keep. Standardize file validation, progress, errors, and completion state. |
| `admin/confirm-submit-button.tsx` | Keep temporarily. Migrate to canonical `ConfirmDialog` when that primitive exists. |
| `admin/admin-charts.tsx` | Keep. Add accessible summaries and defer rendering below the fold where possible. |
| `src/app/dashboard/admin/ai/intelligence-panel.tsx` | Keep as a page-local helper for the AI admin route; align charts and filters with the shared analytics contract. |

## Canonical Design Principles

1. **The waitlist is the brand authority.** Every screen must visibly belong to the same TalentLaunch ecosystem.
2. **Evidence before decoration.** A score without evidence and next action is unfinished.
3. **One primary action per view or task region.** Secondary commands recede.
4. **Calm density.** Use alignment, dividers, and typography before adding containers.
5. **Progressive disclosure.** Start with state and next action; reveal technical detail on demand.
6. **Review before apply.** AI proposes; the user approves; the system records the result.
7. **Stable geometry.** Loading, validation, dynamic labels, and controls must not shift core layout.
8. **Honest intelligence.** Scores express readiness and confidence, not hiring guarantees.
9. **Accessible by default.** Keyboard, focus, labels, contrast, reduced motion, and zoom are component contracts.
10. **Mobile is a task mode.** Recompose complex workspaces instead of shrinking desktop columns.
11. **Earn every dependency.** Prefer existing primitives and CSS; add a library only for a proven interaction need.

## Design Tokens

### Color System

Preserve the current brand foundation:

| Role | Token | Current value | Rule |
| --- | --- | --- | --- |
| App canvas | `--background` | `#080a12` | Default page and shell background |
| Base surface | `--surface` | `#0b0f18` | Quiet grouped content |
| Elevated surface | `--surface-elevated` | `#0e121c` | Sticky tools and distinct work regions |
| Raised surface | `--surface-raised` | `#131a2a` | Controls and selected records |
| Hover surface | `--surface-hover` | `#141928` | Pointer/focus hover only |
| Control | `--control` | `#0a0e17` | Inputs and editor controls |
| Primary text | `--foreground` | `#eef3f9` | Headings and important values |
| Secondary text | `--muted` | `#9ca3af` | Explanations and metadata |
| Tertiary text | `--subtle` | currently `#5a6b88` | Raise to at least `#71809a` when text carries meaning; keep current value only for decorative marks |
| Primary action | `--brand` | `#5b9be6` | One primary command and selected state |
| Strong brand | `--brand-strong` | `#4e85bf` | Primary hover/pressed treatment |
| Brand text | `--brand-light` | `#bbd4f0` | Active labels and restrained emphasis |
| Intelligence | `--info` | `#22d3ee` | AI activity, connected evidence, and verification only |
| Semantic states | success/warning/danger | Existing tokens | Never use as decoration or a second brand palette |

Rules:

- Replace direct `white/*`, `amber-*`, `rose-*`, `sky-*`, and similar UI colors with
  semantic tokens during each route phase.
- Color never communicates status alone; pair it with text and/or an icon.
- Gradients, glow, and glass are official brand signals, but their use is contextual:
  bounded AI processing, milestone feedback, overlays, and rare focal actions only. They
  must not become dashboard backgrounds, decorative blobs, or repeated data-card effects.
- Dark mode is the supported product theme. Do not add a light-mode toggle until all
  components consume semantic tokens and a complete light palette is designed and tested.

### Typography Scale

The waitlist typography is authoritative:

- `--font-brand`: Poppins for the wordmark, page titles, onboarding headings, and major
  milestones.
- `--font-ui`: Inter for body copy, controls, tables, reports, editors, and repeated work.
- `--font-display`: Instrument Serif for rare public, onboarding, and milestone accents.
- `--font-mono`: JetBrains Mono for identifiers, compact evidence labels, timestamps, and
  technical values.

Phase 1 should load these through the existing Next.js font architecture and provide safe
fallbacks. Geist can remain only as a temporary compatibility fallback during migration;
it is not the future brand typography. Do not scale font size with viewport width.

| Style | Size / line height | Usage |
| --- | --- | --- |
| Marketing display | 40/44 to 48/52 | Public marketing only; never in dashboards |
| Page title | 24/32, 600 | One `h1` per page |
| Section title | 20/28, 600 | Primary page sections |
| Panel title | 16/24, 600 | Compact tools and independent records |
| Body | 14/22 or 16/24 | Explanations and form content |
| Compact body | 12/18 | Dense metadata with sufficient contrast |
| Eyebrow/label | 10/14 mono uppercase | Non-essential orientation only |

Meaningful text must not render below 11px. Do not use uppercase for paragraphs, actions,
or long labels. Letter spacing remains zero except the existing mono orientation labels,
which must still fit at 200% zoom.

### Spacing System

Use a 4px base with the following approved steps:

`4, 8, 12, 16, 20, 24, 32, 40, 48, 64`

- Related control label to control: 6-8px.
- Controls within a group: 8-12px.
- Content inside a panel: 16-24px.
- Between page sections: 32-40px.
- Major marketing bands: 64px or more.
- Do not use spacing to simulate a card around an entire page section.

### Grid and Page Widths

- Desktop sidebar: 256px, collapsible only after Phase 2 usability validation.
- Standard content: `max-w-7xl`.
- Reading/form content: `max-w-4xl`.
- Full workbench: no arbitrary max width; use explicit rail/canvas/inspector tracks.
- Standard content grid: 12 conceptual columns with 24px desktop gutters.
- Tablet: 8 conceptual columns, 20-24px page padding.
- Mobile: 4 conceptual columns, 16px page padding.
- Document workbench desktop target: 220-260px outline, flexible canvas, 300-340px inspector.
- Never keep three interactive columns on mobile. Use tabs or a bottom sheet with one
  visible task surface at a time.

### Radius Rules

- Controls and compact rows: 6px.
- Cards, dialogs, panels, and modals: 8px maximum.
- Pills: statuses, filter tokens, segmented controls, and avatars only.
- Resume paper and tables use subtle or no radius.
- Do not add nested rounded containers.

### Shadow System

- Base surfaces: no shadow; use border or tonal separation.
- Interactive card hover: border/color change first; no lift for static metrics.
- Sticky toolbars: subtle `0 1px 2px` separation only when content scrolls underneath.
- Dialogs, drawers, and popovers: existing `--shadow-dialog`.
- Do not combine a strong border, strong shadow, and tinted background on one element.

## Motion System

Motion explains state, continuity, or direct manipulation.

| Motion | Duration | Use |
| --- | ---: | --- |
| Hover/focus color | 120-150ms | Buttons, rows, controls |
| Local state change | 150-180ms | Tabs, disclosure, success state |
| Drawer/dialog enter | 180-220ms | Short transform plus opacity |
| Layout transition | 220-280ms | Reordering or inspector mode changes only |
| Progress | Task-dependent | Accurate determinate progress; continuous indeterminate motion only when duration is unknown |

Rules:

- Animate `transform` and `opacity`; avoid layout-heavy width/height animation where possible.
- Interactions must be interruptible. Never delay navigation for animation.
- Do not animate high-frequency keyboard actions.
- Honor `prefers-reduced-motion`; provide immediate state changes and static fallbacks.
- Do not add a motion library for CSS-level transitions. Motion is justified only for
  shared-layout changes, interruptible drawers, reorder feedback, or gesture behavior.
- Lottie is permitted only for a rare processing or completion moment with a licensed,
  self-hosted, size-bounded asset and static reduced-motion fallback.

## Interaction Rules

- Use icons for familiar tool commands and icon plus text for irreversible or primary actions.
- Every unfamiliar icon-only button has an accessible name and visible tooltip.
- Buttons expose idle, hover, active, focus, disabled, pending, success, and error states.
- Forms validate near the field and summarize blocking errors at the form boundary.
- Destructive actions name the record and consequence before confirmation.
- Use tabs only for peer views. Use disclosure for optional detail. Use a stepper only when
  the task truly has an irreversible sequence.
- Selected rows and cards use semantic selected state, not a larger shadow.
- Preserve user input when an API call fails.
- Provide undo for reversible local edits and version history for persisted resume edits.

## Component Guidelines

UI Phase 1 should extend the existing system with the smallest set of shared contracts:

- `StatusBadge`: icon, label, semantic tone.
- `Tabs` and `SegmentedControl`: ARIA APG keyboard behavior.
- `Tooltip`: accessible hover and focus explanation for icon commands.
- `Toolbar`: stable command grouping and overflow behavior.
- `MetricStrip`: comparable values without decorative cards.
- `FilterBar`: search, filters, sort, reset, active count, and result count.
- `DataTable`: sorting, pagination, selection, loading, empty, error, and mobile record view.
- `ScoreSummary`: score, label, confidence, explanation, evidence, and next action.
- `EvidenceRow`: claim, source, proof strength, confidence, and action.
- `ActionQueue`: ordered task, impact, effort, evidence, status, and completion.
- `EmptyState`: context, one next action, optional secondary help.
- `FormField` and `FormSection`: labels, help, errors, save state, and dirty state.
- `DetailPanel`: desktop side panel and dedicated mobile detail mode.
- `ConfirmDialog`: record, consequence, typed or explicit confirmation where warranted.
- `AsyncNotice`: local pending, success, failure, and retry state.

Do not create a generic component if it has only one real caller. Let each route prove the
contract before promoting it to `src/components/ui`.

## Responsive Rules

- Start with the user's task, not a smaller desktop screenshot.
- At 768px and below, sidebar navigation becomes the existing modal drawer.
- At tablet width, two-pane workspaces may remain only if each pane is independently usable.
- At mobile width, workbenches use one active surface with persistent context and a clear
  way back; do not stack outline, canvas, and inspector into one endless page.
- Wide tables become record lists or summary rows plus detail; horizontal scroll is fallback.
- Page actions wrap below the title and expand to full width only when it improves clarity.
- Touch targets are at least 44px; tightly spaced desktop targets still meet WCAG's 24px
  minimum and spacing requirements.
- No horizontal document overflow at 320px CSS width or 200% zoom.
- Long names, URLs, job titles, and identifiers wrap or truncate with an accessible full value.

## Accessibility Rules

Target WCAG 2.2 AA.

- One descriptive `h1`; headings do not skip levels for visual sizing.
- Every control has a programmatic name that matches its visible label.
- Focus order follows reading and task order; focus is never hidden behind sticky regions.
- Dialogs, drawers, tabs, menus, and disclosures follow WAI-ARIA Authoring Practices.
- All actions are keyboard-operable; drag/reorder has button and keyboard alternatives.
- Status changes use a scoped `aria-live` region without repeating whole pages.
- Contrast is at least 4.5:1 for normal meaningful text and 3:1 for large text/UI graphics.
- Errors identify the field, explain recovery, and preserve entered values.
- Charts have a text summary and accessible data alternative.
- Reduced motion removes non-essential transforms and repeated animation.
- Verify 200% browser zoom and 400% text reflow for primary workflows.

## State Guidelines

### Loading

- Render the page frame and known content immediately.
- Use skeletons that match final geometry for initial page data.
- Use determinate progress for uploads, parsing stages, exports, and known multi-step jobs.
- Use indeterminate progress only when duration cannot be estimated.
- Name the current long-running stage in plain language; never display fabricated percentages.
- Keep unrelated navigation and saved content usable while background work runs.

### Empty

Every empty state answers:

1. What is missing?
2. Why does it matter here?
3. What single action creates the first useful result?

Do not advertise a feature list in an empty operational screen.

### Error

- State what failed, what data remains safe, and the next recovery action.
- Distinguish validation, permission, configuration, provider, network, and partial-data errors.
- Keep technical IDs behind a details disclosure unless an admin needs them immediately.
- Error pages and inline errors use the same semantic tone and retry contract.

### Success

- Confirm the object and action, not merely "Success".
- Show the next relevant action only when it is useful.
- Do not use confetti or celebratory motion for repeated saves.

## AI Interaction Guidelines

Every AI recommendation must expose:

- **What:** the exact field, bullet, section, claim, or artifact affected.
- **Why:** the observed problem in user language.
- **Evidence:** source data from resume, JD, GitHub, LinkedIn, portfolio, or application.
- **Confidence:** calibrated and labeled; unknown is allowed.
- **Expected improvement:** likely qualitative or bounded mechanical effect, never a hiring promise.
- **Preview:** before/after or proposed addition.
- **Control:** apply, reject, edit, copy, or defer.
- **Result:** confirmed applied location and version/change record.

AI progress should reveal meaningful stages such as extracting, comparing, drafting, and
validating. Do not animate fake thought text or expose internal chain-of-thought. Generated
content must be distinguishable from verified evidence. A user should always be able to
answer, "Why did TalentLaunch suggest this?"

## Dashboard Layout Guidelines

1. Page header: current state and at most one primary action.
2. Priority band: the next highest-value action and reason.
3. Comparable status strip: only metrics required for the current decision.
4. Main work: evidence, queue, table, editor, or report.
5. Supporting detail: history, education, method, or secondary offer.

Do not begin dashboards with six equal statistic cards. Do not use cards for page sections.
Repeated record cards are acceptable when the records are independently actionable.

## Page Layout Guidelines

- **Intake page:** one primary input/task, concise trust and format guidance, recent history below.
- **Report page:** score/context rail, prioritized findings, evidence detail, next action.
- **Editor workbench:** stable toolbar, canvas, outline/navigation, contextual inspector.
- **Operational list:** header, filters, result count, table/list, detail mode.
- **Settings page:** section navigation, form sections, local save state, danger zone last.
- **Payment page:** entitlement first, recommended action, transparent comparison, history.
- **Admin page:** exceptions/action queue first, live metrics second, deep analysis last.

## Frontend Performance Rules

- Keep pages as Server Components unless interaction requires client state.
- Dynamically load Tiptap, PDF/report, charts, and other heavy route-only modules.
- Do not load hidden inspector modes until requested if they have meaningful bundle/runtime cost.
- Memoize stable workspace rails only after profiling confirms rerender cost.
- Virtualize or paginate long admin tables; do not render unbounded rows.
- Preserve stable keys and avoid derived state duplicated across parent and child components.
- Use CSS for standard motion. Do not add Motion or Lottie to the shared bundle by default.
- Record Web Vitals and route-specific interaction latency before and after each phase.

## Implementation Roadmap

The order below is binding unless a production issue changes priority.

### UI Phase 1: Global Design System

- Extract the waitlist palette, Poppins/Inter/Instrument Serif/JetBrains Mono roles, border
  language, CTA treatment, glass rules, gradients, shadows, and motion character into
  semantic product tokens. Third-party product palettes and typography are prohibited.
- Normalize spacing, radius, focus, control heights, and state behavior around those brand
  tokens.
- Extend existing primitives before creating new ones.
- Add status, tabs, tooltip, toolbar, form field, empty state, filter bar, data table,
  score summary, evidence row, action queue, and confirmation contracts as proven.
- Establish shared AI working, recommendation, confidence, timeline, progress, explanation,
  evidence, and change-preview contracts without exposing chain-of-thought.
- Extend the design-system test to reject unapproved palette, font, radius, gradient, glow,
  and glass usage outside documented brand contexts.
- Add Storybook only if isolated component review cannot be achieved with existing routes;
  do not add it by default.
- Add component-level accessibility and visual regression tests.

### UI Phase 2: App Shell

- Normalize page headers, breadcrumbs/location, route status, and global actions.
- Refine sidebar grouping by user intent without changing route URLs.
- Polish mobile topbar and drawer at 320-430px.
- Standardize auth, settings, error, not-found, loading, and permission shells.

### UI Phase 3: Dashboard

- Perfect `/dashboard` and its guidance handoff.
- Preserve the existing next-action model.
- Make profile evidence and supporting actions legible at every viewport.

### UI Phase 4: Resume Check Intake

- Perfect the upload/Base Resume state, target-role context, application JD reuse, history,
  validation, parsing progress, partial failure, and first-result transition.

### UI Phase 5: Resume Report

- Perfect report navigation, score explanation, priority queue, evidence, apply-fix preview,
  confidence, document handoff, export, and report history.

### UI Phase 6: Resume Builder

- Perfect outline, canvas, editor toolbar, template preview, design inspector, AI review,
  variants, autosave, page fit, and export verification.
- Recompose tablet/mobile modes rather than shrinking the desktop workbench.

### UI Phase 7: Applications and Resume Match

- Perfect application list/board, filters, follow-ups, detail, JD, resume variant, kit,
  interview prep, and `/dashboard/resume` handoff.

### UI Phase 8: GitHub

- Perfect connect/status, evidence report, repository priorities, README actions, project
  selection, unlock checkout, push progress, and result state.

### UI Phase 9: LinkedIn

- Perfect import/URL state, scoring, section diagnostics, profile differences, rewrite
  review, history, post suggestions, and publishing connection state.

### UI Phase 10: Portfolio

- Perfect URL/scan state, data limitations, health summary, runtime evidence, prioritized
  improvements, approval history, project verification, and analysis history.

### UI Phase 11: Career Dashboard

- Perfect unified profile, readiness, skill evidence, conflicts, profile sync approval,
  roadmap, timeline, and the single next action.

### UI Phase 12: Admin and Account Operations

- Perfect admin shell first, then Users, Payments, Projects, AI, Integrations, Pricing,
  Audit, and Guidance.
- Polish Billing and recruiter/admin-only workspace with the same operational patterns.
- Do not expose retired Memory or Organization UI merely because backend code exists.

### UI Phase 13: Mobile and Final Polish

- Re-test every completed route at mobile, tablet, desktop, 200% zoom, reduced motion,
  keyboard-only, slow network, partial data, and long-content states.
- Polish only verified issues. Do not reopen completed screen architecture without evidence.
- Review the public landing page after the signed-in product language is stable.

## Route Priority

| Priority | Routes |
| --- | --- |
| P0 core conversion | `/dashboard`, `/dashboard/checker`, `/dashboard/builder` |
| P1 career execution | `/dashboard/applications`, `/dashboard/resume`, `/dashboard/interviews`, `/dashboard/github`, `/dashboard/linkedin` |
| P1 evidence | `/dashboard/portfolio`, `/dashboard/career` |
| P1 monetization/support | `/dashboard/billing`, `/dashboard/guidance`, `/dashboard/settings` |
| P1 operations | All `/dashboard/admin/*` routes |
| P2 role workspace | `/recruiter` |
| P2 public/system | `/`, auth, errors, and not-found |
| Compatibility only | `/dashboard/sharing`, `/dashboard/memory`, `/dashboard/organization` |

## Screen-by-Screen Workflow

Every route phase follows this sequence:

1. Research the route's user decision and supporting evidence.
2. Produce a low-detail wireframe using existing functionality.
3. Confirm the UX flow, states, and one primary action.
4. Map existing components, services, and state ownership.
5. Specify desktop composition and stable dimensions.
6. Specify tablet recomposition.
7. Specify mobile task mode.
8. Specify motion and reduced-motion behavior.
9. Review keyboard, semantics, contrast, zoom, and error recovery.
10. Implement incrementally using existing contracts.
11. Run focused tests, lint, TypeScript, and route visual QA.
12. Polish only after behavior and accessibility pass.

## Definition of Done for One Screen

A future route change is complete only when evidence has reopened engineering and every applicable
check below passes. This is the canonical design-review gate; feature briefs must not create a
competing checklist.

### Evidence and product intent

- [ ] The change cites an accepted `PI-*` insight or an allowed security, privacy, reliability,
  legal, or production-incident exception.
- [ ] The affected Product Principle, KPI, bounded scope, and Round 2 validation method are named.
- [ ] The screen answers `Where am I?`, `How am I doing?`, and `What should I do next?`.
- [ ] One primary action is visually dominant, with no more than three primary decisions above the
  fold.
- [ ] Advanced controls and supporting evidence use progressive disclosure without hiding blockers.
- [ ] A new participant can state the screen's purpose and next action within five seconds during
  validation.

### Brand, hierarchy, and typography

- [ ] The route review identifies inherited waitlist brand signals and documented operational
  adaptations.
- [ ] No third-party product colors, typography, branded copy, or copied layout is introduced.
- [ ] Colors, fonts, radii, shadows, gradients, glass, icons, and motion use approved TalentLaunch
  tokens and context rules.
- [ ] Page title, section headings, body text, captions, and metadata have distinct, consistent
  hierarchy.
- [ ] Body text remains readable, captions remain secondary, and meaningful text is never below
  11px or required contrast.

### Behavior and AI trust

- [ ] Loading, empty, partial-data, error, recovery, success, disabled, offline, and permission
  states are present where applicable.
- [ ] Empty states explain why the space is empty, the useful next action, and its benefit.
- [ ] Errors identify what failed, what remains safe, and a specific recovery action.
- [ ] Success states identify what is ready and move the candidate toward the next useful action.
- [ ] Motion follows DL-4 timing and significance rules, communicates state rather than decoration,
  and never carries meaning alone.
- [ ] Progress reflects real stages or an honest indeterminate state; no fabricated percentage,
  completion claim, evidence, or score is shown.
- [ ] AI recommendations show the proposal before supporting explanation, evidence before
  confidence, expected impact, and the affected artifact.
- [ ] Meaningful AI changes require preview and explicit accept, edit, or reject control.
- [ ] Candidate-facing AI language is objective and professional; it does not impersonate a person
  or use unsupported first-person claims.

### Accessibility and responsive behavior

- [ ] The happy path and recovery path are complete with keyboard only.
- [ ] Focus is visible, restored after transient UI, and never obscured by sticky regions.
- [ ] Controls and live status have accurate screen-reader names, relationships, and announcements.
- [ ] Contrast meets WCAG AA, information is not color-only, and touch targets are at least 44px
  where the layout permits interaction.
- [ ] Reduced motion removes non-essential transform and layout animation without removing state
  feedback.
- [ ] The screen passes 200% zoom, 400% text reflow, long-content, and mobile keyboard checks.
- [ ] Desktop screenshots exist at 1440x900 and 1280x800.
- [ ] Tablet screenshots exist at 1024x768 and 768x1024.
- [ ] Mobile screenshots exist at 390x844, 360x800, and 320px width.
- [ ] There is no horizontal page overflow, incoherent overlap, clipped copy, or unreachable action.

### Performance and engineering quality

- [ ] Optional heavy UI is lazy-loaded, existing dependencies are reused, and no library is added
  for behavior that the platform or current stack already provides.
- [ ] Stable dimensions prevent layout shift during loading, scoring, editing, and status changes.
- [ ] Animations use transform and opacity where possible and do not block input or repeated work.
- [ ] React ownership prevents duplicate requests, unnecessary broad re-renders, and parallel sources
  of truth.
- [ ] No duplicated business logic, Resume schema, API contract, permission model, or design token is
  introduced by UI extraction.
- [ ] Focused Playwright assertions cover the primary task, recovery, keyboard behavior, and visual
  states.
- [ ] Relevant lint, TypeScript, unit tests, accessibility checks, and production build pass.
- [ ] The implemented change is revalidated against its named KPI before the insight is closed.

## Dependency Decisions

- **TalentLaunch waitlist:** binding visual source of truth. Every other reference is
  subordinate to its identity.
- **Impeccable, UI/UX Pro Max, Frontend UI Engineering, and Emil design skills:**
  research and review tools, not runtime dependencies.
- **Playwright:** continue as the visual and interaction QA foundation.
- **Motion:** add only when a proven shared-layout or gesture interaction cannot be expressed
  cleanly in CSS. Do not add during Phase 1 by default.
- **LottieFiles:** licensed asset source for rare milestone motion only; no runtime addition
  until a specific approved asset and state exist.
- **Vibe UI, Trickle, Huashu, Taste, and GStack:** references for critique, prototyping, or
  workflow. They are not sources of production UI code and should not be installed into the
  application without a route-specific engineering case.
- **Tiptap, React PDF, Lucide, Clerk, and current project libraries:** preserve existing use;
  do not introduce competing editors, PDF engines, icon sets, or auth UI.

## Reference Sources

### Brand and product systems

- [TalentLaunch waitlist](https://talenthub-rho.vercel.app/)
- [Linear conceptual model](https://linear.app/docs/conceptual-model)
- [Linear calmer interface](https://linear.app/now/behind-the-latest-design-refresh)
- [Vercel Geist](https://vercel.com/geist/stack)
- [Notion sidebar and navigation](https://www.notion.com/help/category/sidebar-navigation/all)
- [Cursor agent interface](https://docs.cursor.com/chat/overview)

### Resume products

- [Enhancv bullet workflow](https://enhancv.com/features/resume-bullet-point-generator/)
- [Teal resume builder](https://www.tealhq.com/tools/resume-builder)
- [Rezi templates](https://www.rezi.ai/rezi-docs/templates)
- [Kickresume editor help](https://www.kickresume.com/en/help-center/resume/)

### Frontend and motion

- [Impeccable](https://github.com/pbakaus/impeccable)
- [UI/UX Pro Max](https://github.com/nextlevelbuilder/ui-ux-pro-max-skill)
- [Frontend UI Engineering skill](https://github.com/addyosmani/agent-skills/blob/main/skills/frontend-ui-engineering/SKILL.md)
- [Emil Kowalski design engineering skill](https://github.com/emilkowalski/skill/blob/main/skills/emil-design-eng/SKILL.md)
- [Motion](https://www.motion.dev/)
- [Motion reduced-motion configuration](https://www.motion.dev/docs/react-motion-config)
- [Interfaces.dev](https://interfaces.dev/)
- [Vibe UI](https://www.vibeui.dev/)
- [Trickle tools](https://trickle.so/tools)
- [Taste Skill](https://github.com/Leonxlnx/taste-skill)
- [Huashu Design](https://github.com/alchaincyf/huashu-design)
- [GStack](https://github.com/garrytan/gstack)
- [Playwright Agent Skills](https://playwright.dev/agent-cli/skills)
- [LottieFiles](https://lottiefiles.com/)

### Accessibility and platform guidance

- [WCAG 2.2](https://www.w3.org/TR/WCAG22/)
- [WAI-ARIA tabs pattern](https://www.w3.org/WAI/ARIA/apg/patterns/tabs/)
- [WCAG target size guidance](https://www.w3.org/WAI/WCAG22/Understanding/target-size-minimum)
- [WCAG animation guidance](https://www.w3.org/WAI/WCAG22/Understanding/animation-from-interactions)
- [Apple progress indicators](https://developer.apple.com/design/human-interface-guidelines/progress-indicators)
- [Apple sidebars](https://developer.apple.com/design/human-interface-guidelines/sidebars)
