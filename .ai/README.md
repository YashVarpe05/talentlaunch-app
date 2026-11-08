# TalentLaunch AI Engineering Index

This directory is a navigation layer for coding assistants. It intentionally does not duplicate
schemas, prompts, checklists, or architecture documents. Update the canonical file listed below.

## Sources of truth

| Concern | Canonical source |
| --- | --- |
| Stable product principles | [`docs/PRODUCT_PRINCIPLES.md`](../docs/PRODUCT_PRINCIPLES.md) |
| Product requirements and launch scope | [`docs/PRODUCT_REQUIREMENTS.md`](../docs/PRODUCT_REQUIREMENTS.md) |
| Active product validation runbook | [`docs/PRODUCT_VALIDATION_PV1.md`](../docs/PRODUCT_VALIDATION_PV1.md) |
| PV-1 operational session kit | [`docs/pv1/README.md`](../docs/pv1/README.md) |
| Product evidence and insight history | [`docs/PRODUCT_INSIGHTS.md`](../docs/PRODUCT_INSIGHTS.md) |
| Non-production design exploration | [`docs/DESIGN_LAB.md`](../docs/DESIGN_LAB.md) |
| Candidate journey and emotion hypotheses | [`docs/USER_JOURNEY_MAP.md`](../docs/USER_JOURNEY_MAP.md) |
| Connected Career OS product behavior | [`docs/CAREER_OS_BLUEPRINT.md`](../docs/CAREER_OS_BLUEPRINT.md) |
| Frontend architecture and design review gate | [`docs/FRONTEND_DESIGN_ROADMAP.md`](../docs/FRONTEND_DESIGN_ROADMAP.md) |
| Runtime and module architecture | [`docs/ENGINEERING.md`](../docs/ENGINEERING.md) |
| Deployment, migrations, and incidents | [`docs/OPERATIONS.md`](../docs/OPERATIONS.md) |
| Production release checklist | [`PRODUCTION_READINESS_AUDIT.md`](../PRODUCTION_READINESS_AUDIT.md) |
| Canonical Resume JSON | [`src/lib/resume-foundation.ts`](../src/lib/resume-foundation.ts) |
| Canonical Job Profile | [`src/lib/job-profile.ts`](../src/lib/job-profile.ts) |
| API response and error contract | [`src/lib/api-contract.ts`](../src/lib/api-contract.ts) |
| AI routing and provider fallback | [`src/lib/ai-orchestrator.ts`](../src/lib/ai-orchestrator.ts) |
| Production prompt identities | [`src/lib/ai-prompt-registry.ts`](../src/lib/ai-prompt-registry.ts) |
| Database bootstrap and history | [`supabase/schema.sql`](../supabase/schema.sql), [`supabase/migrations`](../supabase/migrations) |
| AI evaluations | [`evals/promptfooconfig.yaml`](../evals/promptfooconfig.yaml) |
| Loop eligibility, verification, and stop rules | [`.ai/LOOP_ENGINEERING.md`](./LOOP_ENGINEERING.md) |
| Engineering agent team, routing, and guardrails | [`.ai/AGENT_TEAM.md`](./AGENT_TEAM.md), [`.claude/agents`](../.claude/agents) |
| Enforced architecture checks | [`tests/api-contract.ts`](../tests/api-contract.ts), [`tests/resume-json-contract.ts`](../tests/resume-json-contract.ts) |

## Module boundaries

- Resume: `src/components/resume`, `src/app/api/resume`, `src/app/api/v1/resume-*`, and
  `src/lib/resume-*`.
- Applications: `src/components/applications`, `src/app/api/applications`, and
  `src/lib/application-*`.
- Career intelligence: `src/components/career`, `src/app/api/v1/profile-sync`,
  `src/app/api/v1/career-memory`, and `src/lib/career-*` / `src/lib/profile-sync-*`.
- GitHub and projects: `src/app/api/github`, `src/components/github`, `src/lib/github-*`, and
  `src/lib/admin-projects.ts`.
- Recruiter and enterprise: `src/app/recruiter`, `src/app/dashboard/organization`,
  `src/app/api/v1/recruiter`, `src/app/api/v1/enterprise`, and their matching `src/lib` services.
- AI infrastructure: `src/lib/llm.ts`, `src/lib/ai.ts`, `src/lib/ai-orchestrator.ts`,
  `src/lib/ai-prompt-registry.ts`, and `src/lib/ai-intelligence.ts`.

## Change loop

1. Scope one module and trace its dependencies.
2. Identify existing contracts, services, repositories, components, and tests to reuse.
3. Implement the smallest complete change at the shared root cause.
4. Run the module test script from `package.json`, touched-file lint, and TypeScript.
5. For cross-module changes, run `npm test` and `npm run build`.
6. Review the diff for security, performance, dead code, and documentation drift.

Use Ponytail after understanding the flow to remove unnecessary abstractions, dependencies, and
duplication. Do not use it as a substitute for repository inspection or architecture validation.

For non-trivial work, apply the eligibility gate in `.ai/LOOP_ENGINEERING.md`. Use a bounded closed
loop only when the task is repeatable, objectively verifiable, end-to-end actionable, and has clear
stop conditions. Otherwise use a direct workflow and say why a loop was not appropriate.
