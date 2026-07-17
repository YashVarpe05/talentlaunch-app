# DL-1: Resume Report Concept Study

**Status:** Exploring; not approved for production  
**Baseline:** TalentLaunch Alpha 1.0 Resume Report  
**Audience:** Early-career candidates preparing a job application  
**Related assumptions:** `PA-001`, `PA-002`, `PA-003` in `docs/PRODUCT_INSIGHTS.md`

## 1. Objective

Explore whether a clearer hierarchy can help candidates understand their Resume result, trust the
top recommendation, and choose the next action faster without removing evidence or overstating the
system's certainty.

No concept in this study is a product decision. PV-1 first measures the current Alpha experience.
Concept comparison happens only after the baseline session data has been captured.

## 2. Hypotheses

- Reducing simultaneous above-the-fold signals may improve time to first understanding.
- Pairing the primary result with one evidence-backed next action may improve first-click accuracy.
- A guided sequence may improve recommendation comprehension, but may frustrate users who want to
  inspect the full report.
- A single executive KPI may reduce cognitive load, but may hide important uncertainty and evidence.

These statements are assumptions to test, not findings.

## 3. Constants Across Concepts

Every concept must use the same analyzed Resume, methodology, scores, recommendations, evidence,
confidence, and available actions. The comparison changes presentation only.

All concepts must:

- keep current score methodology and limitations available;
- distinguish measured score from projected improvement;
- avoid percentile claims without a real, representative benchmark dataset;
- avoid promises of interviews, ATS acceptance, or a 90+ score;
- preserve `What`, `Why`, `Evidence`, `Confidence`, and expected impact;
- keep AI changes reviewable and require explicit user approval;
- expose the full report even when progressive disclosure is used;
- preserve the TalentLaunch brand and design-system primitives.

## 4. Shared Content Model

The prototypes use the same content slots so results are comparable:

1. **Current result:** measured Resume score and plain-language status.
2. **Top priority:** the highest-impact supported recommendation.
3. **Reason:** why the issue matters to ATS parsing or recruiter comprehension.
4. **Evidence:** exact section, line, or missing signal supporting the finding.
5. **Impact:** projected gain, visibly labelled as an estimate.
6. **Next action:** review the proposed fix or inspect the report.
7. **Detail:** category scores, checks, methods, and remaining recommendations.

## 5. Concept A: Refined Baseline

### Intent

Preserve the current report structure and interaction model while improving grouping, spacing,
labels, and primary-action emphasis.

```text
Resume report                                      Export

[ Measured score ] [ Resume health ] [ Top issue ]

Top priority
[ What changed / Why / Evidence / Impact ] [ Review fix ]

Section scores
[ ATS ] [ Content ] [ Skills ] [ Experience ]

Detailed report tabs
Issues | Strengths | Evidence | Method
```

### Evaluation

| Dimension | Assessment |
| --- | --- |
| Why | Provides the lowest-risk control and tests whether hierarchy problems can be solved without changing the mental model. |
| Information hierarchy | Summary first, one priority second, existing detail third. |
| Cognitive load | Medium. The full score set remains visible, but related information is grouped. |
| Accessibility | Familiar document order; headings, landmarks, and tab semantics can map directly to the visual structure. |
| Mobile behavior | Cards become a single column; the top priority remains before secondary scores; tabs use a labelled select or horizontal control without hidden content. |
| Trade-offs | Least disruptive and cheapest to learn, but may preserve too much density and feel only incrementally better. |
| Risks | Cosmetic polish could be mistaken for solving a comprehension problem that actually comes from terminology or recommendation quality. |

## 6. Concept B: Priority Brief

### Intent

Show less information initially: one measured result, one highest-value recommendation, and one
primary action. Secondary scores and the full diagnostic remain immediately available below.

```text
Your Resume is ready for focused improvement

78 / 100 measured Resume quality

Highest-value next step
Strengthen the first experience bullet with supported impact evidence

Evidence: exact bullet shown here
Estimated effect: +4 points (projection)

[ Review this fix ]   [ View full report ]

ATS 82    Content 74    Evidence 70

All findings
```

### Evaluation

| Dimension | Assessment |
| --- | --- |
| Why | Tests Product Principle 11 by making one next action unmistakable without removing diagnostic depth. |
| Information hierarchy | One result, one recommendation, one CTA; supporting scores and detail follow. |
| Cognitive load | Low above the fold, medium after expansion. |
| Accessibility | Strong linear reading order and a single primary action; projected gain requires explicit text, not color alone. |
| Mobile behavior | The brief fits in one viewport where possible; evidence expands inline; full report follows in the same page rather than a nested modal. |
| Trade-offs | Fast to understand, but users who came to compare all categories may need one extra action. |
| Risks | The selected recommendation becomes disproportionately influential. Ranking errors or weak evidence would damage trust. |

## 7. Concept C: Guided AI Review

### Intent

Turn the report into a short, evidence-led sequence: what was found, why it matters, and what the
candidate can review now. The full diagnostic remains available as a persistent secondary view.

```text
Analysis complete

1. What we found
Your experience is relevant, but two high-impact claims lack visible outcomes.

2. Why it matters
Recruiters cannot distinguish responsibility from demonstrated impact.

3. Evidence
[ Exact bullet ] [ Supporting profile evidence ]

4. Recommended review
[ Before ] -> [ Proposed after ]

[ Review change ]   Step 1 of 4
[ Open full report ]
```

### Evaluation

| Dimension | Assessment |
| --- | --- |
| Why | Tests whether narrative sequencing improves explanation recall and trust in AI recommendations. |
| Information hierarchy | Finding, consequence, evidence, proposal, decision. Scores are supporting context rather than the opening message. |
| Cognitive load | Low per step; total interaction cost is higher because the report is sequential. |
| Accessibility | Each step is a real heading and region; progress is announced in text; the full report is always reachable; no auto-advance. |
| Mobile behavior | Naturally suited to one-column reading; before/after changes stack vertically and preserve diff labels. |
| Trade-offs | Teaches the system's reasoning well and supports first-time users, but experienced users may perceive the sequence as slow. |
| Risks | Can feel like an AI chat funnel, obscure the full diagnostic, or imply certainty through confident storytelling. Evidence and skip controls are mandatory. |

## 8. Concept D: Executive Snapshot

### Intent

Lead with one application-readiness signal and one action. Everything else is condensed into three
plain-language statuses and a full-report link.

```text
Resume readiness

78 / 100
Focused improvements recommended

Resume structure       Ready
Candidate evidence     Needs attention
Role clarity           Needs attention

[ Fix the highest-impact issue ]
[ View complete diagnostic ]
```

### Evaluation

| Dimension | Assessment |
| --- | --- |
| Why | Tests the lower bound of information density and whether one KPI can orient users faster than a score dashboard. |
| Information hierarchy | One KPI, three status summaries, one CTA, one route to detail. |
| Cognitive load | Very low initially. |
| Accessibility | Simple reading and focus order; statuses need text labels and must not rely on red/green color. |
| Mobile behavior | Fits naturally on small screens and leaves room for a clear CTA without horizontal controls. |
| Trade-offs | Excellent scanability, but lower transparency until the user opens the diagnostic. |
| Risks | Oversimplifies a multidimensional report, makes the composite score look more authoritative than it is, and may reduce trust among users who want evidence immediately. |

## 9. Concept Comparison

| Concept | Strongest hypothesis | Primary risk | Best test signal |
| --- | --- | --- | --- |
| A: Refined Baseline | Better grouping is enough | Density remains | Faster comprehension with no navigation regression |
| B: Priority Brief | One evidence-backed next action improves momentum | Ranking error dominates the experience | First-click accuracy and time to first improvement |
| C: Guided AI Review | Sequenced reasoning improves trust | Flow feels slow or controlling | Recommendation explanation and trust score |
| D: Executive Snapshot | One KPI improves orientation | Important nuance is hidden | Five-second comprehension without trust loss |

The Design Lab does not select a winner. A concept earns promotion only through the charter's
promotion gate.

## 10. Prototype Rules

- Build prototypes outside production routes and production bundles.
- Use the same anonymized fixture for every concept.
- Remove personal names, emails, phone numbers, URLs, and employer-sensitive text.
- Keep copy length and recommendation quality equivalent across variants.
- Do not animate the score from zero; that can imply a calculation that did not occur in the test.
- Use motion only to explain state or continuity, under 300ms, with a complete reduced-motion path.
- Keep keyboard order identical to visual order.
- Test at desktop width and at a 390px mobile viewport.
- Record the exact prototype version shown in each session.

## 11. Validation Protocol

### Timing

Run only after PV-1 Round 1 has established the Alpha baseline. Do not replace baseline sessions
with concept testing.

### Tasks

For each assigned concept, ask the participant to:

1. Explain how their Resume is doing.
2. Identify the most important next action.
3. Explain why the top recommendation was made.
4. Point to the evidence supporting it.
5. Decide whether they would review the proposed change.
6. Find the complete methodology and remaining findings.

### Metrics

| Metric | Measurement |
| --- | --- |
| Time to understand | Seconds until the participant accurately describes the current result |
| Time to first click | Seconds until the first deliberate action |
| First-click accuracy | Whether the click advances the stated task |
| Recommendation understanding | Whether the participant can explain `What`, `Why`, and `Evidence` without coaching |
| Confidence | Self-reported confidence in knowing what to do next, 1-5 |
| Trust | Self-reported trust plus observed willingness to inspect evidence, 1-5 |
| Detail findability | Time and success finding the full diagnostic and methodology |
| Accessibility guardrail | Keyboard completion, focus visibility, zoom, and reduced-motion behavior |

### Suggested comparison design

- Preserve the existing Alpha report as the control.
- Use a balanced moderated comparison rather than showing all concepts in the same order.
- Counterbalance concept order to reduce learning bias.
- Ask comprehension questions before asking which concept the participant prefers.
- Treat preference as supporting context, not the primary metric.
- Do not promote a concept from fewer than a pattern of repeated observations.

## 12. Decision Record

Complete after testing:

```text
Resulting PI insights:
Baseline metrics:
Concept metrics:
Observed regressions:
Accessibility findings:
Decision: promote / iterate / archive / inconclusive
Reason:
Product Council approval:
Engineering scope, if promoted:
Round 2 validation plan:
```
