# TalentLaunch Product Insights Log

**Status:** Active product-memory record
**Owner:** Product
**Source:** Moderated research, beta behavior, support evidence, and expert review
**Privacy:** Never store Resume text, job-description text, profile content, recordings, or personal data here

## 1. Purpose

This document records what TalentLaunch learns from users and professional reviewers. It is product
memory, not a feature backlog, bug tracker, session transcript, or replacement for the PRD.

The trace is:

```text
Observation -> Evidence -> Insight -> Decision -> Release -> Validation result
```

- Raw session notes and consented recordings remain in the approved research location.
- Engineering defects remain in the issue tracker.
- Accepted product decisions move into `docs/PRODUCT_REQUIREMENTS.md`.
- Implementation details remain in GitHub issues or the selected delivery tracker.
- This log keeps the evidence and outcome connecting those systems.

## 2. Rules

1. Record an observation before proposing a solution.
2. Use anonymous participant IDs such as `PV1-S01`; never use names or email addresses.
3. Quote only short, non-sensitive product-language feedback.
4. Record how many users were affected and the denominator.
5. One severe trust, safety, privacy, or data-loss observation can justify immediate action.
6. Other product changes normally require a repeated pattern, not one preference.
7. Keep rejected hypotheses. A rejected decision is still useful product memory.
8. After release, record whether behavior improved; shipping is not validation.

## 3. Severity and confidence

### Severity

- **Blocker:** Prevents mission completion or risks unsafe, unsupported, or incorrect user action.
- **High:** Requires help, breaks trust, or hides the correct next action.
- **Medium:** Causes hesitation, backtracking, or partial misunderstanding.
- **Low:** Noticeable friction without meaningful effect on completion or trust.

### Evidence confidence

- **Low:** One observation without a safety implication.
- **Medium:** Repeated in two sessions or supported by one behavioral metric.
- **High:** Repeated in at least three sessions, confirmed across methods, or independently identified
  by an expert reviewer.

Confidence describes the evidence, not the urgency. A single blocker can still require an immediate
fix.

## 4. Insight record template

Copy this block for each new insight and assign the next sequential ID.

```text
Insight ID: PI-001
Title:
Status: observed / triaged / accepted / rejected / released / validated
First observed:
Last updated:

Mission:
Journey step:
Participant IDs:
Users affected: 0 / 0
Severity:
Evidence confidence:

Observation:
Behavioral evidence:
Short non-sensitive quote:
Metric affected:

Hypothesis:
Proposed solution:
Expected outcome:
Trade-offs:

Decision:
Decision owner:
Decision date:
PRD decision reference:

Delivery issue:
Release:
Released date:

Validation method:
Validation result:
Result metric before:
Result metric after:
Follow-up:
```

## 5. Evidence board

The evidence board is a compact view of the insight records below, not a second store. Every row must
reference one Insight ID.

| Insight | Problem | Evidence | Users affected | Severity | Hypothesis | Decision | Release | Result |
| --- | --- | --- | ---: | --- | --- | --- | --- | --- |
| - | No validated insights recorded yet | PV-1 sessions not started | 0 / 0 | - | - | Pending research | - | - |

Allowed decision states:

- **Observe:** Gather more evidence without changing the product.
- **Fix:** Resolve a blocker or high-severity problem.
- **Experiment:** Test a bounded hypothesis with a success measure.
- **Reject:** Evidence does not justify the proposed change.
- **Defer:** Real problem, lower priority than the current evidence-backed work.

## 6. Insight records

No validated insights have been recorded. Add the first record only after an observed PV-1 session or
expert review. Do not convert internal opinions into evidence entries.

## 7. Review cadence

After each session:

1. Add observations to the session notes.
2. Link repeated observations to an existing Insight ID or create a new one.
3. Update users affected, confidence, and evidence without proposing a feature immediately.

After round one (10 sessions):

1. Review all blockers and high-severity insights.
2. Accept only fixes supported by evidence or required for safety.
3. Assign owners and measurable validation methods.
4. Freeze medium and low findings until the second round unless they compound a high-severity issue.

After release:

1. Re-run the original task with new participants.
2. Compare the same completion, time, trust, and scorecard measures.
3. Mark the insight `validated` only when the expected behavior improves without creating a new
   blocker.

## 8. Assumption register

Ask "What assumption are we validating next?" before proposing a feature. An assumption must define
the evidence, method, and success threshold before the team runs the test.

| ID | Assumption | Evidence needed | Validation method | Success threshold | Status | Result |
| --- | --- | --- | --- | --- | --- | --- |
| PA-001 | Candidates understand Base Resume versus Application Resume | Observed explanation without coaching | PV-1 mission task 8 | At least 80% correct across both rounds | Planned | Pending |
| PA-002 | Candidates understand why an AI recommendation was made | Trust-probe answers | PV-1 recommendation review | At least 80% correct | Planned | Pending |
| PA-003 | Candidates can identify the next action without guidance | Decision-point timing | PV-1 observation sheet | At least 80% within 10 seconds | Planned | Pending |

An assumption is not an insight. Record the result as an insight only after evidence is collected.

## 9. Product knowledge index

| Knowledge | Canonical location |
| --- | --- |
| Stable principles | `docs/PRODUCT_PRINCIPLES.md` |
| Requirements, metrics, and locked decisions | `docs/PRODUCT_REQUIREMENTS.md` |
| Career OS behavior | `docs/CAREER_OS_BLUEPRINT.md` |
| Active validation protocol and launch gates | `docs/PRODUCT_VALIDATION_PV1.md` |
| Non-production design exploration rules | `docs/DESIGN_LAB.md` |
| Completed Resume Report foundation study (unvalidated) | `docs/design-lab/DL-1_RESUME_REPORT.md` |
| Completed Resume Builder foundation study (unvalidated) | `docs/design-lab/DL-2_RESUME_BUILDER.md` |
| Completed interaction language foundation study (unvalidated) | `docs/design-lab/DL-3_INTERACTION_LANGUAGE.md` |
| Completed interaction behavior and motion foundation study (unvalidated) | `docs/design-lab/DL-4_INTERACTION_BEHAVIOR_MOTION.md` |
| Candidate journey and emotion hypotheses | `docs/USER_JOURNEY_MAP.md` |
| Product observations, insights, and outcomes | This document |
| Runtime architecture | `docs/ENGINEERING.md` |
| Production operations | `docs/OPERATIONS.md` |
| Production AI prompt identities | `src/lib/ai-prompt-registry.ts` |

Search starts from `.ai/README.md`, which links the canonical source for each concern. Do not create a
second searchable product database before the document system proves insufficient in real use.

## 10. Relationship to roadmap decisions

No major candidate feature becomes the next sprint because it is architecturally ready. It must link
to at least one accepted insight or a production obligation such as security, privacy, reliability,
compliance, or incident response.

Career Mission, Interview Intelligence, recruiter tools, and other hidden modules remain hypotheses
until their promotion decision cites user evidence in this log.

## 11. Future concept register

These concepts are not approved roadmap items. They remain here so repeated internal enthusiasm does
not masquerade as new evidence.

| Concept | Current evidence | Decision boundary |
| --- | --- | --- |
| Candidate funnel analytics | PV-1 requires timing and completion measurement; current telemetry is intentionally narrow | After round one, add only events needed to answer a named assumption |
| Career event timeline | Application and Resume events already exist in domain records | Reuse existing events; do not create a parallel event model without a proven gap |
| Career Health | No user evidence that one aggregate score improves decisions | Prototype only after PV-1 shows score fragmentation is a high-severity problem |
| Weekly AI review | No retention evidence or validated weekly job | Test during beta before scheduling or notification implementation |
| Career Memory | Existing compatibility code is hidden and not a validated candidate surface | Do not promote until users demonstrate a repeated need that current history cannot meet |
| Interview Journey | Substantial admin-only implementation exists, but candidate demand and entry point are unvalidated | Requires a separate promotion review after Gate A |

No concept in this table authorizes design or engineering work.
