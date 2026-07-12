# TalentLaunch Frontend Design Roadmap

## Product Direction

TalentLaunch is a career intelligence workspace, not a collection of separate
resume tools. The interface should help a user answer three questions quickly:

1. What is the current state of my career profile?
2. What evidence supports or weakens it?
3. What is the next highest-value action?

The authenticated product uses a product register: design serves repeated work.
The waitlist site remains the brand reference for emotional moments, onboarding,
empty states, upgrade moments, and proof. Operational pages stay restrained.

## Brand Translation

The waitlist establishes a near-black space environment, white editorial type,
blue/cyan light, a friendly AI agent, and proof-led storytelling. Bring those
signals into the application without turning every dashboard into a landing page.

- Background: preserve the existing near-black `#0a0c12`; it closely matches the
  waitlist `#080a12`.
- Surfaces: preserve the existing tonal layers `#0f131b`, `#141923`, and
  `#171c26`.
- Primary action: retain TalentLaunch blue `#3d81e3`.
- Intelligence signal: introduce cyan only for AI activity, verified evidence,
  connected states, and progress. It is not a second primary action color.
- Status colors: reserve green, amber, and red for semantic states.
- Typography: use the current product sans for controls and data. A restrained
  italic serif accent may appear only in brand moments such as onboarding or a
  completed career milestone.
- Imagery: use the existing AI-agent visual language only where it explains a
  state or creates recognition. Do not add decorative space imagery behind forms,
  tables, reports, or admin operations.

## Product Rules

- One primary action per view.
- Use cards only for independently actionable or repeated records.
- Do not place cards inside cards or make full page sections float as cards.
- Controls use a 6px radius; cards and panels use at most 8px.
- Use the existing Lucide icon vocabulary. Remove remaining hand-authored UI SVGs.
- Keep touch targets at least 44px on mobile.
- Use skeletons for page data and progress states for long analysis jobs.
- Every score must expose meaning, evidence, and the next action.
- Every empty state must teach the next step instead of advertising features.
- Motion communicates state, hierarchy, or continuity. Product transitions stay
  within 150-250ms and respect reduced motion.
- Do not use gradients, glow fields, glass cards, or Lottie as default decoration.

## Navigation Architecture

Keep the current desktop sidebar and mobile navigation, but group the product by
user intent instead of presenting every capability as an equal destination.

### Build Profile

- Overview
- Resume Checker
- Resume Builder
- LinkedIn
- GitHub
- Portfolio

### Get Hired

- Career
- Applications
- Resume Match
- Career Guidance

### Account

- Billing
- Settings

Admin remains a separate workspace with its own secondary navigation. Retired
routes continue redirecting and do not receive new UI work.

## Route Plan

| Route | Primary job | Recommended composition |
| --- | --- | --- |
| `/dashboard` | Decide what to do next | Career readiness header, one consolidated profile status band, prioritized action queue, compact human-guidance offer |
| `/dashboard/checker` | Upload, understand, and improve a resume | Focused upload state, then diagnostic workbench with score rail, issue queue, document canvas, and fix inspector |
| `/dashboard/builder` | Create and edit the canonical resume | Conversational first-run state; editor uses section rail, document canvas, and design/AI inspector with stable dimensions |
| `/dashboard/resume` | Tailor against a role or JD | Application/JD selector, match summary, keyword/evidence gaps, and a single create-variant action |
| `/dashboard/career` | Understand cross-profile readiness | Unified profile summary, verified evidence, conflicts, missing proof, and an approval queue for sync suggestions |
| `/dashboard/linkedin` | Improve professional positioning | Profile import/URL state, score and section diagnostics, post suggestions, publishing status, and evidence alignment |
| `/dashboard/github` | Prove technical capability | Connection/status header, evidence report, repository priorities, README/project actions, and unlock-at-push boundary |
| `/dashboard/portfolio` | Evaluate public proof | URL and scan status, score dimensions, runtime evidence, prioritized recommendations, and verified project mapping |
| `/dashboard/applications` | Manage the job search | Dense pipeline/list switcher, search and filters, application detail drawer/page, follow-ups, JD and tailored resume state |
| `/dashboard/guidance` | Book the paid human service | Clear service scope, expert outcomes, price, availability, booking state, and no placement guarantees |
| `/dashboard/billing` | Understand access and pay | Current entitlement, one recommended upgrade, transparent feature matrix, project unlocks, receipts, and one-time services |
| `/dashboard/settings` | Manage profile and account | Section navigation for profile, preferences, integrations, privacy, and danger zone; save feedback remains local to each form |
| `/dashboard/admin` | Monitor product health | Operational summary, revenue/user/AI trends, exceptions and alerts first; details move to dedicated admin routes |
| `/dashboard/admin/users` | Support and control users | Searchable table, durable filters, user detail route, access/subscription/profile/resume/activity sections, audited mutations |
| `/dashboard/admin/projects` | Operate the project library | Filter bar, compact project table/library, upload workflow, assignment and unlock metrics, destructive confirmations |
| `/dashboard/admin/ai` | Operate AI quality and cost | Provider health, routing, model cost/latency/quality, token use by user and feature, failures, and prompt experiments |
| `/dashboard/admin/integrations` | Configure providers | Provider rows with status and last test, masked credential replacement, env fallback, and scoped connection tests |
| `/dashboard/admin/pricing` | Configure monetization | Effective-price summary, global defaults, project overrides, validation, change preview, and audit history |
| `/dashboard/admin/payments` | Reconcile money | Revenue summary, payment table, user mapping, filters, detail/refund workflow, and immutable provider identifiers |
| `/dashboard/admin/audit` | Investigate changes | Queryable event table, actor/resource filters, before/after detail, severity, retention, and export |
| `/dashboard/admin/guidance` | Operate bookings | Booking queue, payment link, customer context, schedule/status controls, and audited notes |

## Shared UI System

Build and migrate to these shared primitives before polishing individual pages:

- `PageHeader`: title, concise purpose, one primary action, optional status.
- `MetricStrip`: compact comparable metrics, not a grid of decorative cards.
- `StatusBadge`: semantic icon plus text; never color alone.
- `FilterBar`: search, filters, sort, reset, and result count.
- `DataTable`: sorting, pagination, empty/loading/error states, responsive fallback.
- `ScoreSummary`: score, label, confidence, explanation, and expected improvement.
- `EvidenceRow`: claim, source, evidence strength, confidence, and action.
- `ActionQueue`: ordered tasks with impact, effort, evidence, and completion state.
- `EmptyState`: context, one next action, optional secondary help.
- `FormSection`: title, description, fields, local validation, and save state.
- `DetailPanel`: desktop side panel or dedicated mobile page for record details.
- `ConfirmDialog`: named consequence, affected record, explicit destructive action.
- `Skeleton`: stable geometry matching the final component.

## Motion and Animation

Use CSS transitions first. Add Motion only when a shared-element transition,
layout reordering, interruptible drawer, or staged analysis state cannot be done
cleanly with CSS. Do not add Motion merely for hover effects.

Lottie is appropriate for at most three reusable moments:

1. Resume analysis processing.
2. Profile verification completion.
3. Successful purchase or project push.

Assets must be licensed, self-hosted, size-bounded, and have a static reduced-
motion fallback. Lottie does not replace skeletons or progress indicators.

## Delivery Order

1. Foundation: document tokens, normalize shared primitives, fix typography,
   radius, focus, loading, and responsive contracts.
2. Shell: navigation grouping, active states, mobile structure, page headers, and
   route-level loading/error boundaries.
3. Core funnel: Overview, Resume Checker, and Builder.
4. Evidence: Career, LinkedIn, GitHub, and Portfolio.
5. Execution: Resume Match, Applications, Guidance, Billing, and Settings.
6. Admin: shell first, then Users, Payments, Projects, AI, Integrations, Pricing,
   Audit, and Guidance.
7. Motion pass: state transitions, reduced motion, interaction feedback, and no
   decorative choreography.
8. QA: desktop and mobile screenshots, keyboard paths, contrast, text overflow,
   loading/error/empty states, and Playwright regression coverage.

Each route is complete only when desktop and mobile layouts, keyboard behavior,
loading, empty, error, success, disabled, and long-content states are verified.

## Tool Decisions

- Impeccable: primary design critique, brand documentation, polish, and hardening.
- Frontend UI Engineering: production accessibility and component architecture.
- UI/UX Pro Max: searchable reference database only. TalentLaunch brand tokens
  override generated palettes or style recommendations.
- Emil design/motion skills: animation vocabulary and focused motion review.
- Playwright CLI: visual and interaction QA alongside the existing test suite.
- Motion and VibeUI: implementation references, not automatic dependencies.
- Trickle and vibe-coding tools: prototype references only; generated code is not
  a production source of truth.
- LottieFiles: licensed asset source for rare milestone animations.
- Taste Skill: not installed because it overlaps with Impeccable and its high-
  variance defaults are risky for an operational product.
- Huashu Design: not installed because its strongest use cases are prototypes,
  presentations, and cinematic exports rather than this Next.js product.
- GStack: not installed because the full suite duplicates existing Codex, QA,
  browser, release, and review workflows and adds avoidable Windows/Bun overhead.

## Reference Sources

- https://talenthub-rho.vercel.app/
- https://github.com/pbakaus/impeccable
- https://github.com/nextlevelbuilder/ui-ux-pro-max-skill
- https://github.com/addyosmani/agent-skills/tree/main/skills/frontend-ui-engineering
- https://github.com/emilkowalski/skills
- https://motion.dev/
- https://www.vibeui.dev/
- https://trickle.so/
- https://playwright.dev/agent-cli/skills
- https://lottiefiles.com/
