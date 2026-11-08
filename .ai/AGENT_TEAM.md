# TalentLaunch Engineering Agent Team

This is the operating protocol for the Claude Code subagents in `.claude/agents/`. It extends
[`LOOP_ENGINEERING.md`](./LOOP_ENGINEERING.md) and the change loop in [`README.md`](./README.md); it
does not replace them, and it is about engineering agents only. Runtime product "agents" remain
routing personas behind `src/lib/ai-orchestrator.ts` (see `docs/ENGINEERING.md`, AI architecture).

## Design basis

- **Orchestrator-worker.** One lead plans, delegates bounded work with explicit boundaries, and
  integrates. Workers start with a fresh context and return a compact report, which keeps the
  lead's context clean ([Anthropic, multi-agent research system](https://www.anthropic.com/engineering/multi-agent-research-system)).
- **Scale effort to the task.** Multi-agent runs cost several times the tokens of one agent. Most
  changes need one engineer and one verifier. Fan out only for independent, breadth-first work.
- **Deterministic verifiers before model judgment.** The npm test scripts, lint, TypeScript, the
  production build, and `.claude/scripts/diff-guard.sh` can reject work. A reviewer agent adds
  judgment on top of them, never instead of them.
- **Author is never the only verifier.** `tl-verifier` and `tl-security-reviewer` are read-only and
  did not write the change.
- **Guardrails are code, not prompts.** Hooks in each agent's frontmatter block writes outside the
  agent's scope and block human-gated commands (`.claude/hooks/`).
- **Adapt through verified memory.** Agents with `memory: project` record durable, verified lessons
  in `.claude/agent-memory/<agent>/MEMORY.md` so the next run starts smarter.

## Roster

| Agent | Writes | Owns |
| --- | --- | --- |
| `tl-lead` | Coordination only (small Tier 0 edits) | Classification, loop gate, routing, briefs, integration, human gates |
| `tl-explorer` | Nothing | Read-only path tracing: page/route -> service -> repository -> DB -> tests |
| `tl-resume-engineer` | Resume module | Canonical Resume JSON, parser, intelligence, builder, variants, exports |
| `tl-career-engineer` | Career modules | Applications, job profile, LinkedIn, GitHub, portfolio, profile sync, career memory, interviews |
| `tl-platform-engineer` | Platform modules | API contract, AI orchestrator/prompts/evals, admin, recruiter/enterprise, worker, telemetry |
| `tl-frontend-engineer` | Components and pages | AppShell, `src/components/ui`, accessibility, client performance, server/client boundary |
| `tl-test-engineer` | `tests/`, test wiring | Regression tests, coverage gaps, failing-test-first reproduction |
| `tl-debugger` | Fix scope given in brief | Reproduce -> isolate -> root-cause -> minimal fix -> regression test |
| `tl-migration-planner` | New files in `supabase/migrations/` | Additive migration drafts; never applies them |
| `tl-verifier` | Nothing (memory only) | Independent quality gate: checks ladder, diff-guard, contract review |
| `tl-security-reviewer` | Nothing (memory only) | Auth, ownership scoping, CSRF, SSRF, secrets, privacy, tenancy |

Run the lead as the main session with `claude --agent tl-lead`, or ask any session to "use
tl-lead" or a specific agent by name.

## Routing tiers

| Tier | Signal | Flow |
| --- | --- | --- |
| 0 Trivial | One file, obvious change, no contract impact | Lead edits directly, runs the focused check |
| 1 Standard | One module | (explorer if the path is unknown) -> domain engineer -> verifier |
| 2 Cross-module | Two or more modules or a shared contract | explorers in parallel -> plan with disjoint file ownership -> engineers -> verifier with full suite and build -> security reviewer if API/auth/data is touched |
| Bug | Failing test, CI, build, or user report | debugger -> verifier |
| Gated | Auth policy, payments, pricing, migrations, secrets, deploy | Engineer or migration planner in **plan-only** mode -> user approval -> implement -> verifier + security reviewer |

Parallel writers are allowed only with disjoint file ownership. Verification runs once, after all
writers finish, so one writer's partial state never fails another's checks.

## Brief contract (lead -> worker)

Every delegation uses this shape. Workers start cold, so the brief carries the context.

```text
TASK: one concrete outcome, in the user's terms
TIER / MODE: 1 | 2 | bug | gated(plan-only)
SCOPE: files and directories this agent may change
OUT OF SCOPE: what not to touch, and which agent owns it
CONTRACTS TO REUSE: canonical types, helpers, services (from .ai/README.md)
KNOWN FACTS: findings from the explorer or earlier attempts (paths with line numbers)
VERIFY: exact commands, smallest first
SUCCESS STOP: objective acceptance criteria
FAILURE STOP: when to stop and report BLOCKED
```

## Report contract (worker -> lead)

```text
STATUS: DONE | PARTIAL | BLOCKED | PLAN_READY
SUMMARY: two to four sentences
CHANGED FILES: path - why
CHECKS: command -> exit code (and the first failing assertion if any)
ATTEMPTS: n | failing check | hypothesis | change | result
RISKS / FOLLOW-UPS: what is unverified or out of scope
LESSON: one durable lesson saved to memory, or "none"
```

Claims of passing checks must come from commands actually run in this session. "Should pass" is not
evidence.

## Self-correction loop

Workers that change code run this bounded loop (the Default Engineering Loop from
`LOOP_ENGINEERING.md`, made explicit):

1. **Preflight.** If `node_modules` is missing, run `npm ci` once. If that fails, report BLOCKED.
2. **Change** the smallest complete root cause.
3. **Verify** up the ladder:
   `focused test script -> npx eslint <touched files> -> npx tsc --noEmit -> module suite -> .claude/scripts/diff-guard.sh`.
   Tier 2 and release work add `npm test` and `npm run build`.
4. **On failure** read the first real error and form a new hypothesis. Fix the weakest failed
   criterion first, then climb the ladder again from the bottom.
5. **Stop rules.**
   - Success: every required check passes and diff-guard reports no FAIL.
   - At most 3 attempts per distinct failing check and 8 attempts in total.
   - The same failure output twice in a row means stop: report BLOCKED with the evidence.
   - Missing permission, an external service, a secret, or a gated action means stop.
6. **Never pass by weakening the verifier.** Do not delete or loosen assertions, skip tests, add
   `@ts-ignore`, `as any`, or `eslint-disable`, widen a type to `unknown` to silence an error, or
   catch-and-ignore errors. diff-guard rejects most of these mechanically.

Review loop: when `tl-verifier` returns FAIL, the lead resumes the **same** engineer with the
findings (SendMessage keeps its context). After two failed review rounds the lead stops and asks
the user.

## Memory rules (self-adaptation)

Agents with `memory: project` keep `.claude/agent-memory/<agent>/MEMORY.md`, which is checked in and
shared through git.

Save a lesson only when it is all of these:

- **Verified** by a command result or a code reference in this session.
- **Durable**, meaning likely true next month, not a fact about the current task.
- **Non-derivable**, meaning not already stated in docs, tests, or this file.

Format: `- <lesson> (evidence: <file:line or command>, <YYYY-MM-DD>)`. Keep each file under 150
lines. Update or delete a wrong lesson instead of appending a contradiction. Never store secrets,
environment values, user data, resume text, or prompt bodies.

## Human gates

Agents may research, plan, draft, and validate these. They never execute them autonomously:

- auth or authorization policy, payment capture, refunds, pricing, entitlements;
- applying migrations or destructive data changes (drafting new migration files is allowed);
- secrets, API keys, `.env*` contents, security policy, permission grants;
- `git commit`, `git push`, PRs, deploys, rollbacks;
- new dependencies (see `docs/FRONTEND_EXPERIENCE_PLATFORM.md`, Dependency Decision Matrix);
- scripts that hit real infrastructure or paid providers (`qa:db`, `qa:loop`, `qa:providers`,
  `qa:compare-models`, `eval:ai`).

`.claude/hooks/command-guard.sh` enforces the command side of this list for every agent.

## Maintaining the team

- Agent bodies point at canonical docs instead of copying them. When a contract moves, update
  `.ai/README.md` and the docs. Touch an agent only if its scope or file map changed.
- Add an agent only when a recurring task needs different tools, scope, or verifiers than an
  existing one. Prefer extending a brief over adding a persona.
- Check the guards after editing them:
  `bash .claude/scripts/check-agent-team.sh`.
