# TalentLaunch Loop Engineering Policy

## Purpose

Loop Engineering is a workflow selection rule, not a requirement to loop every task. Use a loop
only when repeated attempts can move toward an objective, automatically verifiable result. Prefer a
small closed loop over a broad autonomous workflow.

This policy applies to engineering agents working in this repository and to proposals for product
AI workflows. It does not create a second AI router, agent framework, job system, or state model.
Runtime workflows must continue to use the canonical services named in `.ai/README.md`.

## Eligibility Gate

A task deserves a loop only when all four answers are yes:

1. **Repeatable**: the same correction cycle may be needed more than once.
2. **Verifiable**: tests, schemas, source checks, metrics, or a strict rubric can reject bad work.
3. **Actionable**: the agent can perform the complete corrective step with the available tools.
4. **Bounded**: success, failure, scope, and irreversible actions have explicit limits.

For a non-trivial request, classify the work before execution:

- `APPLY LOOP`: state the verifier and stop condition, then execute the loop.
- `SKIP LOOP`: briefly explain which eligibility condition is missing and use a direct workflow.

Do not add this ceremony to simple factual answers or one-command tasks.

## Closed Loop Contract

Before starting an eligible loop, establish:

| Field | Required definition |
| --- | --- |
| Goal | One concrete outcome, scoped to one module or workflow |
| Context | Canonical docs, contracts, relevant files, and known constraints |
| Allowed actions | Files, tools, APIs, and mutations the loop may use |
| Verifier | An independent gate that can fail the attempt |
| State | Where attempts, failures, and accepted results are recorded |
| Success stop | The objective condition that ends the loop |
| Failure stop | Repeated blocker, exhausted safe attempts, missing permission, or external dependency |
| Human gate | Any judgment or irreversible action requiring explicit review |

The execution cycle is:

```text
Discover -> Plan the smallest next step -> Execute -> Verify -> Record -> Decide
```

If verification fails, fix the weakest failed criterion first. Do not repeat an unchanged attempt.
Stop when the success condition passes or the failure condition is reached.

## Prompt Normalization

The user does not need to write a special Loop Engineering prompt. When the eligibility gate passes,
translate the request internally into this contract and continue without asking for redundant
permission:

```text
TASK: Preserve the user's requested outcome and scope.
SUCCESS: List objective acceptance criteria.
CONTEXT: Read canonical docs, contracts, related implementation, and current state.
ALLOWED ACTIONS: Name the files, tools, APIs, and safe mutations available.
VERIFY: Name the independent checks that can reject the work.
STATE: Use the active plan and durable domain state where needed.
SUCCESS STOP: Stop when every required check passes.
FAILURE STOP: Stop on a repeated external blocker, missing permission, unsafe mutation, or exhausted bounded attempt.
HUMAN GATE: Identify judgment or irreversible actions that remain user-controlled.

LOOP:
1. Discover the smallest unresolved gap.
2. Plan one corrective step.
3. Execute it.
4. Verify it.
5. Record the result.
6. Continue only when verification identifies a new actionable gap.
```

Do not distort the user's request to make it loop-shaped. If the gate fails, say which condition is
missing and handle the request directly.

## Default Engineering Loop

For focused code changes, use the existing repository workflow as the loop:

1. Read the canonical context and trace the complete path.
2. Implement the smallest complete root-cause fix.
3. Run the smallest relevant deterministic check.
4. Read the failure and correct the root cause.
5. Repeat with progressively broader checks.
6. Stop when the required checks pass and the diff review is clean.

Verification order should normally be:

```text
focused test -> touched-file lint -> TypeScript -> module suite -> full suite/build/E2E when needed
```

Automated tests and external tools are preferred checkers. Use a separate reviewer agent only when
the risk or scope justifies its coordination and token cost. Start with one agent; use specialists
for independent, bounded subtasks rather than creating a fleet by default.

State should reuse the active task plan, test output, git diff, existing issue, or canonical database
record. Do not create a permanent state file for a short-lived task.

## Product AI Loops

A product workflow may become a loop only after one manual end-to-end run proves:

- the verifier rejects a known bad result;
- the stop conditions are measurable;
- token, provider, and execution costs are bounded and observable;
- retries are idempotent;
- user-owned data is not overwritten without approval;
- failures and attempts use the existing AI observability and audit infrastructure.

Good candidates include bounded Resume analysis, export verification, structured content rubric
checks, repository analysis, portfolio checks, and job-match evaluation. Each domain owns its own
goal and verifier while reusing the existing AI orchestrator and canonical domain models.

An ATS target is not permission to invent evidence or optimize for a fake score. Resume, LinkedIn,
GitHub, portfolio, and application improvements must remain evidence-grounded. Generated changes
stay as reviewable suggestions until the user explicitly accepts them.

## Human-Controlled Work

Do not run autonomous corrective loops for:

- authentication or authorization policy;
- payment capture, refunds, pricing, or subscription state;
- database migrations or destructive data changes;
- secrets, API keys, security policy, or permission grants;
- production deployment or rollback;
- legal, medical, hiring, or other high-stakes judgments;
- subjective architecture, product strategy, or brand decisions.

AI may research, plan, validate, and prepare these changes. Execution remains deterministic and
human-controlled, with explicit approval where required.

## Cost And Reliability Rules

- Measure accepted outcomes, not iteration count.
- Reuse stable context and structured outputs; do not resend irrelevant history.
- Keep retries bounded and idempotent.
- Never let a model be the only verifier of its own output when a deterministic check exists.
- Escalate repeated identical failures instead of spending more tokens on the same attempt.
- Read and summarize diffs so automation does not create comprehension debt.
- Reliability comes before autonomy. Do not schedule a loop before the manual version is proven.
